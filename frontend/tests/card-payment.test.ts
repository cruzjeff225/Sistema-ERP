import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardBrand, cardProblem, demoCards, formatCardNumber, formatExpiry } from '../src/utils/card-payment';

const today = new Date(2026, 11, 4);

test('reconoce la marca y agrupa el número como en la tarjeta', () => {
  assert.equal(cardBrand('4242 4242'), 'Visa');
  assert.equal(cardBrand('5282'), 'Mastercard');
  assert.equal(cardBrand('3782'), 'American Express');
  assert.equal(cardBrand('9999'), '');
  assert.equal(formatCardNumber('5282345678901289999'), '5282 3456 7890 1289');
  assert.equal(formatCardNumber('378282246310005'), '3782 822463 10005');
  assert.equal(formatExpiry('0928'), '09/28');
});

test('las tarjetas de práctica están completas y vigentes', () => {
  for (const card of demoCards) {
    const cvv = card.brand === 'American Express' ? '1234' : '123';
    assert.equal(cardProblem({ number: formatCardNumber(card.number), expiry: card.expiry, cvv, holder: 'Consumidor final' }, today), '', card.id);
    assert.equal(cardBrand(card.number), card.brand);
  }
});

test('no deja pagar con datos incompletos o vencidos', () => {
  const card = { number: '4242 4242 4242 4242', expiry: '11/29', cvv: '123', holder: 'Ana' };
  assert.match(cardProblem({ ...card, number: '4242' }, today), /incompleto/);
  assert.match(cardProblem({ ...card, expiry: '13/29' }, today), /MM\/AA/);
  assert.match(cardProblem({ ...card, expiry: '11/26' }, today), /vencida/);
  assert.equal(cardProblem({ ...card, expiry: '12/26' }, today), '');
  assert.match(cardProblem({ ...card, cvv: '12' }, today), /CVV/);
  assert.match(cardProblem({ ...card, holder: ' ' }, today), /nombre/);
});
