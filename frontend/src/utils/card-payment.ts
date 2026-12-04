// Pago con tarjeta SIMULADO: tarjetas ficticias de práctica. El número completo, el vencimiento y el CVV
// no salen del navegador; al servidor solo se envían la marca y los últimos 4 dígitos.
export type DemoCard = { id: string; brand: string; number: string; expiry: string; balance: number; theme: string; note?: string };

export const demoCards: DemoCard[] = [
  { id: 'mastercard', brand: 'Mastercard', number: '5282345678901289', expiry: '09/28', balance: 5750.2, theme: 'linear-gradient(135deg,#7c4dff,#5b2fd6)' },
  { id: 'visa', brand: 'Visa', number: '4242424242424242', expiry: '11/29', balance: 3200, theme: 'linear-gradient(135deg,#ffab6b,#f97f45)' },
  { id: 'amex', brand: 'American Express', number: '378282246310005', expiry: '05/28', balance: 8900.75, theme: 'linear-gradient(135deg,#14a3a8,#0b6e8f)' },
  { id: 'declined', brand: 'Visa', number: '4000000000000000', expiry: '12/28', balance: 0, theme: 'linear-gradient(135deg,#64748b,#334155)', note: 'Prueba de rechazo' },
];

export const digits = (value: string) => value.replace(/\D/g, '');

export function cardBrand(number: string) {
  const value = digits(number);
  if (/^4/.test(value)) return 'Visa';
  if (/^3[47]/.test(value)) return 'American Express';
  if (/^(5[1-5]|2[2-7])/.test(value)) return 'Mastercard';
  return '';
}

/** Agrupa como en el plástico: 4-4-4-4, o 4-6-5 en American Express. */
export function formatCardNumber(number: string) {
  const amex = cardBrand(number) === 'American Express';
  const value = digits(number).slice(0, amex ? 15 : 16);
  return (amex ? [value.slice(0, 4), value.slice(4, 10), value.slice(10)] : value.match(/.{1,4}/g) ?? []).filter(Boolean).join(' ');
}

export function formatExpiry(value: string) {
  const clean = digits(value).slice(0, 4);
  return clean.length > 2 ? `${clean.slice(0, 2)}/${clean.slice(2)}` : clean;
}

/** Devuelve qué falta o está mal, o una cadena vacía si se puede pagar. */
export function cardProblem(card: { number: string; expiry: string; cvv: string; holder: string }, today = new Date()) {
  const brand = cardBrand(card.number);
  if (!brand) return 'Escriba un número Visa, Mastercard o American Express.';
  if (digits(card.number).length !== (brand === 'American Express' ? 15 : 16)) return 'El número de tarjeta está incompleto.';
  const match = /^(\d{2})\/(\d{2})$/.exec(card.expiry);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) return 'Escriba el vencimiento como MM/AA.';
  // Una tarjeta vale hasta el último día de su mes de vencimiento.
  if (new Date(2000 + Number(match[2]), Number(match[1]), 1) <= today) return 'La tarjeta está vencida.';
  if (!new RegExp(`^\\d{${brand === 'American Express' ? 4 : 3}}$`).test(card.cvv)) return `El CVV debe tener ${brand === 'American Express' ? 4 : 3} dígitos.`;
  if (!card.holder.trim()) return 'Escriba el nombre que aparece en la tarjeta.';
  return '';
}
