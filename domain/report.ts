// Tanlangan davr uchun sotuv hisoboti — sof funksiyalar. Hech narsa saqlanmaydi: har safar sotuvlardan hisoblanadi.
//
// Ikki xil son bor va ular aralashtirilmaydi:
//  - sotilgan (`units`) — buyurtmalardagi sof son: bekor qilingan va qaytganlarsiz;
//  - qaytarishlar foizi — xaridor qo'liga tekkan (`issued`) donalardan nechtasi qaytgan. Olishdan oldin bekor
//    qilingan buyurtma qaytarish emas, shuning uchun u foizga kirmaydi.

import { addDays } from './dates.ts';
import type { ExpenseTotals } from './profit.ts';
import type { Attribute } from './types.ts';

/** Bitta sotuv bo'yicha Uzum bergan qo'shimcha ma'lumot. */
export interface SaleStats {
  /** Sof sotilgan son: bekor qilingan va qaytganlarsiz. */
  net: number;
  /** Xaridorga berilgan son (keyin qaytganlari bilan). */
  issued: number;
  /** Xaridor olgandan keyin qaytargan son. */
  returned: number;
  /** Sotuv summasi, so'm: narx × sof son. Uzum narx bermagan bo'lsa — null. */
  revenue: number | null;
  /** Sotuvchiga tegadigan summa, so'm: komissiya va yetkazishdan keyin (tannarx ayirilmagan). */
  payout: number | null;
  /** Uzum komissiyasi va yetkazish haqi, so'm (butun qator uchun). Doim: revenue − commission − logistics = payout. null — yig'ilmagan. */
  commission: number | null;
  logistics: number | null;
  /** Qaytish sabablari Uzum yozganicha: matn → dona ('' — sabab aytilmagan). null yoki yo'q — yig'ilmagan yoki qaytmagan. */
  causes?: Record<string, number> | null;
  /** Xaridor olgan kun (oxirgi donasi). Yo'q — hali olmagan yoki yig'ilmagan. To'lovlar kalendari uchun. */
  issuedOn?: string | null;
}

/** Qaytish sababi. `none` — xaridor sababini aytmagan, `other` — bizga notanish sabab. */
export const RETURN_CAUSES = ['size', 'quality', 'photo', 'wrong', 'defect', 'missing', 'other', 'none'] as const;
export type ReturnCause = (typeof RETURN_CAUSES)[number];

/** Uzum sababni goh ruscha matn, goh kod bilan beradi. */
export function returnCauseOf(raw: string): ReturnCause {
  const s = raw.trim();
  if (s === '' || /не указал|NO_REASON|NOT_SPECIFIED/i.test(s)) return 'none';
  if (/размер|SIZE/i.test(s)) return 'size';
  if (/не оказалось|NOT_IN_ORDER|MISSING/i.test(s)) return 'missing';
  if (/не тот товар|WRONG/i.test(s)) return 'wrong';
  if (/фото|PHOTO/i.test(s)) return 'photo';
  if (/брак|DEFECT/i.test(s)) return 'defect';
  if (/качеств|QUALITY/i.test(s)) return 'quality';
  return 'other';
}

export interface SaleLine {
  /** YYYY-MM-DD */
  date: string;
  /** SKU kaliti (ilovadagi variant id'si; bog'lanmagan bo'lsa — Uzumdagi kodi). */
  sku: string;
  units: number;
  /** null — qo'lda kiritilgan sotuv yoki Uzum ma'lumoti hali yig'ilmagan. */
  sale: SaleStats | null;
  /** Sotilgan kundagi tannarx (1 dona); noma'lum bo'lsa — null. */
  cost?: number | null;
  /** Qo'lda kiritilgan: Uzumda bunday sotuv yo'q, qaytarish ham kutilmaydi. */
  manual: boolean;
}

export interface SalesTotals {
  units: number;
  revenue: number;
  payout: number;
  commission: number;
  logistics: number;
  /** Komissiya va yetkazishi alohida ma'lum bo'lmagan qatorlar (faqat ikkalasining yig'indisi ma'lum). */
  unsplit: number;
  /** Summasi ma'lum bo'lgan dona (revenue shularniki). */
  pricedUnits: number;
  /** O'sha donalarning tannarxi, har biri sotilgan kunidagi narxda. */
  costSum: number;
  issued: number;
  returned: number;
  /** Qaytarish ma'lumoti yig'ilmagan Uzum sotuvlari (qatorlar soni). 0 — foiz to'liq. */
  missing: number;
  /** Qaytarish ma'lumoti bor qatorlar. */
  known: number;
  /** Qaytganlar sababi bo'yicha, dona. Yig'indisi `returned` dan kam bo'lsa — qolganining sababi hali yig'ilmagan. */
  causes: Partial<Record<ReturnCause, number>>;
}

