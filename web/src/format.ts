import { tr } from '../../domain/i18n.ts';
import { LOCATION_LABEL, movementEffect, TASHKENT_MS, todayIso, variantLabel, type Movement, type Product, type Variant } from '../../domain/index.ts';

const nf = new Intl.NumberFormat('ru-RU');

/** 12 345 ko'rinishida (bo'sh joy bilan ajratilgan). */
// Minglar orasida bo'linmas tor bo'shliq: son hech qachon ikki qatorga ajralmaydi.
export function num(n: number): string {
  return nf.format(n).replace('-', '−').replace(/[\u00a0\u202f ]/g, '\u202f');
}

/** Pul: "45 000" (so'msiz — ustun sarlavhasida yoziladi). */
export function money(n: number): string {
  // `|| 0`: −0,4 yaxlitlanganda "−0" chiqmasin.
  return num(Math.round(n) || 0);
}

/** Qisqa pul: "850 ming", "12,4 mln", "1,2 mlrd". */
export function compactMoney(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  const one = (x: number) => (x >= 100 ? num(Math.round(x)) : String(Math.round(x * 10) / 10).replace('.', ','));
  // Chegara yaxlitlangan songa qarab: 999 700 — "1 mln", "1000 ming" emas.
  if (abs >= 999.5e6) return tr`${sign}${one(abs / 1e9)} mlrd`;
  if (abs >= 999_500) return tr`${sign}${one(abs / 1e6)} mln`;
  if (abs >= 1e4) return tr`${sign}${Math.round(abs / 1e3)} ming`;
  return money(n);
}

/** "45 000" yoki oraliq "40–55 ming". */
export function moneyRange(min: number, max: number): string {
  if (min === max) return money(min);
  const top = Math.max(Math.abs(min), Math.abs(max));
  const [div, unit] = top >= 999_500 ? [1e6, tr` mln`] : top >= 1e4 ? [1e3, tr` ming`] : [1, ''];
  const f = (x: number) => {
    const v = x / div;
    const r = div === 1e6 && Math.abs(v) < 100 ? Math.round(v * 10) / 10 : Math.round(v);
    return (r < 0 ? '−' : '') + num(Math.abs(r)).replace('.', ',');
  };
  // Manfiy son bo'lsa, chiziqcha minus bilan qo'shilib ketmasin: "−8 649 … −8 399".
  return `${f(min)}${min < 0 ? ' … ' : '–'}${f(max)}${unit}`;
}

export function signed(n: number): string {
  if (n > 0) return `+${num(n)}`;
  if (n < 0) return `−${num(-n)}`;
  return '0';
}

/** Variant nomi: "Qora · L". Xususiyatsiz variant — "Asosiy". */
export function variantName(v: Pick<Variant, 'attributes'>): string {
  return variantLabel(v.attributes) || tr`Asosiy`;
}

/** "Hoodie · Qora · L" (xususiyatsiz variantda faqat kartochka nomi). */
export function fullName(p: Pick<Product, 'name'>, v: Pick<Variant, 'attributes'> | null | undefined): string {
  const label = v ? variantLabel(v.attributes) : '';
  return label ? `${p.name} · ${label}` : p.name;
}

/** "Omborim −30 · Uzum +30" */
export function effectParts(m: Movement): { label: string; delta: number; location: 'own' | 'uzum' }[] {
  const e = movementEffect(m);
  const parts: { label: string; delta: number; location: 'own' | 'uzum' }[] = [];
  if (e.own !== 0) parts.push({ label: LOCATION_LABEL.own, delta: e.own, location: 'own' });
  if (e.uzum !== 0) parts.push({ label: 'Uzum', delta: e.uzum, location: 'uzum' });
  return parts;
}

export function timeOf(iso: string): string {
  return new Date(Date.parse(iso) + TASHKENT_MS).toISOString().slice(11, 16);
}

/** "5 daqiqa oldin", "2 soat oldin", "kecha 14:30" kabi. */
export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return tr`hozirgina`;
  if (min < 60) return tr`${min} daqiqa oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return tr`${h} soat oldin`;
  return `${todayIso(new Date(iso)).split('-').reverse().join('.')} ${timeOf(iso)}`;
}
