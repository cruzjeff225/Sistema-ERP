import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Verificación del módulo de Ventas contra la API. Registra ventas reales y las anula: use una base de prueba.
const base = process.env.ERP_TEST_API_URL ?? 'http://localhost:3000/api';
let token = '', companyId = 0;

async function call(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(companyId ? { 'X-Company-Id': String(companyId) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  const json = text ? JSON.parse(text) : undefined;
  return { status: response.status, data: json?.data, text };
}
async function api(path: string, method = 'GET', body?: unknown, expected = method === 'POST' ? 201 : 200) {
  const result = await call(path, method, body);
  assert.equal(result.status, expected, `${method} ${path}: ${result.status} ${result.text.slice(0, 600)}`);
  return result.data;
}
const pass = (message: string) => console.log('PASS ' + message);
const num = (value: unknown) => Number(value);
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' }).format(new Date());

async function main() {
  const login = await api('/auth/login', 'POST', { email: process.env.ERP_TEST_EMAIL ?? process.env.SEED_ADMIN_EMAIL, password: process.env.ERP_TEST_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD }, 200);
  token = login.accessToken; companyId = login.user.companies[0].id;
  assert.equal((await api('/inventory/reconciliation')).consistent, true, 'La conciliación inicial debe estar limpia');

  // Una sucursal con al menos 3 unidades de algún producto
  const { branches } = await api('/sales/catalogs');
  let branchId = 0, product: any;
  for (const branch of branches) {
    product = (await api(`/sales/sellable?branchId=${branch.id}`)).find((row: any) => num(row.available) >= 3);
    if (product) { branchId = branch.id; break; }
  }
  assert(product, 'Se necesita existencia en alguna sucursal');
  const available = async () => num((await api(`/sales/sellable?branchId=${branchId}`)).find((row: any) => row.id === product.id)?.available ?? 0);
  const initial = await available();

  // Campañas activas previas fuera del camino
  const previous = (await api('/sales/campaigns')).filter((row: any) => row.isActive);
  for (const row of previous) await api(`/sales/campaigns/${row.id}/status`, 'PATCH', { isActive: false });

  const row = (await api(`/sales/prices?limit=100&search=${encodeURIComponent(product.sku)}`)).items.find((item: any) => item.productId === product.id);
  const price = await api('/sales/prices', 'POST', { productId: product.id, profitPercent: 30 });
  assert.equal(num(price.price), round(num(row.averageCost) * 1.3));
  await api('/sales/prices', 'POST', { productId: product.id, profitPercent: -1 }, 400);
  assert((await api(`/sales/prices/${product.id}/history`)).length >= 1);
  pass(`precio de ${product.name}: costo ${row.averageCost} + 30 % = ${price.price}`);

  const campaign = { name: 'Prueba verificación', percent: 99, startsOn: today, endsOn: today, scope: 'PRODUCTS', productIds: [product.id] };
  const warned = await call('/sales/campaigns', 'POST', campaign);
  assert.equal(warned.status, 409); assert.match(warned.text, /bajo el costo/);
  const small = await api('/sales/campaigns', 'POST', { ...campaign, percent: 5 });
  const bigger = await api('/sales/campaigns', 'POST', { ...campaign, percent: 10 });
  const offer = (await api(`/sales/sellable?branchId=${branchId}`)).find((item: any) => item.id === product.id);
  assert.equal(num(offer.campaign.percent), 10);
  pass('campañas: aviso bajo costo y se aplica solo la mayor');

  const gross = round(num(price.price) * 2), discount = round(gross * 0.1), net = round(gross - discount), total = round(net + round(net * 0.13));
  const sale = (payment: object, extra: object = {}) => ({ requestId: randomUUID(), branchId, customerName: 'Cliente de prueba', lines: [{ productId: product.id, quantity: 2 }], payment, expectedTotal: total, ...extra });

  await api('/sales', 'POST', sale({ method: 'CASH', receivedAmount: 0 }), 400);
  await api('/sales', 'POST', sale({ method: 'CARD', cardBrand: 'Visa', cardLast4: '0000' }), 400);
  await api('/sales', 'POST', sale({ method: 'TRANSFER' }), 400);
  await api('/sales', 'POST', sale({ method: 'CASH', receivedAmount: 999999 }, { expectedTotal: total + 1 }), 409);
  await api('/sales', 'POST', sale({ method: 'CASH', receivedAmount: 99999999 }, { lines: [{ productId: product.id, quantity: initial + 1 }], expectedTotal: 0 }), 409);
  assert.equal(await available(), initial);
  pass('pagos rechazados, total desactualizado y falta de existencia no mueven nada');

  const order = sale({ method: 'CASH', receivedAmount: total + 5 });
  const created = await api('/sales', 'POST', order);
  assert.match(created.code, /^VT-\d{6}$/);
  assert.equal(num(created.total), total);
  assert.equal(num(created.discount), discount);
  assert.equal(num(created.payments[0].changeAmount), 5);
  assert(num(created.items[0].unitCost) > 0);
  assert.equal(await available(), initial - 2);
  assert.equal((await api('/sales', 'POST', order)).id, created.id);
  assert.equal(await available(), initial - 2);
  pass(`${created.code}: total ${created.total}, salida de inventario única aunque se reenvíe`);

  const kardex = await api(`/inventory/kardex?productId=${product.id}&limit=100&page=1`);
  const last = await api(`/inventory/kardex?productId=${product.id}&limit=100&page=${Math.max(1, Math.ceil(kardex.total / 100))}`);
  assert(last.items.some((item: any) => item.sale?.code === created.code), 'El Kardex muestra el código de la venta');
  await api('/inventory/sale-deliveries/reversal', 'POST', { requestId: order.requestId, reason: 'Intento fuera de Ventas' }, 409);
  pass('Kardex identifica la venta e Inventario no puede revertirla por fuera');

  await api(`/sales/${created.id}/void`, 'POST', { reason: 'no' }, 400);
  const voided = await api(`/sales/${created.id}/void`, 'POST', { reason: 'Venta de verificación' });
  assert.equal(voided.status, 'VOIDED');
  assert.equal(voided.payments[0].status, 'REVERSED');
  assert.equal(await available(), initial);
  await api(`/sales/${created.id}/void`, 'POST', { reason: 'Otra vez' }, 409);
  pass('anulación: stock devuelto, pago revertido y no se anula dos veces');

  for (const method of [{ method: 'CARD', cardBrand: 'Visa', cardLast4: '4242' }, { method: 'TRANSFER', reference: 'TRX-1' }]) {
    const other = await api('/sales', 'POST', sale(method));
    if (method.method === 'CARD') assert.match(other.payments[0].authorizationCode, /^SIM-/);
    await api(`/sales/${other.id}/void`, 'POST', { reason: 'Venta de verificación' });
  }
  pass('tarjeta simulada y transferencia');

  const list = await api('/sales?status=VOIDED&search=prueba');
  assert(list.total >= 3);
  for (const item of [small, bigger]) await api(`/sales/campaigns/${item.id}/status`, 'PATCH', { isActive: false });
  for (const item of previous) await api(`/sales/campaigns/${item.id}/status`, 'PATCH', { isActive: true });
  assert.equal(await available(), initial);
  const after = await api('/inventory/reconciliation');
  assert.equal(after.consistent, true, 'Conciliación final: ' + JSON.stringify(after.issues.slice(0, 3)));
  pass('conciliación de inventario limpia al terminar');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
