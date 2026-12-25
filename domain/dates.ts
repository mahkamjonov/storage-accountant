// Sana yordamchilari. Harakat sanasi YYYY-MM-DD ko'rinishida (mahalliy vaqt bo'yicha).
import { tr } from './i18n.ts';
import { lang } from './i18n.ts';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Mahalliy vaqt bo'yicha bugungi sana. */
export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MONTHS = [tr`yanvar`, tr`fevral`, tr`mart`, tr`aprel`, tr`may`, tr`iyun`, tr`iyul`, tr`avgust`, tr`sentabr`, tr`oktabr`, tr`noyabr`, tr`dekabr`];
/** Ruschada sana yonida oy nomi boshqa shaklda: "12 марта". */
const RU_MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** "12-mart", ruschada "12 марта". `month` — 0 dan; `day` oraliq ham bo'ladi: "1–23". */
export const dayMonth = (day: number | string, month: number) => (lang() === 'ru' ? `${day} ${RU_MONTHS[month]}` : `${day}-${MONTHS[month]}`);
/** Yil oxirida: "12-mart, 2025", ruschada "12 марта 2025". */
export const withYear = (label: string, year: number | string) => (lang() === 'ru' ? `${label} ${year}` : `${label}, ${year}`);

/** Sanaga kun qo'shish (manfiy — ayirish). */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "12-mart", boshqa yil bo'lsa "12-mart, 2025". Bugun/kecha so'z bilan. */
export function formatDateLabel(iso: string, today: string = todayIso()): string {
  if (iso === today) return tr`Bugun`;
  const t = new Date(`${today}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  if (iso === t.toISOString().slice(0, 10)) return tr`Kecha`;
  const [y, m, d] = iso.split('-');
  const label = dayMonth(Number(d), Number(m) - 1);
  return y === today.slice(0, 4) ? label : withYear(label, y!);
}
