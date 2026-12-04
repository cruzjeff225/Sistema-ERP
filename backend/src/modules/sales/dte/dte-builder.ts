import { Prisma } from '@prisma/client';
import { addressCodes, paymentCodes, unitCode } from './dte-catalogs';

/** Arma el JSON de la Factura (tipo 01). No consulta la base de datos ni transmite nada a Hacienda. */
type Num = Prisma.Decimal | string | number;
type Place = { address: string | null; department?: string | null; municipality?: string | null };

export type DteInput = {
  generationCode: string; branchId: number; sequence: number; date: Date;
  company: Place & { name: string; commercialName: string; nit: string; nrc: string; activityCode: string | null; activity: string | null; phone: string | null; email: string | null };
  branch: Place & { phone: string | null; email: string | null };
  customer: (Place & { name: string; document: string | null; phone: string | null; email: string | null }) | null;
  customerName: string;
  items: { code: string; description: string; unit: string; quantity: Num; discount: Num; tax: Num; total: Num }[];
  total: Num; tax: Num;
  payment: { method: string; amount: Num; reference: string | null };
};

const d = (value: Num) => new Prisma.Decimal(value);
const round = (value: Prisma.Decimal, places: number) => value.toDecimalPlaces(places, Prisma.Decimal.ROUND_HALF_UP).toNumber();
const digits = (value: string) => value.replace(/\D/g, '');

const address = (place: Place) => {
  const codes = addressCodes(place.department, place.municipality);
  return codes && place.address ? { ...codes, complemento: place.address } : null;
};

/** DUI (13), NIT (36) u otro documento (37). */
export function receiverDocument(document: string | null | undefined) {
  const value = document?.trim();
  if (!value) return { tipoDocumento: null, numDocumento: null };
  if (/^\d{8}-?\d$/.test(value)) return { tipoDocumento: '13', numDocumento: `${digits(value).slice(0, 8)}-${digits(value).slice(8)}` };
  if (/^[\d-]+$/.test(value) && digits(value).length === 14) return { tipoDocumento: '36', numDocumento: digits(value) };
  return { tipoDocumento: '37', numDocumento: value };
}

const ones = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const tens = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function words(value: number): string {
  if (value >= 1_000_000) {
    const millions = Math.floor(value / 1_000_000);
    return [millions === 1 ? 'UN MILLÓN' : `${words(millions)} MILLONES`, words(value % 1_000_000)].filter(Boolean).join(' ');
  }
  if (value >= 1000) {
    const thousands = Math.floor(value / 1000);
    return [thousands === 1 ? 'MIL' : `${words(thousands)} MIL`, words(value % 1000)].filter(Boolean).join(' ');
  }
  if (value === 100) return 'CIEN';
  if (value >= 100) return [hundreds[Math.floor(value / 100)], words(value % 100)].filter(Boolean).join(' ');
  if (value < 30) return ones[value]!;
  return value % 10 ? `${tens[Math.floor(value / 10)]} Y ${ones[value % 10]}` : tens[value / 10]!;
}

/** «SIETE 50/100», como lo escribe la factura. */
export function amountInWords(amount: Num) {
  const [whole, cents] = d(amount).toFixed(2).split('.');
  const text = Number(whole) === 0 ? 'CERO' : words(Number(whole)).replace(/VEINTIÚN$/, 'VEINTIUNO').replace(/\bUN$/, 'UNO');
  return `${text} ${cents}/100`;
}

export const controlNumber = (branchId: number, sequence: number) => `DTE-01-M${String(branchId).padStart(3, '0')}P001-${String(sequence).padStart(15, '0')}`;

export function buildInvoice(input: DteInput) {
  const { company, branch, customer } = input;
  const when = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/El_Salvador', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(input.date).map(part => [part.type, part.value]));
  const establishment = `M${String(input.branchId).padStart(3, '0')}`;

  // En la factura los precios llevan el IVA incluido; el precio unitario se despeja del total cobrado para que cuadre.
  const body = input.items.map((item, index) => {
    const discount = d(item.discount).mul('1.13').toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const unitPrice = round(d(item.total).add(discount).div(item.quantity), 8);
    return {
      numItem: index + 1, tipoItem: 1, numeroDocumento: null, cantidad: d(item.quantity).toNumber(), codigo: item.code, codTributo: null,
      uniMedida: unitCode(item.unit), descripcion: item.description, precioUni: unitPrice, montoDescu: discount.toNumber(),
      ventaNoSuj: 0, ventaExenta: 0, ventaGravada: round(d(item.total), 2), tributos: null, psv: unitPrice, noGravado: 0, ivaItem: round(d(item.tax), 2),
    };
  });
  const total = round(d(input.total), 2);
  const totalDiscount = round(body.reduce((sum, line) => sum.add(line.montoDescu), d(0)), 2);

  return {
    identificacion: {
      version: 1, ambiente: '00', tipoDte: '01', numeroControl: controlNumber(input.branchId, input.sequence), codigoGeneracion: input.generationCode,
      tipoModelo: 1, tipoOperacion: 1, tipoContingencia: null, motivoContin: null,
      fecEmi: `${when.year}-${when.month}-${when.day}`, horEmi: `${when.hour}:${when.minute}:${when.second}`, tipoMoneda: 'USD',
    },
    documentoRelacionado: null,
    emisor: {
      nit: digits(company.nit), nrc: digits(company.nrc), nombre: company.name, codActividad: company.activityCode, descActividad: company.activity,
      nombreComercial: company.commercialName, tipoEstablecimiento: '01', direccion: address(branch) ?? address(company),
      telefono: branch.phone ?? company.phone, correo: branch.email ?? company.email,
      codEstableMH: establishment, codEstable: establishment, codPuntoVentaMH: 'P001', codPuntoVenta: 'P001',
    },
    receptor: {
      ...receiverDocument(customer?.document), nrc: null, nombre: customer?.name ?? input.customerName, codActividad: null, descActividad: null,
      direccion: customer ? address(customer) : null, telefono: customer?.phone ?? null, correo: customer?.email ?? null,
    },
    otrosDocumentos: null,
    ventaTercero: null,
    cuerpoDocumento: body,
    resumen: {
      totalNoSuj: 0, totalExenta: 0, totalGravada: total, subTotalVentas: total, descuNoSuj: 0, descuExenta: 0, descuGravada: 0, porcentajeDescuento: 0,
      totalDescu: totalDiscount, tributos: null, subTotal: total, ivaRete1: 0, reteRenta: 0, montoTotalOperacion: total, totalNoGravado: 0, totalPagar: total,
      totalLetras: amountInWords(input.total), totalIva: round(d(input.tax), 2), saldoFavor: 0, condicionOperacion: 1,
      pagos: [{ codigo: paymentCodes[input.payment.method] ?? '99', montoPago: round(d(input.payment.amount), 2), referencia: input.payment.reference, plazo: null, periodo: null }],
      numPagoElectronico: null,
    },
    extension: { nombEntrega: null, docuEntrega: null, nombRecibe: null, docuRecibe: null, observaciones: null, placaVehiculo: null },
    apendice: null,
    // Solo Hacienda y el firmador los producen. Sin transmisión quedan vacíos.
    firmaElectronica: null,
    selloRecibido: null,
  };
}

export type Invoice = ReturnType<typeof buildInvoice>;
