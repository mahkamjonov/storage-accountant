// Narx, tannarx va Uzum haqlari — sof funksiyalar. Foydaning o'zi domain/profit.ts da (u yerda soliq ham bor).
import type { SaleStats } from './report.ts';
import type { Pricing, RecentSales, Variant } from './types.ts';

/** Narx uchun eng katta qiymat (so'm). */
export const MAX_PRICE = 1_000_000_000;

export function isValidPrice(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_PRICE;
}

/** Tannarx tarixi: `[sana, tannarx]` — shu sanadan OLDINGI sotuvlar shu tannarxda. Sana bo'yicha tartiblangan. */
export type CostHistory = [until: string, cost: number][];

/** Sotilgan kundagi tannarx. */
export const costAt = (history: CostHistory | undefined, current: number, date: string): number => history?.find(([until]) => date < until)?.[1] ?? current;

/**
 * Tannarx o'zgarganda tarix: oldingi sotuvlar eski tannarxda qoladi. Bir kunda bir necha marta o'zgarsa — kun boshidagisi
 * eslab qolinadi, qaytarilsa yozuv yo'qoladi. Birinchi marta kiritilgani hamma sotuvga tegishli.
 */
export function nextCostHistory(history: CostHistory, from: number | null, to: number | null, today: string): CostHistory {
  if (from === to) return history;
  const last = history.at(-1);
  if (last?.[0] === today) return last[1] === to ? history.slice(0, -1) : history;
  return from === null ? history : [...history, [today, from]];
}

/** Bitta SKU'ning Uzumdagi haqiqiy sotuvlaridan olingan haqlar. */
export interface SaleFees {
  recent: RecentSales;
  /** Komissiya foizi (haqiqatda ushlangani); sotuv bo'lmagan — null. */
  commission: number | null;
  /** 1 dona yetkazish, so'm. */
  logistics: number | null;
  from: 'recent' | 'earlier' | null;
}

/**
 * Sotuvlardan 1 donaga to'g'ri keladigan yetkazish va komissiya. Oxirgi 30 kunda sotilgan bo'lsa — shularning o'rtachasi,
 * bo'lmasa — undan oldingi eng oxirgi sotuv. `since` — oxirgi 30 kunning boshi (shu kun ham kiradi).
 */
export function saleFees(sales: readonly { date: string; sale: SaleStats | null; units: number }[], since: string): SaleFees {
  const recent: RecentSales = { units: 0, revenue: 0, payout: 0, commission: 0, logistics: 0, unknown: 0, feeUnits: 0 };
  let units = 0;
  let revenue = 0;
  let commission = 0;
  let logistics = 0;
  let last: { date: string; sale: SaleStats } | null = null;
  for (const s of sales) {
    if (s.units <= 0) continue;
    const { sale } = s;
    if (s.date >= since) {
      if (!sale || sale.revenue === null || sale.payout === null) recent.unknown += s.units;
      else {
        recent.units += s.units;
        recent.revenue += sale.revenue;
        recent.payout += sale.payout;
        if (sale.commission !== null && sale.logistics !== null) {
          recent.commission += sale.commission;
          recent.logistics += sale.logistics;
        }
      }
    }
    if (!sale?.revenue || sale.commission === null || sale.logistics === null || sale.net <= 0) continue;
    if (s.date >= since) {
      units += sale.net;
      revenue += sale.revenue;
      commission += sale.commission;
      logistics += sale.logistics;
    } else if (!last || s.date > last.date) last = { date: s.date, sale };
  }
  recent.feeUnits = units;
  if (units > 0) return { recent, commission: percent(commission, revenue), logistics: Math.round(logistics / units), from: 'recent' };
  if (last) return { recent, commission: percent(last.sale.commission!, last.sale.revenue!), logistics: Math.round(last.sale.logistics! / last.sale.net), from: 'earlier' };
  return { recent, commission: null, logistics: null, from: null };
}

const percent = (part: number, whole: number) => Math.round((part / whole) * 10_000) / 100;

/**
 * Bitta SKU narxlari. Tannarx: qo'lda kiritilgani ustun, kiritilguncha — Uzumdagisi. Sotuv narxi: Uzumdagisi ustun (xaridor shuni to'laydi),
 * qo'lda kiritilgani faqat Uzumda narx bo'lmasa. Komissiya — oxirgi 30 kunlik sotuvlarda haqiqatda
 * ushlangani; sotuv bo'lmasa — Uzum katalogidagi foiz. `uzum` null — SKU Uzumga ulanmagan: Uzum haqlari yo'q.
 */
export function pricingOf(
  v: Pick<Variant, 'costPrice' | 'salePrice'>,
  uzum: { price: number | null; purchasePrice: number | null; commission: number | null } | null,
  fees: SaleFees | null = null,
  siblingLogistics: number | null = null,
): Pricing {
  const uzumCost = uzum?.purchasePrice && uzum.purchasePrice > 0 ? uzum.purchasePrice : null;
  const cost = v.costPrice ?? uzumCost;
  const uzumPrice = uzum?.price && uzum.price > 0 ? uzum.price : null;
  const price = uzumPrice ?? v.salePrice;
  const priceSource = uzumPrice !== null ? 'uzum' : v.salePrice !== null ? 'manual' : null;
  const listed = uzum?.commission !== null && uzum?.commission !== undefined && uzum.commission >= 0 && uzum.commission < 100 ? uzum.commission : null;
  return {
    cost,
    costSource: v.costPrice !== null ? 'own' : uzumCost !== null ? 'uzum' : null,
    price,
    priceSource,
    commission: (fees?.from === 'recent' ? fees.commission : null) ?? listed ?? fees?.commission ?? null,
    logistics: !uzum ? 0 : (fees?.logistics ?? siblingLogistics),
    logisticsFrom: !uzum ? null : fees?.logistics != null ? fees.from : siblingLogistics !== null ? 'siblings' : null,
    recent: uzum && fees ? fees.recent : null,
  };
}
