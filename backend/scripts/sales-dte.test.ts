import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineAmounts, saleTotals } from '../src/modules/sales/sales-math';
import { amountInWords, buildInvoice, receiverDocument } from '../src/modules/sales/dte/dte-builder';
import { addressCodes } from '../src/modules/sales/dte/dte-catalogs';
import { invoicePdf } from '../src/modules/sales/dte/dte-pdf';

const lines = [lineAmounts('35.33', 1), lineAmounts('7.54', 3, 10)];
const totals = saleTotals(lines);
const invoice = buildInvoice({
  generationCode: '00000000-0000-4000-8000-000000000000', branchId: 2, sequence: 7, date: new Date('2026-12-04T22:30:05Z'),
  company: { name: 'Empresa de Prueba, S.A. de C.V.', commercialName: 'Prueba', nit: '0614-010190-101-2', nrc: '123456-7', activityCode: '47522', activity: 'Ferretería', address: 'Calle 1', department: 'San Salvador', municipality: 'San Salvador Centro', phone: '2200-0000', email: 'a@example.com' },
  branch: { address: 'Calle 2', department: 'San Salvador', municipality: 'San Salvador Este', phone: null, email: null },
  customer: null, customerName: 'Consumidor final',
  items: lines.map((line, index) => ({ code: `P-${index}`, description: 'Producto', unit: index ? 'Rollo' : 'Unidad', quantity: index ? 3 : 1, discount: line.discount, tax: line.tax, total: line.total })),
  total: totals.total, tax: totals.tax,
  payment: { method: 'CASH', amount: totals.total, reference: null },
});

test('los precios van con IVA incluido y cada línea cuadra con lo cobrado', () => {
  for (const line of invoice.cuerpoDocumento) assert.equal((line.precioUni * line.cantidad - line.montoDescu).toFixed(2), line.ventaGravada.toFixed(2));
  assert.equal(invoice.resumen.totalPagar.toFixed(2), totals.total.toFixed(2));
  assert.equal(invoice.resumen.totalIva.toFixed(2), totals.tax.toFixed(2));
  assert.equal(invoice.cuerpoDocumento.reduce((sum, line) => sum + line.ventaGravada, 0).toFixed(2), invoice.resumen.totalGravada.toFixed(2));
});

test('identificación, códigos y ausencia de sello y firma', () => {
  assert.equal(invoice.identificacion.numeroControl, 'DTE-01-M002P001-000000000000007');
  assert.deepEqual([invoice.identificacion.fecEmi, invoice.identificacion.horEmi], ['2026-12-04', '16:30:05']);
  assert.equal(invoice.emisor.nit, '06140101901012');
  assert.deepEqual(invoice.emisor.direccion, { departamento: '06', municipio: '22', complemento: 'Calle 2' });
  assert.deepEqual(invoice.cuerpoDocumento.map(line => line.uniMedida), [59, 99]);
  assert.equal(invoice.selloRecibido, null);
  assert.equal(invoice.firmaElectronica, null);
  assert.deepEqual(addressCodes('La Libertad', 'La Libertad Sur'), { departamento: '05', municipio: '28' });
});

test('documento del receptor y total en letras', () => {
  assert.deepEqual(receiverDocument('000000000'), { tipoDocumento: '13', numDocumento: '00000000-0' });
  assert.equal(receiverDocument('0614-210398-103-5').tipoDocumento, '36');
  assert.equal(receiverDocument(null).tipoDocumento, null);
  assert.equal(amountInWords('7.50'), 'SIETE 50/100');
  assert.equal(amountInWords('21'), 'VEINTIUNO 00/100');
  assert.equal(amountInWords('1001.05'), 'MIL UNO 05/100');
  assert.equal(amountInWords('21345.99'), 'VEINTIÚN MIL TRESCIENTOS CUARENTA Y CINCO 99/100');
  assert.equal(amountInWords('1000000'), 'UN MILLÓN 00/100');
});

test('el PDF se genera', async () => {
  const pdf = await invoicePdf(invoice, { logo: null, establishment: 'Sucursal', seller: 'Vendedor', saleCode: 'V-000001', voided: true, units: ['Unidad', 'Rollo'], issuerPlace: '', receiverPlace: '' });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});
