// To'lovlar kalendari: Uzum sotuv pulini qaysi kuni o'tkazadi. Qoida — seller.uzum.uz qo'llanmasi, 3.1.1-bo'lim: pul xaridor
// tovarni olganidan 10 kun keyin ochiladi va tanlangan jadval kunida to'lanadi. Haqiqiy hisobda haftalik haqlar bilan tekshirilgan.
import { addDays } from './dates.ts';

export const PAYOUT_SCHEDULES = ['day', 'week', 'half', 'month'] as const;
export type PayoutSchedule = (typeof PAYOUT_SCHEDULES)[number];
export const isPayoutSchedule = (v: unknown): v is PayoutSchedule => PAYOUT_SCHEDULES.includes(v as PayoutSchedule);

/** Yechish xizmati haqi, summadan foiz. */
export const PAYOUT_FEE: Record<PayoutSchedule, number> = { day: 1.5, week: 1, half: 0, month: 0 };

/** Kun va u qaysi oyda: 0 — oraliq tugaydigan oy, −1 — oldingisi, 1 — keyingisi. */
type Mark = [day: number, month: -1 | 0 | 1];
/** [boshi, oxiri, to'lov kuni] */
const PERIODS: Record<Exclude<PayoutSchedule, 'day'>, [from: Mark, to: Mark, pay: Mark][]> = {
  week: [[[27, -1], [3, 0], [14, 0]], [[4, 0], [10, 0], [21, 0]], [[11, 0], [17, 0], [28, 0]], [[18, 0], [26, 0], [7, 1]]],
  half: [[[27, -1], [10, 0], [21, 0]], [[11, 0], [26, 0], [7, 1]]],
  month: [[[27, -1], [26, 0], [7, 1]]],
};

/** Har yili bir xil sanadagi bayramlar. Hayitlar va ko'chirilgan dam olish kunlari oldindan ma'lum emas. */
const HOLIDAYS = new Set(['01-01', '03-08', '03-21', '05-09', '09-01', '10-01', '12-08']);

/** Dam olish yoki bayram kuniga tushsa, pul keyingi ish kuni keladi. */
export function workday(iso: string): string {
  let d = iso;
  while ([0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) || HOLIDAYS.has(d.slice(5))) d = addDays(d, 1);
  return d;
}

export interface PayoutWindow {
  /** Xaridor tovarni shu kunlarda olgan sotuvlar (ikkalasi ham kiradi). */
  from: string;
  to: string;
  /** Jadvaldagi sana. */
  due: string;
  /** Pul keladigan ish kuni. */
  date: string;
}

const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

/** `from`–`to` kunlari olingan tovarlarga tegishli to'lovlar, sana tartibida. */
export function payoutWindows(schedule: PayoutSchedule, from: string, to: string): PayoutWindow[] {
  const list: PayoutWindow[] = [];
  if (schedule === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const w = { from: d, to: d, due: addDays(d, 11), date: workday(addDays(d, 11)) };
      // Dam olish kunlariniki dushanbagi bilan birga keladi — bitta to'lov.
      const last = list.at(-1);
      if (last?.date === w.date) list[list.length - 1] = { ...w, from: last.from };
      else list.push(w);
    }
    return list;
  }
  const [y, m] = from.split('-').map(Number) as [number, number];
  for (let month = m - 1; iso(y, month - 1, 27) <= to; month++) {
    const on = ([day, shift]: Mark) => iso(y, month + shift, day);
    for (const [a, b, pay] of PERIODS[schedule]) {
      const w = { from: on(a), to: on(b), due: on(pay) };
      if (w.to >= from && w.from <= to) list.push({ ...w, date: workday(w.due) });
    }
  }
  return list.sort((x, z) => (x.due < z.due ? -1 : 1));
}

/** Bazadan: xaridor shu kuni olgan tovarlar. */
export interface PayoutDay {
  day: string;
  sum: number;
  units: number;
}

export interface PayoutCharge {
  date: string;
  kind: 'storage' | 'ads' | 'withdrawal' | 'other';
  amount: number;
}

