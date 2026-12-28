// Ta'minlashlar — hisob-kitob (sof funksiyalar). Bitta SKU hisobi domain/plan.ts da: Telegram xabari ham o'shandan oladi.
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
import { type COVER_DAYS, daysFor, DEFAULT_PLAN, planNeed, SOON_DAYS, URGENT_DAYS, type PlanSettings, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';
import { num, variantName } from '../../format.ts';

// Muddatlar domain/plan.ts dagi COVER_DAYS bilan bir xil.
export const COVER_OPTIONS = [
  { days: 14, label: tr`2 hafta` },
  { days: 30, label: tr`1 oy` },
  { days: 45, label: tr`1,5 oy` },
  { days: 60, label: tr`2 oy` },
] as const satisfies readonly { days: (typeof COVER_DAYS)[number]; label: string }[];

export const PLAN_KEY = 'slotbox.plan';
/** Sotuvchi tanlagan muddat, kun. */
export function savedCover(): PlanSettings['cover'] {
  try {
    const cover = (JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') as { cover?: number } | null)?.cover;
    return COVER_OPTIONS.find((c) => c.days === cover)?.days ?? DEFAULT_PLAN.cover;
  } catch {
    return DEFAULT_PLAN.cover;
  }
}

/** Nechta SKU'dan nechta dona jo'natish kerakligi, gap bilan. */
export function needText(rows: PlanRow[], cover: number): string | null {
  const advised = rows.filter((r) => r.suggested > 0);
  if (!advised.length) return null;
  const label = COVER_OPTIONS.find((c) => c.days === cover)?.label ?? tr`${num(cover)} kun`;
  return tr`${label}ga yetishi uchun ${num(advised.length)} ta SKU'dan jami ${num(advised.reduce((n, r) => n + r.suggested, 0))} dona jo'natish kerak.`;
}

/**
 * Sotuvchi yozgan son. Faqat shu kungi va shu holatdagi reja uchun: ertaga yoki nakladnoy yaratilgach (yo'ldagi son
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
  /** Sotuvchi yozgan son. Yozilmagan bo'lsa 0; Telegram xabaridan kelganda — tavsiya. */
  qty: number;
  /** Sotuvchi o'zi yozgan (yoki tavsiyani bosgan). */
  typed: boolean;
  /** Ro'yxatda ko'rinadi: kerak yoki sotuvchi o'zi qo'shgan. */
  listed: boolean;
  /** Jo'natilgandan keyin necha kunga yetadi. */
  daysAfter: number | null;
}

export function planRow(product: ProductWithStock, variant: VariantWithStock, s: PlanSettings, override?: Override, today?: string, fill = false): PlanRow {
  const { onSale, transit, own, daysNow, goal, need, suggested } = planNeed(variant, s);
  const manual = override && override.date === today && override.transit === transit ? override.qty : undefined;
  const qty = manual ?? (fill ? suggested : 0);
  return {
    product,
    variant,
    perDay: variant.forecast.perDay,
    onSale,
    transit,
    own,
    daysNow,
    goal,
    need,
    suggested,
    qty,
    typed: manual !== undefined,
    listed: need > 0 || manual !== undefined,
    daysAfter: daysFor(onSale + transit + qty, variant.forecast),
  };
}

export interface PlanGroup {
  product: ProductWithStock;
  rows: PlanRow[];
}

export interface Plan {
  /** Hamma SKU (arxivdagisidan tashqari). */
  rows: PlanRow[];
  units: number;
  /** Ro'yxatdagi, omborimda 0 turgan SKU'lar. */
  noOwn: number;
  hasSales: boolean;
}

const left = (r: PlanRow) => r.daysNow ?? Infinity;
const byUrgency = (a: PlanRow, b: PlanRow) => (left(a) === left(b) ? b.perDay - a.perDay : left(a) - left(b));

/** `fill` — Telegram xabaridan kelgan: u yerda "tayyorlab qo'ydik" deyilgan, tavsiya yozilgan holda ochiladi. */
export function buildPlan(products: ProductWithStock[], s: PlanSettings, overrides: Record<string, Override> = {}, today?: string, fill = false): Plan {
  const plan: Plan = { rows: [], units: 0, noOwn: 0, hasSales: false };
  for (const product of products) {
    for (const v of product.variants) {
      if (v.archived) continue;
      const r = planRow(product, v, s, overrides[v.id], today, fill);
      plan.rows.push(r);
      plan.units += r.qty;
      if (r.perDay > 0) plan.hasSales = true;
      if (r.listed && r.own === 0) plan.noOwn++;
    }
  }
  return plan;
}

/** Kartochka bo'yicha bloklar: eng tez tugaydigani birinchi. Tartib yozilgan songa bog'liq emas — yozayotganda qator sakramaydi. */
export function groupPlan(rows: PlanRow[]): PlanGroup[] {
  const m = new Map<string, PlanGroup>();
  for (const r of rows) {
    const g = m.get(r.product.id);
    if (g) g.rows.push(r);
    else m.set(r.product.id, { product: r.product, rows: [r] });
  }
  const groups = [...m.values()];
  for (const g of groups) g.rows.sort(byUrgency);
  return groups.sort((a, b) => byUrgency(a.rows[0]!, b.rows[0]!) || a.product.name.localeCompare(b.product.name, 'uz'));
}

export type PlanView = 'need' | 'short' | 'all';

/** Omborimda yetmaydi: jo'natiladigan (yoki kerak bo'lgan) son omborimdagidan ko'p. */
export const isShort = (r: PlanRow) => r.listed && r.own < Math.max(r.qty, r.need);

export const inView = (r: PlanRow, view: PlanView) => view === 'all' || (view === 'need' ? r.listed : isShort(r));

/** Shtrix-kod yoki artikul bo'yicha aniq mos kelgan SKU. */
export function findByCode(products: ProductWithStock[], text: string): VariantWithStock | null {
  const code = text.trim().toLowerCase();
  if (!code) return null;
  const all = products.flatMap((p) => p.variants).filter((v) => !v.archived);
  return all.find((v) => v.barcode === code) ?? all.find((v) => v.code?.toLowerCase() === code) ?? null;
}

/** "Uzumda" sonining ostidagi izoh. */
export function leftFact(r: PlanRow): string {
  if (r.daysNow === null) return tr`Sotilmayapti`;
  return r.onSale + r.transit > 0 ? daysFact(r.daysNow).replace(/^./, (c) => c.toUpperCase()) : tr`Tugagan`;
}

export function daysFact(days: number): string {
  if (days < 1) return tr`bugun tugaydi`;
  return days >= 365 ? tr`1 yildan ko'pga yetadi` : tr`${num(days)} kunga yetadi`;
}

export function stockTone(r: PlanRow): 'danger' | 'warn' | null {
  if (r.daysNow === null) return null;
  return r.daysNow <= URGENT_DAYS ? 'danger' : r.daysNow <= SOON_DAYS ? 'warn' : null;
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
  if (r.qty > 0 && r.qty !== r.suggested && r.daysAfter) text.push(tr`Siz yozgan ${num(r.qty)} ta bilan ${daysFact(r.daysAfter)}.`);
  return text.join(' ');
}

/** "Omborimda" sonining ostidagi izoh. `quietZero`: ko'pchiligida qoldiq kiritilmagan, har qatorda takrorlanmaydi. */
export function ownNote(r: PlanRow, quietZero: boolean): string | null {
  if (r.own >= r.need || (r.own === 0 && quietZero)) return null;
  return tr`${num(r.need - r.own)} ta kam`;
}

/** Omborimdagidan ko'p yozildi. Kiritilmagan (0) bo'lishi mumkin, shuning uchun to'xtatmaydi. */
export function overWarning(r: PlanRow, quietZero: boolean): string | null {
  if (r.qty <= r.own || (r.own === 0 && quietZero)) return null;
  return r.own === 0 ? tr`Omboringizda yo'q` : tr`Omboringizda ${num(r.own)} ta bor`;
}

/** Jo'natiladigan son maydonining id'si (skaner va qidiruv kursorni shunga olib boradi). */
export const qtyId = (variantId: string) => `plan-qty-${variantId}`;

/** SKU nomi (xususiyati bo'lmasa — bo'sh: kartochka nomining o'zi yetarli). */
export function skuLabel(r: PlanRow): string {
  return r.variant.attributes.length ? variantName(r.variant) : '';
}
