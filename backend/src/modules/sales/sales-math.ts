import { Prisma } from '@prisma/client';

const Decimal = Prisma.Decimal;
type Amount = Prisma.Decimal | string | number;

/** IVA de El Salvador: todas las ventas lo llevan. */
export const TAX_RATE = new Decimal('0.13');
export const money = (value: Amount) => new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Precio sin IVA = costo promedio × (1 + % de ganancia sobre el costo). */
export function priceFromCost(cost: Amount, profitPercent: Amount) {
  return money(new Decimal(cost).mul(new Decimal(profitPercent).div(100).add(1)));
}

export type CampaignRule = {
  id: number; name: string; percent: Amount; scope: string;
  items: { categoryId: number | null; productId: number | null }[];
};

/** Si a un producto le aplican varias campañas vigentes, se usa solo la de mayor porcentaje: no se suman. */
export function bestCampaign<T extends CampaignRule>(campaigns: T[], product: { id: number; categoryId: number }) {
  let best: T | null = null;
  for (const campaign of campaigns) {
    const applies = campaign.scope === 'ALL' || campaign.items.some(item =>
      campaign.scope === 'CATEGORY' ? item.categoryId === product.categoryId : item.productId === product.id);
    if (applies && (!best || new Decimal(campaign.percent).gt(best.percent))) best = campaign;
  }
  return best;
}

/** El descuento se aplica sobre el precio sin IVA; el IVA se calcula después, línea por línea. */
export function lineAmounts(unitPrice: Amount, quantity: Amount, discountPercent: Amount = 0) {
  const gross = money(new Decimal(unitPrice).mul(quantity));
  const discount = money(gross.mul(discountPercent).div(100));
  const net = gross.sub(discount);
  const tax = money(net.mul(TAX_RATE));
  return { gross, discount, net, tax, total: net.add(tax) };
}

export function saleTotals(lines: { gross: Prisma.Decimal; discount: Prisma.Decimal; tax: Prisma.Decimal; total: Prisma.Decimal }[]) {
  const add = (pick: (line: (typeof lines)[number]) => Prisma.Decimal) => lines.reduce((sum, line) => sum.add(pick(line)), new Decimal(0));
  return { subtotal: add(line => line.gross), discount: add(line => line.discount), tax: add(line => line.tax), total: add(line => line.total) };
}

export const saleCode = (sequence: number) => `VT-${String(sequence).padStart(6, '0')}`;

/** Días de campaña en hora de El Salvador: desde las 00:00 del inicio hasta el final del último día. */
export const campaignStart = (day: string) => new Date(`${day}T00:00:00.000-06:00`);
export const campaignEnd = (day: string) => new Date(`${day}T23:59:59.999-06:00`);

export type PaymentInput = { method: 'CASH' | 'CARD' | 'TRANSFER'; receivedAmount?: number; reference?: string; cardBrand?: string; cardLast4?: string };

/**
 * Valida el pago y arma lo que se guarda. La tarjeta es una simulación: no se pide el número completo,
 * y los dígitos 0000 sirven para probar un rechazo.
 */
export function settlePayment(payment: PaymentInput, total: Prisma.Decimal, authorization: () => string) {
  const base = { method: payment.method, amount: total, receivedAmount: null as Prisma.Decimal | null, changeAmount: null as Prisma.Decimal | null, reference: null as string | null, cardBrand: null as string | null, cardLast4: null as string | null, authorizationCode: null as string | null };
  if (payment.method === 'CASH') {
    if (payment.receivedAmount === undefined) throw new PaymentError('Indique el efectivo recibido');
    const received = money(payment.receivedAmount);
    if (received.lt(total)) throw new PaymentError(`El efectivo recibido ($${received.toFixed(2)}) no cubre el total ($${total.toFixed(2)})`);
    return { ...base, receivedAmount: received, changeAmount: received.sub(total) };
  }
  if (payment.method === 'CARD') {
    if (!payment.cardBrand?.trim() || !/^\d{4}$/.test(payment.cardLast4 ?? '')) throw new PaymentError('Indique la marca de la tarjeta y sus últimos 4 dígitos');
    if (payment.cardLast4 === '0000') throw new PaymentError('Tarjeta rechazada (simulación). La venta no se registró; intente con otro método.');
    return { ...base, cardBrand: payment.cardBrand.trim(), cardLast4: payment.cardLast4!, authorizationCode: authorization() };
  }
  if (!payment.reference?.trim()) throw new PaymentError('Indique el número de referencia de la transferencia');
  return { ...base, reference: payment.reference.trim() };
}

export class PaymentError extends Error {}