export interface Payout extends PayoutWindow {
  /** Sotuvlardan sotuvchiga tegadigani: Uzum komissiyasi va yetkazish ayirilgan. */
  sales: number;
  units: number;
  /** Oldingi to'lovdan beri yozilgan xizmat haqlari; null — hali ma'lum emas (keyingi to'lovlar). */
  charges: { storage: number; ads: number; other: number } | null;
  fee: number;
  /** Hisobga tushadigani. */
  net: number;
  /** Yechish haqidan aniqlangan haqiqiy summa: `sales` va `charges` farqi bo'lishi mumkin. */
  exact: boolean;
  /** Oraliq tugamagan: yangi sotuvlar qo'shiladi. */
  open: boolean;
}

export interface PayoutPlan {
  schedule: PayoutSchedule;
  /** Jadval qayerdan ma'lum: sotuvchi tanlagan, yechish haqlaridan aniqlangan yoki Uzumning odatiysi. */
  source: 'chosen' | 'fees' | 'default';
  payouts: Payout[];
  /** Xaridor hali olmagan buyurtmalar. */
  waiting: { sum: number; units: number };
  /** Sana ma'lumoti to'liq yig'ilgan. */
  ready: boolean;
}

/** Yechish haqi oxirgi shuncha kunda ushlangan bo'lsa — jadval haftalik. */
const RECENT_FEE_DAYS = 16;
/** Sana yig'ila boshlagan paytdagi birinchi kunlar chala bo'ladi. */
const SETTLE_DAYS = 14;

export function detectSchedule(charges: PayoutCharge[], today: string): PayoutSchedule | null {
  return charges.some((c) => c.kind === 'withdrawal' && c.amount > 0 && c.date >= addDays(today, -RECENT_FEE_DAYS)) ? 'week' : null;
}

export function payoutPlan(input: {
  today: string;
  chosen: PayoutSchedule | null;
  days: PayoutDay[];
  charges: PayoutCharge[];
  waiting: { sum: number; units: number };
  ready: boolean;
}): PayoutPlan {
  const { today, days, charges, waiting, ready } = input;
  const found = detectSchedule(charges, today);
  const schedule = input.chosen ?? found ?? 'half';
  const first = [...days.map((d) => d.day), ...charges.filter((c) => c.kind === 'withdrawal').map((c) => addDays(c.date, -20)), today].sort()[0]!;
  const known = days.length ? addDays(days.map((d) => d.day).sort()[0]!, SETTLE_DAYS) : today;
  const windows = payoutWindows(schedule, addDays(first, -31), today);
  const list: Payout[] = [];
  let next = false;
  windows.forEach((w, i) => {
    const inside = days.filter((d) => d.day >= w.from && d.day <= w.to);
    const sales = inside.reduce((n, d) => n + d.sum, 0);
    const units = inside.reduce((n, d) => n + d.units, 0);
    const upcoming = w.date >= today;
    // Haq jadvaldagi kuni ushlanadi: haftalik to'lovning o'zi undan aniq kelib chiqadi.
    const paid = schedule === 'week' ? charges.filter((c) => c.kind === 'withdrawal' && c.amount > 0 && c.date >= w.due && c.date <= addDays(w.due, 3)).reduce((n, c) => n + c.amount, 0) : 0;
    if (!upcoming && !paid && (w.from < known || sales === 0)) return;
    const near = !upcoming || !next;
    if (upcoming) next = true;
    const since = i > 0 ? windows[i - 1]!.due : addDays(w.due, -7);
    const sums = { storage: 0, ads: 0, other: 0 };
    if (near) for (const c of charges) if (c.kind !== 'withdrawal' && c.date >= since && c.date < w.due) sums[c.kind] += c.amount;
    const base = paid ? paid * 100 : Math.max(0, sales - sums.storage - sums.ads - sums.other);
    const fee = paid || Math.round((base * PAYOUT_FEE[schedule]) / 100);
    list.push({ ...w, sales, units, charges: near ? sums : null, fee, net: base - fee, exact: paid > 0, open: w.to >= today });
  });
  return { schedule, source: input.chosen ? 'chosen' : found ? 'fees' : 'default', payouts: list, waiting, ready };
}