/** Solishtirish uchun oldingi davr. */
export interface PreviousPeriod extends SalesTotals {
  from: string;
  to: string;
  /** Tannarxi va summasi ma'lum sotuvlar — foydani solishtirish uchun. */
  costed: { units: number; revenue: number; payout: number; costSum: number };
  expenses: ExpenseTotals | null;
}

export interface PeriodReport extends SalesTotals {
  /** YYYY-MM-DD, ikkala chekka kiradi. */
  from: string;
  to: string;
  /** Davr bugun bilan tugaydi: sonlar hali o'zgaradi. */
  current: boolean;
  /** Har bir kundagi sotuv, `from` dan `to` gacha. */
  days: number[];
  /** Har bir kundagi sotuv summasi, so'm (summasi ma'lum sotuvlardan). */
  dayRevenue: number[];
  skus: (SalesTotals & { sku: string })[];
  previous: PreviousPeriod | null;
  /** Birinchi sotuv sanasi (hisobot shundan boshlanadi). */
  firstDate: string | null;
  /** Birinchi sotuv tanlangan davr boshidan keyin. */
  late: boolean;
  /** Oldingi davr ma'lumoti boshidan emas — solishtirilmaydi. */
  previousPartial: boolean;
}

/** Hisobotdagi SKU: nomi va hozir Uzumda nechta borligi. */
export interface ReportSku {
  sku: string;
  shopId: string;
  name: string;
  attributes: Attribute[];
  code: string | null;
  now: number;
  /** SKU rasmi (Uzumdagi); bo'lmasa — null. */
  image: string | null;
  /** Hozirgi tannarx (1 dona), so'm; kiritilmagan bo'lsa — null. */
  cost: number | null;
  /** Tannarx hozircha Uzumdan olingan, sotuvchi o'zi kiritmagan. */
  uzumCost: boolean;
}
export type ReportSkuRow = ReportSku & SalesTotals;
export type SalesReport = Omit<PeriodReport, 'skus'> & {
  skus: ReportSkuRow[];
  /** Uzum shu davrda ushlagan boshqa xarajatlar. null — hali yig'ilmagan. */
  expenses: ExpenseTotals | null;
  /** Uzumdagi eski sotuvlar yoki xarajatlar hali yig'ilyapti: sonlar ko'payadi. */
  collecting: 'sales' | 'expenses' | null;
};

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = y * 12 + (m - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

export function monthLength(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const emptySales = (): SalesTotals => ({ units: 0, revenue: 0, payout: 0, commission: 0, logistics: 0, unsplit: 0, pricedUnits: 0, costSum: 0, issued: 0, returned: 0, missing: 0, known: 0, causes: {} });

function add(t: SalesTotals, l: SaleLine): void {
  t.units += l.units;
  if (l.sale) {
    t.known += 1;
    t.issued += l.sale.issued;
    t.returned += l.sale.returned;
    if (l.sale.returned > 0) {
      for (const [raw, n] of Object.entries(l.sale.causes ?? {})) {
        const cause = returnCauseOf(raw);
        t.causes[cause] = (t.causes[cause] ?? 0) + n;
      }
    }
    // Sotuvchiga tegadigani noma'lum bo'lsa, qator hisobga kirmaydi: aks holda butun summa "Uzum oldi" bo'lib, soxta zarar chiqardi.
    if (l.sale.revenue !== null && l.sale.payout !== null) {
      t.revenue += l.sale.revenue;
      t.payout += l.sale.payout;
      if (l.sale.commission === null || l.sale.logistics === null) t.unsplit += 1;
      else {
        t.commission += l.sale.commission;
        t.logistics += l.sale.logistics;
      }
      t.pricedUnits += l.units;
      t.costSum += (l.cost ?? 0) * l.units;
    }
  } else if (!l.manual) t.missing += 1;
}

/** Sanalar oralig'i (ikkala chekka kiradi). `from` null — birinchi sotuvdan. */
export interface Period {
  from: string | null;
  to: string;
  /** Nima bilan solishtiriladi: `days` — oldingi shuncha kun ("7 kun", "30 kun"), `year` — o'tgan yilning shu kunlari. Berilmasa — kalendar bo'yicha. */
  by?: PeriodStep;
}
export const PERIOD_STEPS = ['days', 'year'] as const;
export type PeriodStep = (typeof PERIOD_STEPS)[number];

export const monthPeriod = (month: string): Period => ({ from: `${month}-01`, to: `${month}-${monthLength(month)}` });

const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
/** Ikki sana orasidagi kunlar soni (ikkala chekka bilan). */
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from) + 1;

/**
 * Solishtiriladigan oldingi davr. Oy boshidan boshlangan davr — kalendar bo'yicha: dekabrning 1–23-kunlari noyabrning
 * 1–23-kunlari bilan, yil boshidan boshlangani o'tgan yilning shu kunlari bilan. Qolganlari — bundan oldingi shuncha kun.
 */
export function previousPeriod(from: string, to: string, today: string, step?: PeriodStep): { from: string; to: string } {
  const last = monthLength(to.slice(0, 7));
  const day = Number(to.slice(8, 10));
  if (step !== 'days' && from.endsWith('-01') && (day === last || to === today)) {
    const [a, b] = [from, to].map((d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))) as [number, number];
    const months = b - a + 1;
    const by = step === 'year' || (from.endsWith('-01-01') && months > 3 && months <= 12) ? 12 : months;
    const end = shiftMonth(to.slice(0, 7), -by);
    const full = monthLength(end);
    return { from: `${shiftMonth(from.slice(0, 7), -by)}-01`, to: `${end}-${String(day === last ? full : Math.min(day, full)).padStart(2, '0')}` };
  }
  return { from: addDays(from, -daysBetween(from, to)), to: addDays(from, -1) };
}

