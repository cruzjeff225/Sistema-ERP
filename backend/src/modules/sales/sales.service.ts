import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { companyTransaction } from '../../common/services/company-transaction';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service';
import { AuditService } from '../audit/application/services/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { DteService } from './dte/dte.service';
import { AssignPriceDto, CampaignDto, CreateSaleDto, PriceQueryDto, SaleQueryDto, SellableQueryDto, VoidSaleDto } from './sales.dto';
import { bestCampaign, campaignEnd, campaignStart, lineAmounts, money, PaymentError, priceFromCost, saleCode, saleTotals, settlePayment } from './sales-math';

type Db = Prisma.TransactionClient | PrismaService;
const ZERO = new Prisma.Decimal(0);

const campaignInclude = { items: { include: { category: { select: { id: true, name: true } }, product: { select: { id: true, name: true, sku: true } } } } } satisfies Prisma.DiscountCampaignInclude;
const saleInclude = {
  branch: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true, document: true } },
  items: { include: { product: { select: { id: true, name: true, sku: true, purchaseUnit: { select: { name: true } } } }, campaign: { select: { id: true, name: true } } }, orderBy: { id: 'asc' } },
  payments: { orderBy: { id: 'asc' } },
} satisfies Prisma.SaleInclude;

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly inventory: InventoryService, private readonly dte: DteService) {}

  // ---------------------------------------------------------------- consultas de apoyo

  async catalogs(companyId: number) {
    const [branches, customers, categories, products] = await Promise.all([
      this.prisma.branch.findMany({ where: { companyId, isActive: true, deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.customer.findMany({ where: { companyId, isActive: true, deletedAt: null }, select: { id: true, name: true, document: true }, orderBy: { name: 'asc' }, take: 2000 }),
      this.prisma.productCategory.findMany({ where: { isActive: true, deletedAt: null, products: { some: { companyId, deletedAt: null } } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.product.findMany({ where: { companyId, isActive: true, deletedAt: null }, select: { id: true, name: true, sku: true }, orderBy: { name: 'asc' }, take: 2000 }),
    ]);
    return { branches, customers, categories, products };
  }

  private activeCampaigns(db: Db, companyId: number, at = new Date()) {
    return db.discountCampaign.findMany({ where: { companyId, isActive: true, startsAt: { lte: at }, endsAt: { gte: at } }, include: { items: true }, orderBy: { id: 'asc' } });
  }

  private currentPrices(db: Db, companyId: number, productIds?: number[]) {
    return db.productPrice.findMany({ where: { companyId, validTo: null, ...(productIds ? { productId: { in: productIds } } : {}) } });
  }

  /** Lo que se puede vender en una sucursal: existencia, precio vigente y campaña que le aplica hoy. */
  async sellable(companyId: number, q: SellableQueryDto) {
    const branch = await this.prisma.branch.findFirst({ where: { id: q.branchId, companyId, isActive: true, deletedAt: null } });
    if (!branch) throw new BadRequestException('La sucursal no está disponible');
    const stock = new Map((await this.inventory.availability(companyId, branch.id)).map(row => [row.productId, row.available]));
    const search = q.search?.trim();
    const products = await this.prisma.product.findMany({
      where: { companyId, isActive: true, deletedAt: null, id: { in: [...stock.keys()] }, ...(search ? { OR: ['name', 'sku', 'internalCode'].map(field => ({ [field]: { contains: search, mode: 'insensitive' } })) } : {}) },
      select: { id: true, name: true, sku: true, categoryId: true, purchaseUnit: { select: { name: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 200,
    });
    const [prices, campaigns] = await Promise.all([this.currentPrices(this.prisma, companyId, products.map(p => p.id)), this.activeCampaigns(this.prisma, companyId)]);
    return products.map(product => {
      const campaign = bestCampaign(campaigns, product);
      return {
        id: product.id, name: product.name, sku: product.sku, unit: product.purchaseUnit.name, available: stock.get(product.id) ?? ZERO,
        price: prices.find(row => row.productId === product.id)?.price ?? null,
        campaign: campaign ? { id: campaign.id, name: campaign.name, percent: campaign.percent } : null,
      };
    });
  }

  // ---------------------------------------------------------------- precios

  async prices(companyId: number, q: PriceQueryDto) {
    const search = q.search?.trim();
    // Solo productos que ya ingresaron al inventario: son los que tienen costo con el que calcular el precio.
    const products = await this.prisma.product.findMany({
      where: { companyId, deletedAt: null, isActive: true, costAverages: { some: { companyId, averageUnitCost: { gt: 0 } } }, ...(search ? { OR: ['name', 'sku', 'internalCode'].map(field => ({ [field]: { contains: search, mode: 'insensitive' } })) } : {}) },
      select: {
        id: true, name: true, sku: true, purchaseUnit: { select: { name: true } },
        costAverages: { where: { companyId }, select: { averageUnitCost: true, quantityOnHand: true } },
        lots: { where: { status: { in: ['ACTIVE', 'DEPLETED'] } }, orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }], take: 1, select: { unitCost: true, receivedAt: true } },
        prices: { where: { companyId, validTo: null }, take: 1 },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const rows = products.map(product => {
      const cost = product.costAverages[0]!.averageUnitCost, price = product.prices[0] ?? null;
      return {
        productId: product.id, name: product.name, sku: product.sku, unit: product.purchaseUnit.name,
        stock: product.costAverages[0]!.quantityOnHand, averageCost: cost,
        lastCost: product.lots[0]?.unitCost ?? null, lastReceivedAt: product.lots[0]?.receivedAt ?? null,
        price: price?.price ?? null, profitPercent: price?.profitPercent ?? null, costBase: price?.costBase ?? null, since: price?.validFrom ?? null,
        costChanged: !!price && !money(price.costBase).eq(money(cost)),
        belowCost: !!price && price.price.lt(cost),
      };
    });
    const filtered = rows.filter(row => q.filter === 'unpriced' ? row.price === null : q.filter === 'cost_changed' ? row.costChanged : true);
    return {
      items: filtered.slice((q.page - 1) * q.limit, q.page * q.limit), total: filtered.length, page: q.page, totalPages: Math.max(1, Math.ceil(filtered.length / q.limit)),
      unpriced: rows.filter(row => row.price === null).length, costChanged: rows.filter(row => row.costChanged).length,
    };
  }

  async priceHistory(companyId: number, productId: number) {
    const rows = await this.prisma.productPrice.findMany({ where: { companyId, productId }, orderBy: { id: 'desc' }, take: 50 });
    const users = await this.userNames(rows.map(row => row.userId));
    return rows.map(row => ({ ...row, user: users.get(row.userId) ?? 'Usuario' }));
  }

  assignPrice(companyId: number, userId: number, dto: AssignPriceDto) {
    return companyTransaction(this.prisma, companyId, async tx => {
      const product = await tx.product.findFirst({ where: { id: dto.productId, companyId, isActive: true, deletedAt: null } });
      if (!product) throw new BadRequestException('Producto no disponible');
      const average = await tx.inventoryCostAverage.findUnique({ where: { companyId_productId: { companyId, productId: product.id } } });
      if (!average || average.averageUnitCost.lte(0)) throw new ConflictException('El producto todavía no tiene costo: primero debe ingresar al inventario');
      const price = priceFromCost(average.averageUnitCost, dto.profitPercent);
      if (price.lte(0) || price.gt('9999999999')) throw new BadRequestException('El precio resultante no es válido');
      const previous = await tx.productPrice.findFirst({ where: { companyId, productId: product.id, validTo: null } });
      const now = new Date();
      // El historial no se edita: el precio anterior se cierra y se crea uno nuevo.
      await tx.productPrice.updateMany({ where: { companyId, productId: product.id, validTo: null }, data: { validTo: now } });
      const created = await tx.productPrice.create({ data: { companyId, productId: product.id, costBase: average.averageUnitCost, profitPercent: dto.profitPercent, price, validFrom: now, userId } });
      await tx.product.update({ where: { id: product.id }, data: { salePrice: price } });
      await this.audit.record(tx, { controller: 'sales', action: 'ASSIGN_PRICE', recordId: created.id, originalData: previous ? { companyId, price: previous.price, profitPercent: previous.profitPercent } : { companyId }, modifiedData: { ...created }, userId });
      return created;
    });
  }

  // ---------------------------------------------------------------- campañas

  async campaigns(companyId: number) {
    const rows = await this.prisma.discountCampaign.findMany({ where: { companyId }, include: campaignInclude, orderBy: [{ startsAt: 'desc' }, { id: 'desc' }], take: 200 });
    const now = new Date();
    return rows.map(row => ({ ...row, state: !row.isActive ? 'INACTIVE' : row.endsAt < now ? 'ENDED' : row.startsAt > now ? 'SCHEDULED' : 'RUNNING' }));
  }

  /** Productos con precio que, con ese descuento, quedarían por debajo de su costo promedio. */
  private async belowCost(db: Db, companyId: number, dto: CampaignDto) {
    const products = await db.product.findMany({
      where: { companyId, isActive: true, deletedAt: null, prices: { some: { companyId, validTo: null } }, ...(dto.scope === 'CATEGORY' ? { categoryId: { in: dto.categoryIds ?? [] } } : dto.scope === 'PRODUCTS' ? { id: { in: dto.productIds ?? [] } } : {}) },
      select: { id: true, name: true, prices: { where: { companyId, validTo: null }, take: 1 }, costAverages: { where: { companyId } } },
    });
    return products.flatMap(product => {
      const price = product.prices[0]!.price, cost = product.costAverages[0]?.averageUnitCost ?? ZERO;
      const discounted = lineAmounts(price, 1, dto.percent).net;
      return discounted.lt(cost) ? [{ productId: product.id, name: product.name, price: discounted, cost }] : [];
    });
  }

  createCampaign(companyId: number, userId: number, dto: CampaignDto) {
    return companyTransaction(this.prisma, companyId, async tx => {
      if (dto.endsOn < dto.startsOn) throw new BadRequestException('La campaña no puede terminar antes de empezar');
      if (campaignEnd(dto.endsOn) < new Date()) throw new BadRequestException('La fecha final ya pasó');
      const categoryIds = dto.scope === 'CATEGORY' ? dto.categoryIds ?? [] : [];
      const productIds = dto.scope === 'PRODUCTS' ? dto.productIds ?? [] : [];
      if (dto.scope === 'CATEGORY' && (!categoryIds.length || await tx.productCategory.count({ where: { id: { in: categoryIds }, deletedAt: null } }) !== categoryIds.length)) throw new BadRequestException('Elija al menos una categoría válida');
      if (dto.scope === 'PRODUCTS' && (!productIds.length || await tx.product.count({ where: { id: { in: productIds }, companyId, deletedAt: null } }) !== productIds.length)) throw new BadRequestException('Elija al menos un producto válido');
      const losing = await this.belowCost(tx, companyId, dto);
      if (losing.length && !dto.confirmBelowCost) {
        const names = losing.slice(0, 5).map(item => `${item.name} ($${item.price.toFixed(2)}, cuesta $${item.cost.toFixed(2)})`).join('; ');
        throw new ConflictException(`Con ${dto.percent} % de descuento, ${losing.length === 1 ? '1 producto queda' : `${losing.length} productos quedan`} bajo el costo: ${names}${losing.length > 5 ? '…' : ''}`);
      }
      const created = await tx.discountCampaign.create({
        data: { companyId, name: dto.name, percent: dto.percent, startsAt: campaignStart(dto.startsOn), endsAt: campaignEnd(dto.endsOn), scope: dto.scope, userId, items: { create: [...categoryIds.map(categoryId => ({ categoryId })), ...productIds.map(productId => ({ productId }))] } },
        include: campaignInclude,
      });
      await this.audit.record(tx, { controller: 'sales', action: 'CREATE_CAMPAIGN', recordId: created.id, modifiedData: { companyId, name: created.name, percent: created.percent, startsAt: created.startsAt, endsAt: created.endsAt, scope: created.scope, belowCostAccepted: losing.length }, userId });
      return created;
    });
  }

  setCampaignStatus(companyId: number, userId: number, id: number, isActive: boolean) {
    return companyTransaction(this.prisma, companyId, async tx => {
      const campaign = await tx.discountCampaign.findFirst({ where: { id, companyId } });
      if (!campaign) throw new NotFoundException('Campaña no encontrada');
      const updated = await tx.discountCampaign.update({ where: { id }, data: { isActive } });
      await this.audit.record(tx, { controller: 'sales', action: isActive ? 'ACTIVATE_CAMPAIGN' : 'DEACTIVATE_CAMPAIGN', recordId: id, originalData: { companyId, isActive: campaign.isActive }, modifiedData: { companyId, isActive }, userId });
      return updated;
    });
  }

  // ---------------------------------------------------------------- ventas

  private async userNames(ids: number[]) {
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, username: true, employee: { select: { fullName: true } } } });
    return new Map(users.map(user => [user.id, user.employee.fullName || user.username]));
  }

  async sales(companyId: number, q: SaleQueryDto) {
    const search = q.search?.trim();
    const where: Prisma.SaleWhereInput = {
      companyId, ...(q.branchId ? { branchId: q.branchId } : {}), ...(q.status ? { status: q.status } : {}),
      ...(q.dateFrom || q.dateTo ? { saleDate: { ...(q.dateFrom ? { gte: campaignStart(q.dateFrom) } : {}), ...(q.dateTo ? { lte: campaignEnd(q.dateTo) } : {}) } } : {}),
      ...(search ? { OR: [{ code: { contains: search, mode: 'insensitive' } }, { customerName: { contains: search, mode: 'insensitive' } }] } : {}),
    };
    const [items, total, completed] = await this.prisma.$transaction([
      this.prisma.sale.findMany({ where, include: { branch: { select: { id: true, name: true } }, payments: { select: { method: true } } }, orderBy: { id: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.sale.count({ where }),
      this.prisma.sale.aggregate({ where: { AND: [where, { status: 'COMPLETED' }] }, _sum: { total: true }, _count: true }),
    ]);
    return { items, total, page: q.page, totalPages: Math.max(1, Math.ceil(total / q.limit)), completedCount: completed._count, completedTotal: completed._sum.total ?? ZERO };
  }

  async sale(companyId: number, id: number) {
    const sale = await this.prisma.sale.findFirst({ where: { id, companyId }, include: saleInclude });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    const users = await this.userNames([sale.userId, ...(sale.voidedBy ? [sale.voidedBy] : [])]);
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { name: true, commercialName: true } });
    return { ...sale, company, seller: users.get(sale.userId) ?? 'Usuario', voidedByName: sale.voidedBy ? users.get(sale.voidedBy) ?? 'Usuario' : null };
  }

  /** Cobra, registra la venta y descuenta el inventario en una sola transacción: si algo falla, no queda nada. */
  async create(companyId: number, userId: number, dto: CreateSaleDto) {
    if (new Set(dto.lines.map(line => line.productId)).size !== dto.lines.length) throw new BadRequestException('No repita productos: sume las cantidades en una sola línea');
    const id = await companyTransaction(this.prisma, companyId, async tx => {
      const prior = await tx.sale.findUnique({ where: { companyId_requestId: { companyId, requestId: dto.requestId.toLowerCase() } }, include: { items: true } });
      if (prior) {
        const same = prior.branchId === dto.branchId && prior.items.length === dto.lines.length && dto.lines.every(line => prior.items.some(item => item.productId === line.productId && item.quantity.eq(line.quantity)));
        if (!same) throw new ConflictException('La referencia ya fue usada para otra venta');
        return prior.id;
      }
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, companyId, isActive: true, deletedAt: null } });
      if (!branch) throw new BadRequestException('La sucursal no está disponible');
      const customer = dto.customerId ? await tx.customer.findFirst({ where: { id: dto.customerId, companyId, isActive: true, deletedAt: null } }) : null;
      if (dto.customerId && !customer) throw new BadRequestException('El cliente no está disponible');

      const ids = dto.lines.map(line => line.productId);
      const products = await tx.product.findMany({ where: { id: { in: ids }, companyId, isActive: true, deletedAt: null }, select: { id: true, name: true, categoryId: true } });
      const prices = await this.currentPrices(tx, companyId, ids);
      const campaigns = await this.activeCampaigns(tx, companyId);
      const lines = dto.lines.map(line => {
        const product = products.find(item => item.id === line.productId);
        if (!product) throw new BadRequestException('Producto no disponible para la venta');
        const price = prices.find(item => item.productId === product.id);
        if (!price) throw new ConflictException(`${product.name} no tiene precio asignado`);
        const campaign = bestCampaign(campaigns, product);
        const percent = campaign?.percent ?? ZERO;
        return { productId: product.id, quantity: line.quantity, unitPrice: price.price, campaignId: campaign?.id ?? null, percent, ...lineAmounts(price.price, line.quantity, percent) };
      });
      const totals = saleTotals(lines);
      if (!totals.total.eq(money(dto.expectedTotal))) throw new ConflictException(`Los precios o las campañas cambiaron: el total ahora es $${totals.total.toFixed(2)}. Revise la venta antes de cobrar.`);

      let payment: ReturnType<typeof settlePayment>;
      try { payment = settlePayment(dto.payment, totals.total, () => `SIM-${randomBytes(4).toString('hex').toUpperCase()}`); }
      catch (error) { if (error instanceof PaymentError) throw new BadRequestException(error.message); throw error; }

      const code = saleCode((await tx.sale.count({ where: { companyId } })) + 1);
      const sale = await tx.sale.create({
        data: {
          code, companyId, branchId: branch.id, customerId: customer?.id ?? null, customerName: customer?.name ?? (dto.customerName || 'Consumidor final'), userId, requestId: dto.requestId.toLowerCase(),
          subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax, total: totals.total,
          items: { create: lines.map(line => ({ productId: line.productId, quantity: line.quantity, unitPrice: line.unitPrice, campaignId: line.campaignId, discountPercent: line.percent, discountAmount: line.discount, subtotal: line.net, taxAmount: line.tax, total: line.total })) },
          payments: { create: payment },
        },
        include: { items: true },
      });
      const movements = await this.inventory.deliverWithin(tx, companyId, userId, { requestId: dto.requestId, branchId: branch.id, saleId: sale.id, reason: `Venta ${code}`, lines: dto.lines });
      for (const item of sale.items) {
        const movement = movements.find(row => row.productId === item.productId);
        if (!movement) throw new ConflictException('La referencia ya fue usada para otra entrega');
        await tx.saleItem.update({ where: { id: item.id }, data: { unitCost: movement.unitCost } });
      }
      await this.dte.issueWithin(tx, companyId, sale.id);
      await this.audit.record(tx, { controller: 'sales', action: 'CREATE_SALE', recordId: sale.id, modifiedData: { companyId, code, total: totals.total, method: payment.method, branchId: branch.id }, userId });
      return sale.id;
    });
    return this.sale(companyId, id);
  }

  /** Anular no borra: el stock vuelve al mismo lote y espacio con un movimiento nuevo y el pago queda revertido. */
  async voidSale(companyId: number, userId: number, id: number, dto: VoidSaleDto) {
    await companyTransaction(this.prisma, companyId, async tx => {
      const sale = await tx.sale.findFirst({ where: { id, companyId } });
      if (!sale) throw new NotFoundException('Venta no encontrada');
      if (sale.status === 'VOIDED') throw new ConflictException('La venta ya está anulada');
      if (await tx.inventoryMovement.count({ where: { referenceType: 'return', referenceId: sale.id, product: { companyId } } })) throw new ConflictException('Esta venta ya tiene devoluciones registradas en Inventario; no se puede anular completa');
      await this.inventory.reverseWithin(tx, companyId, userId, { requestId: sale.requestId, reason: `Anulación ${sale.code}: ${dto.reason}` });
      await tx.sale.update({ where: { id }, data: { status: 'VOIDED', voidedAt: new Date(), voidedBy: userId, voidReason: dto.reason } });
      await tx.salePayment.updateMany({ where: { saleId: id }, data: { status: 'REVERSED' } });
      await this.audit.record(tx, { controller: 'sales', action: 'VOID_SALE', recordId: id, originalData: { companyId, status: 'COMPLETED' }, modifiedData: { companyId, status: 'VOIDED', reason: dto.reason }, userId });
    });
    return this.sale(companyId, id);
  }
}
