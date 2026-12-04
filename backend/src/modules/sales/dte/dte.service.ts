import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { companyTransaction } from '../../../common/services/company-transaction';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service';
import { buildInvoice, controlNumber, type Invoice } from './dte-builder';
import { invoicePdf } from './dte-pdf';

const place = { department: { select: { name: true } }, municipality: { select: { name: true } } } as const;

@Injectable()
export class DteService {
  constructor(private readonly prisma: PrismaService) {}

  /** Emite la factura de la venta dentro de la transacción dada. Si ya existe, devuelve la guardada: no se regenera. */
  async issueWithin(tx: Prisma.TransactionClient, companyId: number, saleId: number) {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, companyId },
      include: {
        document: true, payments: { orderBy: { id: 'asc' }, take: 1 }, branch: { include: place }, customer: { include: place },
        company: { include: place },
        items: { orderBy: { id: 'asc' }, include: { product: { select: { sku: true, name: true, purchaseUnit: { select: { name: true } } } } } },
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    if (sale.document) return sale.document;

    const sequence = (await tx.saleDocument.count({ where: { companyId, branchId: sale.branchId } })) + 1;
    const generationCode = randomUUID().toUpperCase();
    const located = <T extends { department: { name: string } | null; municipality: { name: string } | null }>(row: T) => ({ ...row, department: row.department?.name ?? null, municipality: row.municipality?.name ?? null });
    const payment = sale.payments[0]!;
    const content = buildInvoice({
      generationCode, branchId: sale.branchId, sequence, date: sale.saleDate,
      company: { ...located(sale.company), activity: sale.company.commercialLine1 },
      branch: located(sale.branch),
      customer: sale.customer ? located(sale.customer) : null,
      customerName: sale.customerName,
      items: sale.items.map(item => ({ code: item.product.sku, description: item.product.name, unit: item.product.purchaseUnit.name, quantity: item.quantity, discount: item.discountAmount, tax: item.taxAmount, total: item.total })),
      total: sale.total, tax: sale.tax,
      payment: { method: payment.method, amount: payment.amount, reference: payment.authorizationCode ?? payment.reference },
    });
    return tx.saleDocument.create({ data: { saleId: sale.id, companyId, branchId: sale.branchId, generationCode, controlNumber: controlNumber(sale.branchId, sequence), content } });
  }

  /** Las ventas anteriores a la factura electrónica la reciben la primera vez que se pide. */
  private async document(companyId: number, saleId: number) {
    return await this.prisma.saleDocument.findFirst({ where: { saleId, companyId } })
      ?? await companyTransaction(this.prisma, companyId, tx => this.issueWithin(tx, companyId, saleId));
  }

  async json(companyId: number, saleId: number) {
    const document = await this.document(companyId, saleId);
    // PostgreSQL no conserva el orden de las claves: se devuelve el orden del formato oficial.
    return { filename: `${document.generationCode}.json`, content: Buffer.from(JSON.stringify(ordered(document.content as unknown as Invoice), null, 2), 'utf8') };
  }

  async pdf(companyId: number, saleId: number) {
    const document = await this.document(companyId, saleId);
    const sale = await this.prisma.sale.findFirstOrThrow({
      where: { id: saleId, companyId },
      include: {
        company: { select: { logo: true } }, branch: { include: place }, customer: { include: place },
        items: { orderBy: { id: 'asc' }, include: { product: { select: { purchaseUnit: { select: { name: true } } } } } },
      },
    });
    const user = await this.prisma.user.findUnique({ where: { id: sale.userId }, select: { username: true, employee: { select: { fullName: true } } } });
    const names = (row: { department: { name: string } | null; municipality: { name: string } | null } | null) => [row?.municipality?.name, row?.department?.name].filter(Boolean).join(', ');
    const content = await invoicePdf(document.content as unknown as Invoice, {
      logo: sale.company.logo, establishment: sale.branch.name, seller: user?.employee.fullName || user?.username || '', saleCode: sale.code, voided: sale.status === 'VOIDED',
      units: sale.items.map(item => item.product.purchaseUnit.name), issuerPlace: names(sale.branch), receiverPlace: names(sale.customer),
    });
    return { filename: `${document.generationCode}.pdf`, content };
  }
}

const keys = {
  root: ['identificacion', 'documentoRelacionado', 'emisor', 'receptor', 'otrosDocumentos', 'ventaTercero', 'cuerpoDocumento', 'resumen', 'extension', 'apendice', 'firmaElectronica', 'selloRecibido'],
  identificacion: ['version', 'ambiente', 'tipoDte', 'numeroControl', 'codigoGeneracion', 'tipoModelo', 'tipoOperacion', 'tipoContingencia', 'motivoContin', 'fecEmi', 'horEmi', 'tipoMoneda'],
  emisor: ['nit', 'nrc', 'nombre', 'codActividad', 'descActividad', 'nombreComercial', 'tipoEstablecimiento', 'direccion', 'telefono', 'correo', 'codEstableMH', 'codEstable', 'codPuntoVentaMH', 'codPuntoVenta'],
  receptor: ['tipoDocumento', 'numDocumento', 'nrc', 'nombre', 'codActividad', 'descActividad', 'direccion', 'telefono', 'correo'],
  direccion: ['departamento', 'municipio', 'complemento'],
  cuerpoDocumento: ['numItem', 'tipoItem', 'numeroDocumento', 'cantidad', 'codigo', 'codTributo', 'uniMedida', 'descripcion', 'precioUni', 'montoDescu', 'ventaNoSuj', 'ventaExenta', 'ventaGravada', 'tributos', 'psv', 'noGravado', 'ivaItem'],
  resumen: ['totalNoSuj', 'totalExenta', 'totalGravada', 'subTotalVentas', 'descuNoSuj', 'descuExenta', 'descuGravada', 'porcentajeDescuento', 'totalDescu', 'tributos', 'subTotal', 'ivaRete1', 'reteRenta', 'montoTotalOperacion', 'totalNoGravado', 'totalPagar', 'totalLetras', 'totalIva', 'saldoFavor', 'condicionOperacion', 'pagos', 'numPagoElectronico'],
  pagos: ['codigo', 'montoPago', 'referencia', 'plazo', 'periodo'],
  extension: ['nombEntrega', 'docuEntrega', 'nombRecibe', 'docuRecibe', 'observaciones', 'placaVehiculo'],
} as Record<string, string[]>;

export function ordered(value: unknown, name = 'root'): unknown {
  if (Array.isArray(value)) return value.map(item => ordered(item, name));
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  return Object.fromEntries((keys[name] ?? Object.keys(source)).filter(key => key in source).map(key => [key, ordered(source[key], key)]));
}
