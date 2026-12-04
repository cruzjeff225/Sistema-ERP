/**
 * Códigos de los catálogos del Ministerio de Hacienda que usa la factura (CAT-012, 013, 014 y 017).
 * Transcritos de fuentes de terceros: conviene cotejarlos con el catálogo oficial antes de transmitir documentos reales.
 */
const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const departments: Record<string, [string, Record<string, string>]> = {
  'ahuachapan': ['01', { norte: '13', centro: '14', sur: '15' }],
  'santa ana': ['02', { norte: '14', centro: '15', este: '16', oeste: '17' }],
  'sonsonate': ['03', { norte: '17', centro: '18', este: '19', oeste: '20' }],
  'chalatenango': ['04', { norte: '34', centro: '35', sur: '36' }],
  'la libertad': ['05', { norte: '23', centro: '24', oeste: '25', este: '26', costa: '27', sur: '28' }],
  'san salvador': ['06', { norte: '20', oeste: '21', este: '22', centro: '23', sur: '24' }],
  'cuscatlan': ['07', { norte: '17', sur: '18' }],
  'la paz': ['08', { oeste: '23', centro: '24', este: '25' }],
  'cabanas': ['09', { oeste: '10', este: '11' }],
  'san vicente': ['10', { norte: '14', sur: '15' }],
  'usulutan': ['11', { norte: '24', este: '25', oeste: '26' }],
  'san miguel': ['12', { norte: '21', centro: '22', oeste: '23' }],
  'morazan': ['13', { norte: '27', sur: '28' }],
  'la union': ['14', { norte: '19', sur: '20' }],
};

/** El municipio se llama «<departamento> <zona>», por ejemplo «San Salvador Centro». */
export function addressCodes(department?: string | null, municipality?: string | null) {
  const entry = department ? departments[normalize(department)] : undefined;
  if (!entry || !municipality) return null;
  const zone = normalize(municipality).slice(normalize(department!).length).trim();
  const code = entry[1][zone];
  return code ? { departamento: entry[0], municipio: code } : null;
}

/** CAT-014: 59 = Unidad, 1 = metro, 99 = otra. Caja, rollo, cubeta, etc. van como «otra». */
export const unitCode = (unit: string) => ({ unidad: 59, metro: 1 })[normalize(unit) as 'unidad' | 'metro'] ?? 99;

/** CAT-017. La tarjeta simulada no distingue débito de crédito: se informa como crédito. */
export const paymentCodes: Record<string, string> = { CASH: '01', CARD: '03', TRANSFER: '05' };
