// Haqiqiy foyda — sof funksiyalar. Bitta dona uchun va tanlangan davr uchun, bitta qoida bilan:
//   sotuv narxi − Uzum komissiyasi − yetkazish − soliq − tannarx = sotuvchiga qoladigani.
// Davr hisobida yana Uzum ushlagan saqlash, reklama va boshqa xizmatlar ayiriladi.
// Noma'lum son hech qachon o'ylab topilmaydi: u null bo'lib qoladi va interfeys buni ochiq aytadi.
import type { SalesReport, SalesTotals } from './report.ts';
import type { Pricing } from './types.ts';

/** Uzum xarajatlari turi: saqlash, reklama, haftalik pul yechish haqi, boshqa xizmatlar. Yetkazish bu yerda yo'q — u har bir sotuvning o'zida hisoblangan. */
export type ExpenseKind = 'storage' | 'ads' | 'withdrawal' | 'other';

export interface UzumExpense {
  id: number;
  sellerId: number;
  /** null — butun hisobga tegishli (masalan, haftalik pul yechish haqi). */
  uzumShopId: number | null;
  /** Uzum ushlagan kun, YYYY-MM-DD. */
  date: string;
  kind: ExpenseKind;
  /** So'm; manfiy — Uzum qaytargan (kompensatsiya). */
  amount: number;
  /** Uzum yozgan nomi. Yo'q — ustun qo'shilishidan oldin yozilgan, hali qayta o'qilmagan. */
  name?: string;
}

export interface ExpenseTotals {
  storage: number;
  ads: number;
  withdrawal: number;
  other: number;
  /** Bitta do'kon ko'rilganda qo'shilmagan, hamma do'kon uchun umumiy xarajat. */
  shared: number;
}

/** Foydadan ayiriladigan jami (umumiy, do'konga bo'linmagani kirmaydi). */
export const expenseSum = (e: ExpenseTotals): number => e.storage + e.ads + e.withdrawal + e.other;

/** Eng katta soliq foizi (kiritishdagi xatodan himoya). */
export const MAX_TAX = 50;

export function isValidTax(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_TAX;
}

export interface UnitMoney {
  price: number;
  commission: number;
  logistics: number;
  tax: number;
  cost: number;
  profit: number;
}

/** 1 dona hisobi. Narx yoki tannarx yo'q — null. Noma'lum komissiya va yetkazish 0 deb olinadi (`pricing`da null ekani ko'rinadi). */
export function unitMoney(p: Pricing, taxRate: number | null): UnitMoney | null {
  if (p.price === null || p.cost === null) return null;
  const commission = Math.round((p.price * (p.commission ?? 0)) / 100);
  const logistics = p.logistics ?? 0;
  const tax = Math.round((p.price * (taxRate ?? 0)) / 100);
  return { price: p.price, commission, logistics, tax, cost: p.cost, profit: p.price - commission - logistics - tax - p.cost };
}

/** Zarar qilmaydigan eng past narx (100 so'mgacha yuqoriga yaxlitlangan). Hisoblab bo'lmasa — null. */
export function breakEvenPrice(p: Pricing, taxRate: number | null): number | null {
  if (p.cost === null || p.commission === null || p.logistics === null) return null;
  const left = 1 - (p.commission + (taxRate ?? 0)) / 100;
  return left > 0 ? Math.ceil((p.cost + p.logistics) / left / 100 - 1e-9) * 100 : null;
}

/** Bitta SKU'ning davrdagi foydasi (saqlash va reklamasiz). Tannarx yoki summa yo'q — null. */
export function salesProfit(s: SalesTotals & { cost: number | null }, taxRate: number | null): number | null {
  if (s.cost === null || s.pricedUnits <= 0) return null;
  return s.payout - s.costSum - Math.round((s.revenue * (taxRate ?? 0)) / 100);
}

export interface PeriodProfit {
  /** Hisobga kirgan sotilgan dona. */
  units: number;
  revenue: number;
  cost: number;
  /** Komissiya va yetkazish birga (doim aniq). */
  fees: number;
  /** Alohida ma'lum bo'lsa. */
  split: { commission: number; logistics: number } | null;
  expenses: ExpenseTotals | null;
  tax: number;
  net: number;
  /** Sotilgan, lekin tannarxi yo'q SKU'lar va ularning sotilgan donasi — hisobga kirmagan. */
  noCostSkus: number;
  noCostUnits: number;
  /** Hisobga kirgan, lekin tannarxi sotuvchidan emas, Uzumdan olingan dona. */
  uzumCostUnits: number;
}

/** Davrdagi foyda. Tannarxi va summasi ma'lum birorta sotuv bo'lmasa — `units` 0. */
export function periodProfit(r: Pick<SalesReport, 'skus' | 'expenses'>, taxRate: number | null): PeriodProfit {
  const m: PeriodProfit = { units: 0, revenue: 0, cost: 0, fees: 0, split: { commission: 0, logistics: 0 }, expenses: r.expenses, tax: 0, net: 0, noCostSkus: 0, noCostUnits: 0, uzumCostUnits: 0 };
  for (const s of r.skus) {
    if (s.cost === null) {
      if (s.units > 0) {
        m.noCostSkus += 1;
        m.noCostUnits += s.units;
      }
      continue;
    }
    if (s.pricedUnits <= 0) continue;
    m.units += s.pricedUnits;
    if (s.uzumCost) m.uzumCostUnits += s.pricedUnits;
    m.revenue += s.revenue;
    m.cost += s.costSum;
    m.fees += s.revenue - s.payout;
    m.tax += Math.round((s.revenue * (taxRate ?? 0)) / 100);
    if (s.unsplit > 0) m.split = null;
    if (m.split) {
      m.split.commission += s.commission;
      m.split.logistics += s.logistics;
    }
  }
  const e = r.expenses;
  m.net = m.revenue - m.cost - m.fees - m.tax - (e ? expenseSum(e) : 0);
  return m;
}
