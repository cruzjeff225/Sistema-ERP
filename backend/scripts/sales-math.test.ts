import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import { bestCampaign, campaignEnd, campaignStart, lineAmounts, PaymentError, priceFromCost, saleCode, saleTotals, settlePayment } from '../src/modules/sales/sales-math';

const d = (value: string) => new Prisma.Decimal(value);
const authorization = () => 'SIM-TEST';

test('el porcentaje de ganancia va sobre el costo', () => {
  assert.equal(priceFromCost('10', 30).toFixed(2), '13.00');
  assert.equal(priceFromCost('3.3333', 15).toFixed(2), '3.83');
  assert.equal(lineAmounts('13.00', 1).total.toFixed(2), '14.69');
});

test('el descuento va antes del IVA y los totales cuadran', () => {
  const line = lineAmounts('13.00', 3, 20);
  assert.deepEqual([line.gross, line.discount, line.net, line.tax, line.total].map(value => value.toFixed(2)), ['39.00', '7.80', '31.20', '4.06', '35.26']);
  const totals = saleTotals([line, lineAmounts('0.35', 7)]);
  assert.ok(totals.subtotal.sub(totals.discount).add(totals.tax).eq(totals.total));
});

test('entre varias campañas se usa solo la mayor', () => {
  const campaigns = [
    { id: 1, name: 'Todo', percent: 5, scope: 'ALL', items: [] },
    { id: 2, name: 'Categoría', percent: 15, scope: 'CATEGORY', items: [{ categoryId: 7, productId: null }] },
    { id: 3, name: 'Producto', percent: 10, scope: 'PRODUCTS', items: [{ categoryId: null, productId: 4 }] },
  ];
  assert.equal(bestCampaign(campaigns, { id: 4, categoryId: 7 })!.id, 2);
  assert.equal(bestCampaign(campaigns, { id: 4, categoryId: 1 })!.id, 3);
  assert.equal(bestCampaign(campaigns, { id: 9, categoryId: 1 })!.id, 1);
  assert.equal(bestCampaign(campaigns.slice(1), { id: 9, categoryId: 1 }), null);
});

test('efectivo: calcula el cambio y no acepta menos del total', () => {
  assert.equal(settlePayment({ method: 'CASH', receivedAmount: 20 }, d('14.69'), authorization).changeAmount!.toFixed(2), '5.31');
  assert.throws(() => settlePayment({ method: 'CASH', receivedAmount: 14 }, d('14.69'), authorization), PaymentError);
  assert.throws(() => settlePayment({ method: 'CASH' }, d('1'), authorization), PaymentError);
});

test('tarjeta simulada: aprueba, rechaza 0000 y solo guarda los últimos 4 dígitos', () => {
  const paid = settlePayment({ method: 'CARD', cardBrand: 'Visa', cardLast4: '4242' }, d('10'), authorization);
  assert.equal(paid.authorizationCode, 'SIM-TEST');
  assert.equal(paid.cardLast4, '4242');
  assert.throws(() => settlePayment({ method: 'CARD', cardBrand: 'Visa', cardLast4: '0000' }, d('10'), authorization), /rechazada/);
  assert.throws(() => settlePayment({ method: 'CARD', cardBrand: 'Visa', cardLast4: '4111111111111111' }, d('10'), authorization), PaymentError);
});

test('transferencia exige referencia; el código y los días de campaña tienen formato fijo', () => {
  assert.throws(() => settlePayment({ method: 'TRANSFER', reference: '  ' }, d('1'), authorization), PaymentError);
  assert.equal(settlePayment({ method: 'TRANSFER', reference: ' 9981 ' }, d('1'), authorization).reference, '9981');
  assert.equal(saleCode(12), 'VT-000012');
  assert.equal(campaignStart('2026-12-04').toISOString(), '2026-12-04T06:00:00.000Z');
  assert.equal(campaignEnd('2026-12-04').toISOString(), '2026-12-05T05:59:59.999Z');
});
