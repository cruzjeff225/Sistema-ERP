import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartTotals, lineAmounts, pricePreview } from '../src/utils/sales-format';
import { visibleSalesSections } from '../src/config/sales.config';

test('la vista previa del precio usa el porcentaje sobre el costo', () => {
  const preview = pricePreview('10', 30);
  assert.equal(preview.price, 13);
  assert.equal(preview.priceWithTax, 14.69);
  assert.equal(preview.profit, 3);
  assert.equal(pricePreview('3.3333', 15).price, 3.83);
});

test('los importes de la venta redondean igual que el servidor', () => {
  assert.deepEqual(lineAmounts('13.00', 3, '20.00'), { gross: 39, discount: 7.8, net: 31.2, tax: 4.06, total: 35.26 });
  assert.deepEqual(cartTotals([{ price: '13.00', quantity: 3, percent: 20 }, { price: '0.35', quantity: 7, percent: 0 }]), { subtotal: 41.45, discount: 7.8, tax: 4.38, total: 38.03 });
});

test('cada sección de Ventas pide su propio permiso', () => {
  assert.deepEqual(visibleSalesSections(permission => permission === 'sales.create').map(section => section.id), ['new-sale']);
  assert.deepEqual(visibleSalesSections(permission => permission === 'customers.view').map(section => section.id), ['customers']);
});
