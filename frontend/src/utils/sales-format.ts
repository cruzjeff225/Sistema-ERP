export const paymentLabels: Record<string, string> = { CASH: 'Efectivo', CARD: 'Tarjeta (simulada)', TRANSFER: 'Transferencia' };
export const saleStatusLabels: Record<string, string> = { COMPLETED: 'Completada', VOIDED: 'Anulada' };
export const campaignStateLabels: Record<string, string> = { RUNNING: 'Vigente', SCHEDULED: 'Programada', ENDED: 'Finalizada', INACTIVE: 'Desactivada' };
export const campaignScopeLabels: Record<string, string> = { ALL: 'Todos los productos', CATEGORY: 'Por categoría', PRODUCTS: 'Productos elegidos' };
export const cardBrands = ['Visa', 'Mastercard', 'American Express'];

// Los importes se calculan en centavos enteros, con el mismo redondeo que el servidor, para que el total coincida.
const cents = (value: string | number) => Math.round(Number(value) * 100);
const divideRound = (value: number, divisor: number) => Math.floor((value + divisor / 2) / divisor);
export const taxRate = 13;

export function lineAmounts(unitPrice: string | number, quantity: number, discountPercent: string | number = 0) {
  const gross = cents(unitPrice) * quantity;
  const discount = divideRound(gross * cents(discountPercent), 10000);
  const net = gross - discount;
  const tax = divideRound(net * taxRate, 100);
  return { gross: gross / 100, discount: discount / 100, net: net / 100, tax: tax / 100, total: (net + tax) / 100 };
}

export function cartTotals(lines: { price: string | number; quantity: number; percent: string | number }[]) {
  const sum = lines.reduce((acc, line) => {
    const amounts = lineAmounts(line.price, line.quantity, line.percent);
    return { subtotal: acc.subtotal + cents(amounts.gross), discount: acc.discount + cents(amounts.discount), tax: acc.tax + cents(amounts.tax), total: acc.total + cents(amounts.total) };
  }, { subtotal: 0, discount: 0, tax: 0, total: 0 });
  return { subtotal: sum.subtotal / 100, discount: sum.discount / 100, tax: sum.tax / 100, total: sum.total / 100 };
}

/** Vista previa del precio: la ganancia va sobre el costo (costo × (1 + %)). */
export function pricePreview(cost: string | number, profitPercent: number) {
  const costUnits = Math.round(Number(cost) * 10000);
  const price = divideRound(costUnits * (10000 + Math.round(profitPercent * 100)), 1000000) / 100;
  const profit = price - Number(cost);
  return { price, priceWithTax: lineAmounts(price, 1).total, profit, margin: price > 0 ? (profit / price) * 100 : 0 };
}
