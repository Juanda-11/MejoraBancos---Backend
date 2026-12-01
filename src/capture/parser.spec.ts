import { detectBank, parseAmount, parseNotification } from './parser.js';

// Mensajes inventados: falta validarlos contra notificaciones reales de cada banco.
describe('parser', () => {
  it.each([
    ['$50.000', 5_000_000],
    ['$ 1.234.567,89', 123_456_789],
    ['$1,234.50', 123_450],
    ['Pagaste $8.900.', 890_000],
  ])('lee el valor %s', (text, cents) => expect(parseAmount(text)).toBe(cents));

  it.each([
    ['Recibiste $50.000 de una persona', 'income'],
    ['Ana te envió $20.000', 'income'],
    ['Compraste $35.900 en Rappi', 'expense'],
    ['Compra aprobada por $12.000 en D1', 'expense'],
    ['Recibimos tu pago de $200.000', 'expense'],
  ])('clasifica "%s"', (text, type) => {
    const result = parseNotification('', text);
    expect(result.ok && result.movement.type).toBe(type);
  });

  it.each([
    'Tu código de seguridad es 123456 para una compra por $10.000',
    'Compra rechazada por $10.000',
    'Te prestamos hasta $5.000.000',
    'Compraste en la tienda',
  ])('ignora "%s"', (text) => expect(parseNotification('', text).ok).toBe(false));

  it('identifica el banco solo por la app', () => {
    expect(detectBank('com.nequi.MobileApp')).toBe('nequi');
    expect(detectBank('Nu')).toBe('nu');
    expect(detectBank('com.whatsapp')).toBeNull();
  });
});
