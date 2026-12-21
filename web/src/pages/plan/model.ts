// Ta'minot rejasi — hisob-kitob (sof funksiyalar).
//
// Har bir SKU uchun:
//   kerak       = ⌈kunlik sotuv × (yetib borish + qancha kunga yetsin)⌉ − Uzumda sotuvda − Uzumga yo'lda   (manfiy bo'lsa 0)
//   jo'natish   = min(kerak, omborimda)        — tavsiya; sotuvchi o'zgartirishi mumkin
//   yetmaydi    = kerak − jo'natish            — omborimda yo'q, sotib olish / ishlab chiqarish kerak
// Kunlik sotuv — oxirgi 30 kunlik "Sotildi" yozuvlari (domain/forecast.ts).
import type { ProductWithStock, VariantWithStock } from '../../../../domain/index.ts';

export interface PlanSettings {
  /** Jo'natilgandan keyin Uzumdagi qoldiq necha kunga yetsin. */
  cover: number;
  /** Tovar Uzum omboriga yetib borib, sotuvga chiqguncha necha kun. */
  lead: number;
}

export const DEFAULT_SETTINGS: PlanSettings = { cover: 30, lead: 5 };
export const COVER_OPTIONS = [14, 30, 45, 60] as const;

export interface PlanRow {
  product: ProductWithStock;
  variant: VariantWithStock;
  perDay: number;
  onSale: number;
  transit: number;
  own: number;
  /** Uzumdagi (sotuvda + yo'lda) qoldiq hozir necha kunga yetadi; sotuv bo'lmasa — null. */
  daysNow: number | null;
  need: number;
  suggested: number;
  /** Sotuvchi o'zgartirgan son (bo'lmasa — tavsiya). */
  qty: number;
  overridden: boolean;
  /** Omborimda yetmaydigan qismi (sotib olish kerak). */
  short: number;
  /** Jo'natilgandan keyin necha kunga yetadi. */
  daysAfter: number | null;
}

export function planRow(product: ProductWithStock, variant: VariantWithStock, s: PlanSettings, override?: number): PlanRow {
  const perDay = variant.forecast.perDay;
  const transit = Math.max(0, variant.transit);
  const onSale = Math.max(0, variant.stock.uzum - transit);
  const own = Math.max(0, variant.stock.own);
  const target = perDay > 0 ? Math.ceil(perDay * (s.lead + s.cover) - 1e-9) : 0;
  const need = Math.max(0, target - onSale - transit);
  const suggested = Math.min(need, own);
  const qty = override ?? suggested;
  const days = (n: number) => (perDay > 0 ? Math.floor(n / perDay) : null);
  return {
    product,
    variant,
    perDay,
    onSale,
    transit,
    own,
    daysNow: days(onSale + transit),
    need,
    suggested,
    qty,
    overridden: override !== undefined && override !== suggested,
    short: Math.max(0, need - qty),
    daysAfter: days(onSale + transit + qty),
  };
}

/** Faol SKU'lar bo'yicha reja. Tartib: jo'natiladiganlar birinchi, ichida — Uzumda eng tez tugaydigani. */
export function buildPlan(products: ProductWithStock[], s: PlanSettings, overrides: Record<string, number> = {}): PlanRow[] {
  const rows: PlanRow[] = [];
  for (const p of products) {
    for (const v of p.variants) {
      if (v.archived) continue;
      rows.push(planRow(p, v, s, overrides[v.id]));
    }
  }
  const rank = (r: PlanRow) => (r.qty > 0 ? 0 : r.short > 0 ? 1 : r.perDay > 0 ? 2 : 3);
  return rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.daysNow ?? Infinity) - (b.daysNow ?? Infinity) ||
      b.perDay - a.perDay ||
      a.product.name.localeCompare(b.product.name, 'uz'),
  );
}

export interface PlanTotals {
  skus: number;
  units: number;
  /** Jo'natiladigan tovarning tannarx bo'yicha qiymati (tannarxi borlari). */
  cost: number;
  noCost: number;
  shortSkus: number;
  shortUnits: number;
  /** Uzumda yetib borish muddatidan oldin tugaydiganlar. */
  urgent: number;
}

export function planTotals(rows: PlanRow[], s: PlanSettings): PlanTotals {
  const t: PlanTotals = { skus: 0, units: 0, cost: 0, noCost: 0, shortSkus: 0, shortUnits: 0, urgent: 0 };
  for (const r of rows) {
    if (r.qty > 0) {
      t.skus++;
      t.units += r.qty;
      if (r.variant.pricing.cost === null) t.noCost++;
      else t.cost += r.qty * r.variant.pricing.cost;
    }
    if (r.short > 0) {
      t.shortSkus++;
      t.shortUnits += r.short;
    }
    if (r.daysNow !== null && r.daysNow <= s.lead) t.urgent++;
  }
  return t;
}
