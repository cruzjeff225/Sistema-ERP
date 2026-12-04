import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { Invoice } from './dte-builder';

/** Representación gráfica de la factura, con la disposición habitual del documento tributario electrónico. */
export type PdfContext = {
  logo: string | null; establishment: string; seller: string; saleCode: string; voided: boolean;
  /** Nombres que en el JSON van como códigos. */
  units: string[]; issuerPlace: string; receiverPlace: string;
};

const RED = '#c8102e', GRAY = '#e9e9e9', LEFT = 36, WIDTH = 540, BOTTOM = 735;
const money = (value: number) => `$${value.toFixed(2)}`;
const documentTypes: Record<string, string> = { '13': 'DUI', '36': 'NIT', '37': 'Otro' };
const paymentNames: Record<string, string> = { '01': 'EFECTIVO', '03': 'TARJETA (SIMULADA)', '05': 'TRANSFERENCIA' };

export async function invoicePdf(invoice: Invoice, context: PdfContext): Promise<Buffer> {
  const { identificacion: id, emisor, receptor, resumen } = invoice;
  const date = id.fecEmi.split('-').reverse().join('/');
  const qr = await QRCode.toBuffer(`${id.codigoGeneracion}|${id.numeroControl}|${id.fecEmi}|${resumen.totalPagar.toFixed(2)}|SIN TRANSMISION`, { margin: 0, width: 200 });

  const doc = new PDFDocument({ size: 'LETTER', margins: { top: 36, left: LEFT, right: 36, bottom: 20 }, bufferPages: true, info: { Title: id.numeroControl } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const text = (value: string, x: number, y: number, width: number, options: PDFKit.Mixins.TextOptions = {}, size = 7.5, bold = false, color = '#000') => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color).text(value, x, y, { width, ...options });
    return doc.y;
  };
  /** «Etiqueta: valor» y devuelve dónde sigue el siguiente renglón. */
  const field = (label: string, value: string | null | undefined, x: number, y: number, width: number) => {
    doc.fontSize(7.5).fillColor('#000').font('Helvetica-Bold').text(`${label}: `, x, y, { width, continued: true }).font('Helvetica').text(value || ' ');
    return doc.y + 4;
  };
  const rule = (y: number) => doc.moveTo(LEFT, y).lineTo(LEFT + WIDTH, y).lineWidth(1).strokeColor('#000').stroke();

  // Encabezado. PDFKit solo admite logos PNG y JPEG; si no hay, se escribe el nombre.
  const logo = context.logo?.match(/^data:image\/(?:png|jpeg);base64,(.+)$/)?.[1];
  let drawn = false;
  if (logo) try { doc.image(Buffer.from(logo, 'base64'), LEFT, 36, { fit: [170, 62] }); drawn = true; } catch { /* imagen dañada */ }
  if (!drawn) text(emisor.nombreComercial, LEFT, 50, 220, {}, 16, true, RED);
  text('DOCUMENTO TRIBUTARIO ELECTRÓNICO', 256, 46, 320, { align: 'right' }, 13, true);
  text('FACTURA', 256, 64, 320, { align: 'right' }, 13);

  rule(108);
  let y = field('Código de Generación', id.codigoGeneracion, LEFT + 4, 118, 270);
  y = field('Número de Control', id.numeroControl, LEFT + 4, y, 270);
  field('Sello de recepción', invoice.selloRecibido ?? 'No transmitido', LEFT + 4, y, 270);
  y = field('Modelo de Facturación', 'Modelo Facturación Previo', 318, 118, 190);
  y = field('Tipo de Transmisión', 'Sin transmisión', 318, y, 190);
  field('Fecha y Hora de Generación', `${date} - ${id.horEmi.slice(0, 5)}`, 318, y, 190);
  doc.image(qr, 524, 114, { width: 50 });
  rule(170);

  doc.rect(LEFT, 178, 266, 18).fill(GRAY);
  doc.rect(310, 178, 266, 18).fill(GRAY);
  text('EMISOR', LEFT + 4, 183, 100, {}, 8.5, true);
  text('RECEPTOR', 314, 183, 100, {}, 8.5, true);
  const issuerAddress = [emisor.direccion?.complemento, context.issuerPlace].filter(Boolean).join(', ');
  let left = 202;
  for (const [label, value] of [['Nombre o Razón Social', emisor.nombre], ['NIT', emisor.nit], ['NRC', emisor.nrc], ['Actividad Económica', emisor.descActividad], ['Dirección', issuerAddress],
    ['Número de Teléfono', emisor.telefono], ['Correo Electrónico', emisor.correo], ['Nombre Comercial', emisor.nombreComercial], ['Establecimiento', context.establishment]] as const) left = field(label, value, LEFT + 4, left, 258);
  const receiverAddress = [receptor.direccion?.complemento, context.receiverPlace].filter(Boolean).join(', ');
  let right = 202;
  for (const [label, value] of [['Nombre o Razón social', receptor.nombre], ['Tipo de Documento', documentTypes[receptor.tipoDocumento ?? '']], ['No. de doc. de Identificación', receptor.numDocumento],
    ['Dirección', receiverAddress], ['Correo Electrónico', receptor.correo], ['Número de teléfono', receptor.telefono]] as const) right = field(label, value, 314, right, 258);
  y = Math.max(left, right) + 4;
  rule(y);
  y += 12;

  // Detalle.
  const columns = [['N°', 22, 'center'], ['Código', 58, 'center'], ['Cant.', 32, 'center'], ['Unidad', 42, 'center'], ['Descripción', 156, 'left'], ['Precio Unitario', 48, 'right'],
    ['Descuento por Ítem', 48, 'right'], ['Ventas No Sujetas', 42, 'right'], ['Ventas Exentas', 42, 'right'], ['Ventas Gravadas', 50, 'right']] as const;
  const row = (values: readonly string[], height: number, fill: string | null, header = false) => {
    if (fill) doc.rect(LEFT, y, WIDTH, height).fill(fill);
    let x = LEFT;
    columns.forEach(([, width, align], index) => {
      text(values[index]!, x + 2, y + 3, width - 4, { align: header ? 'center' : align }, header ? 6.5 : 7, header, header ? '#fff' : '#000');
      if (!header) doc.rect(x, y, width, height).lineWidth(0.5).strokeColor('#555').stroke();
      x += width;
    });
    y += height;
  };
  const head = () => row(columns.map(column => column[0]), 24, RED, true);
  head();
  invoice.cuerpoDocumento.forEach((line, index) => {
    const values = [String(line.numItem), line.codigo, String(line.cantidad), context.units[index] ?? '', line.descripcion, line.precioUni.toFixed(4), line.montoDescu.toFixed(4), line.ventaNoSuj.toFixed(4), line.ventaExenta.toFixed(4), line.ventaGravada.toFixed(4)];
    doc.font('Helvetica').fontSize(7);
    const height = Math.max(...values.map((value, column) => doc.heightOfString(value, { width: columns[column]![1] - 4 }))) + 6;
    if (y + height > BOTTOM) { doc.addPage(); y = 36; head(); }
    row(values, height, index % 2 ? null : GRAY);
  });

  // Totales.
  if (y + 215 > BOTTOM) { doc.addPage(); y = 36; }
  const top = y + 14;
  const bar = (title: string, x: number, width: number) => { doc.rect(x, top, width, 18).fill(RED); text(title, x + 6, top + 5, width - 12, {}, 9, true, '#fff'); };
  bar('Detalles', LEFT, 306);
  let detail = top + 22;
  for (const [label, value] of [['Total en letras', resumen.totalLetras], ['Condición de la Operación', paymentNames[resumen.pagos[0]!.codigo] ?? 'CONTADO'], ['Observaciones', context.voided ? 'VENTA ANULADA' : ''],
    ['Responsable por parte del EMISOR', ''], ['Responsable por parte del RECEPTOR', ''], ['Número de venta', context.saleCode], ['Vendedor', context.seller], ['IVA incluido en el total', money(resumen.totalIva)]] as const) detail = field(label, value, LEFT + 4, detail, 298) + 1;
  doc.rect(LEFT, top, 306, detail - top).lineWidth(1).strokeColor('#000').stroke();

  bar('Suma Total de Operaciones', 350, 226);
  let sum = top + 18;
  [['Ventas no Sujetas', resumen.totalNoSuj], ['Total Gravada', resumen.totalGravada], ['Monto Global Descuento, Bonificación, Rebajas y Otros a Ventas Gravadas', resumen.descuGravada], ['Sumatoria de Ventas', resumen.subTotalVentas],
    ['Sub-Total', resumen.subTotal], ['IVA Percibido', 0], ['IVA Retenido', resumen.ivaRete1], ['Retención Renta', resumen.reteRenta], ['Monto Total de la Operación', resumen.montoTotalOperacion], ['Total otros Montos no Afectos', resumen.totalNoGravado]]
    .forEach(([label, value], index) => {
      doc.font('Helvetica-Bold').fontSize(7);
      const height = doc.heightOfString(String(label), { width: 158 }) + 6;
      if (index % 2) doc.rect(350, sum, 226, height).fill(GRAY);
      text(String(label), 354, sum + 3, 158, {}, 7, true);
      text(money(Number(value)), 516, sum + 3, 56, { align: 'right' }, 7);
      sum += height;
    });
  doc.rect(350, sum, 226, 18).fill(RED);
  text('Total a pagar:', 354, sum + 5, 150, {}, 8.5, true, '#fff');
  text(money(resumen.totalPagar), 500, sum + 5, 72, { align: 'right' }, 8.5, true, '#fff');
  y = Math.max(detail, sum + 18) + 14;
  text('Documento generado sin transmisión al Ministerio de Hacienda: no tiene sello de recepción ni validez fiscal.', LEFT, y, WIDTH, { align: 'center' }, 8, true, RED);

  const pages = doc.bufferedPageRange().count;
  for (let page = 0; page < pages; page++) {
    doc.switchToPage(page);
    if (context.voided) doc.save().rotate(-35, { origin: [306, 396] }).opacity(0.15).font('Helvetica-Bold').fontSize(110).fillColor(RED).text('ANULADA', 56, 345, { width: 500, align: 'center', lineBreak: false }).restore();
    text(`EMISOR: ${emisor.nombre}`, LEFT, 750, 280, { lineBreak: false }, 6.5);
    text(`SERIE: ${id.numeroControl}   Página ${page + 1} de ${pages}`, 300, 750, 276, { align: 'right', lineBreak: false }, 6.5);
  }
  doc.end();
  return done;
}