/** Davr boshidan shuncha kun kech boshlangan ma'lumot ham to'liq deb olinadi. */
const lateDays = (from: string, to: string) => Math.min(2, Math.floor(daysBetween(from, to) / 10));

/** `known` — birinchi sotuv sanasi, agar qatorlar butun tarix emas, faqat kerakli davrniki bo'lsa. */
export function periodReport(lines: readonly SaleLine[], period: Period, today: string, known: string | null = null): PeriodReport {
  let firstDate: string | null = known;
  for (const l of lines) if (l.units > 0 && (firstDate === null || l.date < firstDate)) firstDate = l.date;
  const to = period.to > today ? today : period.to;
  const from = period.from ?? (firstDate !== null && firstDate <= to ? firstDate : to);
  const length = Math.max(0, daysBetween(from, to));
  const prev = period.from === null || length === 0 ? null : previousPeriod(from, to, today, period.by);

  const total = emptySales();
  const before = emptySales();
  const costed = { units: 0, revenue: 0, payout: 0, costSum: 0 };
  const days = Array.from({ length }, () => 0);
  const dayRevenue = Array.from({ length }, () => 0);
  const skus = new Map<string, SalesTotals>();
  const start = dayNumber(from);
  for (const l of lines) {
    if (l.date >= from && l.date <= to) {
      add(total, l);
      days[dayNumber(l.date) - start]! += l.units;
      if (l.sale && l.sale.revenue !== null && l.sale.payout !== null) dayRevenue[dayNumber(l.date) - start]! += l.sale.revenue;
      let s = skus.get(l.sku);
      if (!s) skus.set(l.sku, (s = emptySales()));
      add(s, l);
    } else if (prev && l.date >= prev.from && l.date <= prev.to) {
      add(before, l);
      if (l.cost != null && l.sale && l.sale.revenue !== null && l.sale.payout !== null) {
        costed.units += l.units;
        costed.revenue += l.sale.revenue;
        costed.payout += l.sale.payout;
        costed.costSum += l.cost * l.units;
      }
    }
  }

  const hasPrev = prev !== null && firstDate !== null && firstDate <= prev.to;
  const previousPartial = hasPrev && firstDate! > addDays(prev!.from, lateDays(prev!.from, prev!.to));
  return {
    ...total,
    from,
    to,
    current: to === today,
    days,
    dayRevenue,
    skus: [...skus].map(([sku, t]) => ({ sku, ...t })),
    previous: hasPrev && !previousPartial ? { ...prev!, ...before, costed, expenses: null } : null,
    firstDate,
    late: firstDate !== null && firstDate <= to && firstDate > addDays(from, lateDays(from, to)),
    previousPartial,
  };
}

export interface ChartBar {
  from: string;
  to: string;
  units: number;
  revenue: number;
}

/** Grafik ustunlari: 31 kungacha — har kun, 4 oygacha — haftalar (oxirgisi to'liq bo'lsin deb oxiridan), undan uzuni — oylar. */
export function chartBars(from: string, days: readonly number[], money: readonly number[] = []): ChartBar[] {
  const n = days.length;
  const total = (list: readonly number[], a: number, b: number) => list.slice(a, b).reduce((x, y) => x + y, 0);
  const sum = (a: number, b: number): ChartBar => ({ from: addDays(from, a), to: addDays(from, b - 1), units: total(days, a, b), revenue: total(money, a, b) });
  const cuts: number[] = [];
  if (n <= 31) for (let i = 0; i < n; i++) cuts.push(i);
  else if (n <= 124) {
    for (let i = n - 7; i > 0; i -= 7) cuts.unshift(i);
    cuts.unshift(0);
  } else {
    let i = 0;
    while (i < n) {
      cuts.push(i);
      const d = addDays(from, i);
      i += monthLength(d.slice(0, 7)) - Number(d.slice(8, 10)) + 1;
    }
  }
  return cuts.map((a, i) => sum(a, cuts[i + 1] ?? n));
}

/** Qaytarishlar foizi (0–100). Xaridorga hali hech narsa berilmagan yoki ma'lumot yo'q — null. */
export function returnRate(t: Pick<SalesTotals, 'issued' | 'returned'>): number | null {
  return t.issued > 0 ? (t.returned / t.issued) * 100 : null;
}
