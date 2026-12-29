// Muddat: tayyor oraliqlar, oylar, yillar va o'zi tanlagan sanalar. Sof funksiyalar.
import { tr } from '../../../../domain/i18n.ts';
import { addDays, dayMonth, monthLength, MONTHS, shiftMonth, type Period, withYear } from '../../../../domain/index.ts';

export type Mode = 'd7' | 'd30' | 'month' | 'm3' | 'year' | 'all' | 'custom';

export const MODES: { id: Mode; label: string }[] = [
  { id: 'd7', label: tr`7 kun` },
  { id: 'd30', label: tr`30 kun` },
  { id: 'month', label: tr`Oy` },
  { id: 'm3', label: tr`3 oy` },
  { id: 'year', label: tr`Yil` },
  { id: 'all', label: tr`Boshidan beri` },
  { id: 'custom', label: tr`Sana tanlash` },
];

export interface Choice {
  mode: Mode;
  /** Necha davr orqaga (‹ bosilgan). */
  back: number;
  from: string;
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Manzil satridan: sahifa yangilansa yoki orqaga qaytilsa ham tanlangan muddat saqlanadi. */
export function readChoice(q: URLSearchParams, today: string): Choice {
  const mode = MODES.find((m) => m.id === q.get('muddat'))?.id ?? 'month';
  const back = Number(q.get('orqaga'));
  const day = (key: string, other: string) => {
    const v = q.get(key) ?? '';
    return DAY.test(v) && !Number.isNaN(Date.parse(v)) && v <= today ? v : other;
  };
  const to = day('gacha', today);
  const from = day('dan', `${to.slice(0, 7)}-01`);
  return { mode, back: Number.isInteger(back) && back > 0 && back < 1000 ? back : 0, from: from > to ? to : from, to };
}

export function writeChoice(c: Choice): Record<string, string> {
  if (c.mode === 'custom') return { muddat: c.mode, dan: c.from, gacha: c.to };
  return { ...(c.mode === 'month' ? {} : { muddat: c.mode }), ...(c.back ? { orqaga: String(c.back) } : {}) };
}

export function periodOf({ mode, back, from, to }: Choice, today: string): Period {
  const month = today.slice(0, 7);
  const until = (d: string) => (d > today ? today : d);
  const endOf = (m: string) => until(`${m}-${monthLength(m)}`);
  switch (mode) {
    case 'd7':
    case 'd30': {
      const n = mode === 'd7' ? 7 : 30;
      const end = addDays(today, -n * back);
      return { from: addDays(end, 1 - n), to: end, by: 'days' };
    }
    case 'month': {
      const m = shiftMonth(month, -back);
      return { from: `${m}-01`, to: endOf(m) };
    }
    case 'm3': {
      const m = shiftMonth(month, -3 * back);
      return { from: `${shiftMonth(m, -2)}-01`, to: endOf(m) };
    }
    case 'year': {
      const y = Number(month.slice(0, 4)) - back;
      return { from: `${y}-01-01`, to: until(`${y}-12-31`), by: 'year' };
    }
    case 'all':
      return { from: null, to: today };
    case 'custom':
      return { from, to };
  }
}

/** "1–23-dekabr", "1-oktabr – 23-dekabr", "noyabr" (to'liq oy); boshqa yil bo'lsa — yili bilan. */
export function rangeLabel(from: string, to: string, today: string): string {
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = to.split('-').map(Number) as [number, number, number];
  const now = Number(today.slice(0, 4));
  const name = MONTHS[m - 1]!;
  const tail = (label: string) => (y2 === now ? label : withYear(label, y2));
  if (from === to) return tail(dayMonth(d, m - 1));
  if (y === y2 && d === 1 && m === 1 && m2 === 12 && d2 === 31) return tr`${y}-yil`;
  if (y === y2 && m === m2) return d === 1 && d2 === monthLength(from.slice(0, 7)) ? `${name}${y === now ? '' : ` ${y}`}` : tail(dayMonth(`${d}–${d2}`, m - 1));
  const first = dayMonth(d, m - 1);
  const last = dayMonth(d2, m2 - 1);
  return y === y2 ? `${first} – ${tail(last)}` : `${withYear(first, y)} – ${withYear(last, y2)}`;
}

/** Tugmadagi qisqa yozuv: "Dekabr", "Dekabr 2025", "3 oy", "1–23-dekabr". */
export function choiceLabel(c: Choice, p: Period, today: string): string {
  if (c.mode === 'month') return `${MONTHS[Number(p.to.slice(5, 7)) - 1]!.replace(/^./, (x) => x.toUpperCase())}${p.to.slice(0, 4) === today.slice(0, 4) ? '' : ` ${p.to.slice(0, 4)}`}`;
  if (c.mode === 'year') return tr`${p.to.slice(0, 4)}-yil`;
  if (c.mode !== 'custom' && !c.back) return MODES.find((m) => m.id === c.mode)!.label;
  return rangeLabel(p.from ?? p.to, p.to, today);
}
