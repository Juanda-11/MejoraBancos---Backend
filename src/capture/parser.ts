export const BANKS = ['nequi', 'daviplata', 'davivienda', 'nu', 'bancolombia'] as const;
export type Bank = (typeof BANKS)[number];

// Identificadores en Android (paquete) y nombres visibles (Atajos de iPhone).
// Los paquetes deben confirmarse en un celular real.
const APPS: Record<string, Bank> = {
  'com.nequi.mobileapp': 'nequi',
  'com.davivienda.daviplataapp': 'daviplata',
  'com.davivienda.daviviendaapp': 'davivienda',
  'com.nu.production': 'nu',
  'com.todo1.mobile': 'bancolombia',
  'co.com.bancolombia.personas.superapp': 'bancolombia',
  nequi: 'nequi',
  daviplata: 'daviplata',
  davivienda: 'davivienda',
  'davivienda móvil': 'davivienda',
  nu: 'nu',
  'nu colombia': 'nu',
  bancolombia: 'bancolombia',
  'mi bancolombia': 'bancolombia',
};

/** El banco sale de la app que envió la notificación, no del texto. */
export function detectBank(app: string): Bank | null {
  return APPS[app.trim().toLowerCase()] ?? null;
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "$1.234.567,89", "$1,234,567.89" o "$ 50.000" -> centavos. */
export function parseAmount(text: string): number | null {
  const match = text.match(/\$\s?(\d[\d.,]*)/);
  if (!match) return null;
  const raw = match[1].replace(/[.,]+$/, '');
  const decimals = raw.match(/[.,](\d{1,2})$/);
  const whole = (decimals ? raw.slice(0, decimals.index) : raw).replace(/[.,]/g, '');
  const cents = Number(whole) * 100 + Number((decimals?.[1] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

const SENSITIVE = /\b(codigo|clave|contrasena|otp|token|pin)\b/;
const NOT_A_MOVEMENT = /rechazad|no fue (aprobad|exitos)|fallid|declinad|no pudimos|pendiente|programad/;
// El orden importa: "recibimos tu pago" es una salida de dinero.
const EXPENSE_FIRST = /recibimos tu pago/;
const INCOME =
  /recibiste|te (enviaron|envio|transfirieron|transfirio|consignaron|pagaron|pago|llego|llegaron|devolvimos)|consignacion|abono a tu|reembolso/;
const EXPENSE =
  /compraste|pagaste|enviaste|retiraste|transferiste|sacaste|(compra|pago|retiro|transferencia|envio) (aprobad|exitos|realizad|por)|se debito|debitamos/;

const CATEGORIES: [RegExp, string][] = [
  [/rappi|restaurante|mcdonald|domino|crepes|cafe|ifood/, 'Comida'],
  [/exito|jumbo|\bd1\b|\bara\b|olimpica|carulla|supermercado/, 'Mercado'],
  [/uber|didi|cabify|transmilenio|terpel|primax|gasolina|peaje/, 'Transporte'],
  [/netflix|spotify|disney|youtube|cine|steam/, 'Entretenimiento'],
  [/claro|movistar|tigo|\bwom\b|enel|\bepm\b|acueducto|\bgas\b|arriendo/, 'Servicios'],
  [/farmacia|drogueria|\beps\b|clinica/, 'Salud'],
  [/retiraste|retiro|sacaste/, 'Retiros'],
];

export interface Movement {
  type: 'income' | 'expense';
  amountCents: number;
  category: string;
  description: string;
}

export type ParseResult =
  | { ok: true; movement: Movement }
  | { ok: false; reason: 'sensitive' | 'not_movement' };

export function parseNotification(title: string, text: string): ParseResult {
  const full = `${title}. ${text}`;
  const value = normalize(full);
  // Los códigos de seguridad se descartan antes de cualquier otro procesamiento.
  if (SENSITIVE.test(value)) return { ok: false, reason: 'sensitive' };
  const amountCents = parseAmount(full);
  const type = EXPENSE_FIRST.test(value)
    ? 'expense'
    : INCOME.test(value)
      ? 'income'
      : EXPENSE.test(value)
        ? 'expense'
        : null;
  if (!amountCents || !type || NOT_A_MOVEMENT.test(value)) return { ok: false, reason: 'not_movement' };
  const category =
    type === 'income' ? 'Ingresos' : (CATEGORIES.find(([re]) => re.test(value))?.[1] ?? 'Otros');
  const description = text.replace(/\d{6,}/g, '••••').slice(0, 160);
  return { ok: true, movement: { type, amountCents, category, description } };
}
