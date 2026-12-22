// Oylik sotuv hisoboti — sof funksiyalar. Hech narsa saqlanmaydi: har safar sotuvlardan hisoblanadi.
//
// Ikki xil son bor va ular aralashtirilmaydi:
//  - sotilgan (`units`) — buyurtmalardagi sof son: bekor qilingan va qaytganlarsiz;
//  - qaytarishlar foizi — xaridor qo'liga tekkan (`issued`) donalardan nechtasi qaytgan. Olishdan oldin bekor
//    qilingan buyurtma qaytarish emas, shuning uchun u foizga kirmaydi.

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
}

export interface SaleLine {
  /** YYYY-MM-DD */
  date: string;
  /** SKU kaliti (ilovadagi variant id'si; bog'lanmagan bo'lsa — Uzumdagi kodi). */
  sku: string;
  units: number;
  /** null — qo'lda kiritilgan sotuv yoki Uzum ma'lumoti hali yig'ilmagan. */
  sale: SaleStats | null;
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
  issued: number;
  returned: number;
  /** Qaytarish ma'lumoti yig'ilmagan Uzum sotuvlari (qatorlar soni). 0 — foiz to'liq. */
  missing: number;
  /** Qaytarish ma'lumoti bor qatorlar. */
  known: number;
}

export interface MonthComparison extends SalesTotals {
  month: string;
  /** Joriy oy: oldingi oyning faqat shu kunlari olingan. */
  sameDays: boolean;
}

export interface MonthReport extends SalesTotals {
  /** YYYY-MM */
  month: string;
  /** Oy hali tugamagan. */
  current: boolean;
  /** Oydagi kunlar soni. */
  length: number;
  /** Har bir o'tgan kundagi sotuv (joriy oyda — bugungacha). */
  days: number[];
  skus: (SalesTotals & { sku: string })[];
  previous: MonthComparison | null;
  /** Birinchi sotuv sanasi (hisobot shundan boshlanadi). */
  firstDate: string | null;
  /** Oldingi oy ma'lumoti oy boshidan emas — solishtirilmaydi. */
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
}
export type ReportSkuRow = ReportSku & SalesTotals;
export type SalesReport = Omit<MonthReport, 'skus'> & {
  skus: ReportSkuRow[];
  /** Uzum shu oyda ushlagan boshqa xarajatlar. null — hali yig'ilmagan. */
  expenses: ExpenseTotals | null;
};

export function isMonth(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = y * 12 + (m - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

export function monthLength(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const emptySales = (): SalesTotals => ({ units: 0, revenue: 0, payout: 0, commission: 0, logistics: 0, unsplit: 0, pricedUnits: 0, issued: 0, returned: 0, missing: 0, known: 0 });

function add(t: SalesTotals, l: SaleLine): void {
  t.units += l.units;
  if (l.sale) {
    t.known += 1;
    t.issued += l.sale.issued;
    t.returned += l.sale.returned;
    if (l.sale.revenue !== null) {
      t.revenue += l.sale.revenue;
      t.payout += l.sale.payout ?? 0;
      if (l.sale.commission === null || l.sale.logistics === null) t.unsplit += 1;
      else {
        t.commission += l.sale.commission;
        t.logistics += l.sale.logistics;
      }
      t.pricedUnits += l.units;
    }
  } else if (!l.manual) t.missing += 1;
}

/** Shuncha kundan kech boshlangan birinchi oy to'liq emas deb hisoblanadi. */
const FULL_MONTH_START = 3;

export function monthReport(lines: readonly SaleLine[], month: string, today: string): MonthReport {
  const current = month === today.slice(0, 7);
  const length = monthLength(month);
  const passed = current ? Number(today.slice(8, 10)) : month > today.slice(0, 7) ? 0 : length;
  const prev = shiftMonth(month, -1);
  const prevLast = current ? passed : 31;

  const total = emptySales();
  const before = emptySales();
  const days = Array.from({ length: passed }, () => 0);
  const skus = new Map<string, SalesTotals>();
  let firstDate: string | null = null;
  for (const l of lines) {
    if (l.units > 0 && (firstDate === null || l.date < firstDate)) firstDate = l.date;
    const m = l.date.slice(0, 7);
    const day = Number(l.date.slice(8, 10));
    if (m === month && day <= passed) {
      add(total, l);
      days[day - 1]! += l.units;
      let s = skus.get(l.sku);
      if (!s) skus.set(l.sku, (s = emptySales()));
      add(s, l);
    } else if (m === prev && day <= prevLast) add(before, l);
  }

  const hasPrev = firstDate !== null && firstDate.slice(0, 7) <= prev;
  const previousPartial = firstDate !== null && firstDate.slice(0, 7) === prev && Number(firstDate.slice(8, 10)) > FULL_MONTH_START;
  return {
    ...total,
    month,
    current,
    length,
    days,
    skus: [...skus].map(([sku, t]) => ({ sku, ...t })),
    previous: hasPrev && !previousPartial ? { month: prev, sameDays: current, ...before } : null,
    firstDate,
    previousPartial,
  };
}

/** Qaytarishlar foizi (0–100). Xaridorga hali hech narsa berilmagan yoki ma'lumot yo'q — null. */
export function returnRate(t: Pick<SalesTotals, 'issued' | 'returned'>): number | null {
  return t.issued > 0 ? (t.returned / t.issued) * 100 : null;
}

/**
 * Eng yaxshi va eng yomon SKU'lar. Yaxshi — ko'p sotilganlar (sotilganlarning yarmidan oshmaydi, bitta SKU ikki ro'yxatga
 * tushmasin). Yomon — hozir Uzumda bor, lekin eng kam sotilganlar; teng bo'lsa — ko'proq turib qolgani tepada.
 */
export function rankSkus<T extends { units: number; revenue: number; now: number }>(skus: readonly T[], limit: number): { best: T[]; worst: T[] } {
  const sold = skus.filter((s) => s.units > 0).sort((a, b) => b.units - a.units || b.revenue - a.revenue);
  const best = sold.slice(0, Math.min(limit, Math.ceil(sold.length / 2)));
  const top = new Set(best);
  const worst = skus
    .filter((s) => s.now > 0 && !top.has(s))
    .sort((a, b) => a.units - b.units || b.now - a.now)
    .slice(0, limit);
  return { best, worst };
}
