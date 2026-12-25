// Ta'minlashlar — hisob-kitob (sof funksiyalar).
//
// Har bir SKU uchun:
//   maqsad      = ⌈kunlik sotuv × (yetib borish + qancha kunga yetsin)⌉
//   kerak       = maqsad − Uzumda sotuvda − Uzumga yo'lda   (manfiy bo'lsa 0)
//   jo'natish   = omborimda qoldiq kiritilgan bo'lsa min(kerak, omborimda), kiritilmagan (0) bo'lsa — kerak
// Omborimda 0 — ko'pincha "yo'q" emas, "kiritilmagan" degani: shuning uchun kerakli son baribir ko'rsatiladi, ogohlantirish bilan.
//
// Uzumdagi sonlar Uzumning o'zidan (sotuvda — uzumReported, yo'lda — qabul qilinmagan nakladnoylar): ilovadagi hisob
// omborimda qoldiq bo'lmasa nakladnoyni kutib turadi, va reja o'sha tovarni ikkinchi marta jo'nattirib qo'yardi.
// Kunlik sotuv — oxirgi 30 kunlik "Sotildi" yozuvlari (domain/forecast.ts).
import { tr } from '../../../../domain/i18n.ts';
import type { ProductWithStock, VariantWithStock } from '../../../../domain/index.ts';
import { num, variantName } from '../../format.ts';

export interface PlanSettings {
  /** Jo'natilgandan keyin Uzumdagi qoldiq necha kunga yetsin. */
  cover: number;
  /** Tovar Uzum omboriga yetib borib, sotuvga chiqguncha necha kun. */
  lead: number;
}

export const DEFAULT_SETTINGS: PlanSettings = { cover: 30, lead: 5 };
export const MAX_LEAD = 30;
export const COVER_OPTIONS = [
  { days: 14, label: tr`2 hafta` },
  { days: 30, label: tr`1 oy` },
  { days: 45, label: tr`1,5 oy` },
  { days: 60, label: tr`2 oy` },
] as const;

/** Shuncha kunga yetsa — qizil / sariq. */
const URGENT = 7;
const SOON = 14;

/**
 * Sotuvchi o'zgartirgan son. Faqat shu kungi va shu holatdagi reja uchun: ertaga yoki nakladnoy yaratilgach (yo'ldagi son
 * o'zgargach) eskirgan bo'ladi — aks holda jo'natib bo'lingan tovar yana "jo'nating" deb turardi.
 */
export interface Override {
  qty: number;
  transit: number;
  date: string;
}

export interface PlanRow {
  product: ProductWithStock;
  variant: VariantWithStock;
  perDay: number;
  onSale: number;
  transit: number;
  own: number;
  /** Uzumdagi (sotuvda + yo'lda) qoldiq hozir necha kunga yetadi; sotuv bo'lmasa — null. */
  daysNow: number | null;
  goal: number;
  need: number;
  suggested: number;
  /** Sotuvchi o'zgartirgan son (bo'lmasa — tavsiya). */
  qty: number;
  overridden: boolean;
  /** Ro'yxatda ko'rinadi: kerak yoki sotuvchi o'zi qo'shgan. */
  listed: boolean;
  /** Jo'natilgandan keyin necha kunga yetadi. */
  daysAfter: number | null;
}

export function planRow(product: ProductWithStock, variant: VariantWithStock, s: PlanSettings, override?: Override, today?: string): PlanRow {
  const perDay = variant.forecast.perDay;
  const transit = Math.max(0, variant.incoming);
  const onSale = Math.max(0, variant.uzumReported ?? variant.stock.uzum - variant.transit);
  const own = Math.max(0, variant.stock.own);
  const goal = perDay > 0 ? Math.ceil(perDay * (s.lead + s.cover) - 1e-9) : 0;
  const need = Math.max(0, goal - onSale - transit);
  const suggested = own > 0 ? Math.min(need, own) : need;
  const manual = override && override.date === today && override.transit === transit ? override.qty : undefined;
  const qty = manual ?? suggested;
  const days = (n: number) => (perDay > 0 ? Math.floor(n / perDay + 1e-9) : null);
  return {
    product,
    variant,
    perDay,
    onSale,
    transit,
    own,
    daysNow: days(onSale + transit),
    goal,
    need,
    suggested,
    qty,
    overridden: manual !== undefined && manual !== suggested,
    listed: need > 0 || manual !== undefined,
    daysAfter: days(onSale + transit + qty),
  };
}

export interface PlanGroup {
  product: ProductWithStock;
  rows: PlanRow[];
  units: number;
}

export interface Plan {
  /** Jo'natiladiganlar kartochka bo'yicha: eng tez tugaydigani birinchi. */
  groups: PlanGroup[];
  /** Hozir jo'natish shart bo'lmaganlar. */
  rest: PlanRow[];
  units: number;
  /** Ro'yxatdagi, omborimda 0 turgan SKU'lar. */
  noOwn: number;
  hasSales: boolean;
}

const left = (r: PlanRow) => r.daysNow ?? Infinity;
const byUrgency = (a: PlanRow, b: PlanRow) => (left(a) === left(b) ? b.perDay - a.perDay : left(a) - left(b));

export function buildPlan(products: ProductWithStock[], s: PlanSettings, overrides: Record<string, Override> = {}, today?: string): Plan {
  const plan: Plan = { groups: [], rest: [], units: 0, noOwn: 0, hasSales: false };
  for (const product of products) {
    const rows: PlanRow[] = [];
    for (const v of product.variants) {
      if (v.archived) continue;
      const r = planRow(product, v, s, overrides[v.id], today);
      if (r.perDay > 0) plan.hasSales = true;
      if (!r.listed) {
        plan.rest.push(r);
        continue;
      }
      rows.push(r);
      if (r.own === 0) plan.noOwn++;
    }
    if (!rows.length) continue;
    const units = rows.reduce((n, r) => n + r.qty, 0);
    plan.units += units;
    plan.groups.push({ product, rows: rows.sort(byUrgency), units });
  }
  plan.groups.sort((a, b) => byUrgency(a.rows[0]!, b.rows[0]!) || a.product.name.localeCompare(b.product.name, 'uz'));
  plan.rest.sort(byUrgency);
  return plan;
}

/** "3 ta qoldi, 5 kunga yetadi" — bitta tushunarli gap. */
export function stockFact(r: PlanRow): string {
  const parts = [r.onSale > 0 ? tr`${num(r.onSale)} ta qoldi` : tr`Uzumda tugagan`];
  if (r.transit > 0) parts.push(tr`${num(r.transit)} ta yo'lda`);
  if (r.daysNow === null) parts.push(tr`oxirgi 30 kunda sotilmagan`);
  else if (r.onSale + r.transit > 0) parts.push(daysFact(r.daysNow));
  return parts.join(', ');
}

export function daysFact(days: number): string {
  if (days < 1) return tr`bugun tugaydi`;
  return days >= 365 ? tr`1 yildan ko'pga yetadi` : tr`${num(days)} kunga yetadi`;
}

export function stockTone(r: PlanRow): 'danger' | 'warn' | null {
  if (r.daysNow === null) return null;
  return r.daysNow <= URGENT ? 'danger' : r.daysNow <= SOON ? 'warn' : null;
}

/** "Nega?" — son qayerdan chiqqani. */
export function explain(r: PlanRow, s: PlanSettings): string {
  const { sold, days } = r.variant.forecast;
  if (r.perDay <= 0) return tr`Oxirgi 30 kunda sotilmagan, shuning uchun tavsiya yo'q. Bu tovarni o'zingiz qo'shdingiz.`;
  const rate = Math.round(r.perDay * 10) / 10;
  const text = [
    tr`Oxirgi ${num(days)} kunda ${num(sold)} ta sotilgan${rate >= 0.1 ? tr`, kuniga ${String(rate).replace('.', ',')} ta` : ''}.`,
    tr`${num(s.lead + s.cover)} kunga (${num(s.lead)} kun yo'l, ${num(s.cover)} kun savdo) ${num(r.goal)} ta kerak.`,
  ];
  const have = [r.onSale > 0 && tr`Uzumda ${num(r.onSale)} ta bor`, r.transit > 0 && tr`${num(r.transit)} ta yo'lda`].filter(Boolean).join(', ');
  text.push(have ? tr`${have}, demak ${r.need > 0 ? tr`yana ${num(r.need)} ta kerak` : tr`hozircha yetarli`}.` : tr`Uzumda hozir yo'q.`);
  if (r.own > 0 && r.own < r.need) text.push(tr`Omboringizda ${num(r.own)} ta bor.`);
  return text.join(' ');
}

/** Omborimda yetishmasa — ogohlantirish. `quietZero`: ko'pchiligida qoldiq kiritilmagan, har qatorda takrorlanmaydi. */
export function ownWarning(r: PlanRow, quietZero: boolean): string | null {
  if (r.own === 0) return quietZero || r.qty === 0 ? null : tr`Omboringizda yo'q. Avval sotib oling yoki kelgan bo'lsa kiriting.`;
  if (r.qty > r.own) return tr`Omboringizda faqat ${num(r.own)} ta bor.`;
  if (r.own < r.need) return tr`Omboringizda faqat ${num(r.own)} ta bor, yana ${num(r.need - r.own)} ta kerak.`;
  return null;
}

/** SKU nomi (xususiyati bo'lmasa — bo'sh: kartochka nomining o'zi yetarli). */
export function skuLabel(r: PlanRow): string {
  return r.variant.attributes.length ? variantName(r.variant) : '';
}
