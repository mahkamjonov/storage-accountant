// Uzum Market bilan sinxronlash tushunchalari (faqat turlar va sof funksiyalar).
import { tr } from './i18n.ts';
import type { SaleStats } from './report.ts';
import type { Movement } from './types.ts';

/** Uzum katalogidagi bitta SKU — oxirgi yangilashdagi holat. */
export interface UzumSku {
  skuId: number;
  /** Uzumdagi do'kon. */
  shopId: number;
  productId: number;
  productTitle: string;
  skuTitle: string;
  /** Uzumdagi "Артикул". */
  article: string | null;
  /** Sotuvchi artikuli (sellerItemCode / sellerSkuCode). */
  sellerSkuCode: string | null;
  barcode: string | null;
  /** Masalan: "Цвет: Бежевый, Размер одежды: L". */
  characteristics: string | null;
  image: string | null;
  /** Uzum omboridagi sotuvga tayyor son. */
  quantityActive: number;
  /** Uzumdagi sotuv narxi, so'm (Uzum bersa). */
  price: number | null;
  /** Uzum kabinetidagi tannarx (purchasePrice), so'm (kiritilgan bo'lsa). */
  purchasePrice: number | null;
  /** Uzum komissiyasi, foiz (Uzum bersa). */
  commission: number | null;
  archived: boolean;
  updatedAt: string;
}

/**
 * Uzum rasm manzili kengaytmasiz keladi (https://images.uzum.uz/<id>) va o'zi ochilmaydi —
 * ro'yxat uchun kichik nusxasini qaytaramiz.
 */
export function uzumThumbUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const url = raw.trim();
  if (/^https:\/\/images\.uzum\.uz\/[A-Za-z0-9_-]+\/?$/.test(url)) return `${url.replace(/\/$/, '')}/t_product_240_high.jpg`;
  return /^https:\/\//.test(url) ? url : null;
}

/** Sotuvchining o'z omboridan sotuv: Uzum yetkazadi (FBS) yoki o'zi yetkazadi (DBS). */
export type SaleScheme = 'FBS' | 'DBS';

/** Uzumdan kelgan hodisa qaysi harakatga aylanadi. */
export type UzumEventKind = 'to_uzum' | 'sold' | 'returned';

/**
 * - applied    — harakat sifatida yozildi
 * - pending    — yozib bo'lmadi (masalan, omborda yetarli emas), sabab `reason` da; keyin avtomatik qayta uriniladi
 * - unmatched  — bu SKU ilovadagi qaysi variant ekani noma'lum (artikul mos kelmadi)
 * - cancelled  — Uzumda bekor qilingan (yozilgan bo'lsa, harakat ham bekor qilinadi)
 * - ignored    — sotuvchi harakatni qo'lda bekor qilgan; qayta yozilmaydi
 */
export type UzumEventStatus = 'applied' | 'pending' | 'unmatched' | 'cancelled' | 'ignored';

export interface UzumEvent {
  id: string;
  /** Takrorlanmas kalit, masalan "invoice:123:sku:456". Bir hodisa ikki marta yozilmaydi. */
  externalRef: string;
  kind: UzumEventKind;
  /** Uzumdagi do'kon (ma'lum bo'lsa). */
  uzumShopId: number | null;
  /** 'own' — FBS/DBS: sotuv sotuvchining o'z omboridan. null — Uzum omboridan (FBO). */
  location: 'own' | null;
  /** FBS yoki DBS ekani buyurtmaning o'zidan ma'lum bo'lsa. */
  scheme?: SaleScheme;
  uzumSkuId: number | null;
  skuTitle: string | null;
  sellerSkuCode: string | null;
  productTitle: string | null;
  quantity: number;
  /** YYYY-MM-DD */
  date: string;
  /** Hujjat nomi: "Nakladnoy №123", "Buyurtma №456". */
  label: string;
  status: UzumEventStatus;
  reason: string | null;
  variantId: string | null;
  movementId: string | null;
  /** Faqat sotuvda: berilgan, qaytgan son va summa (hisobot uchun). null — hali yig'ilmagan. */
  sale: SaleStats | null;
  createdAt: string;
  updatedAt: string;
}

/** Uzumdan olingan, hali bazaga yozilmagan hodisa. */
export type UzumEventDraft = Pick<
  UzumEvent,
  | 'externalRef'
  | 'kind'
  | 'uzumShopId'
  | 'location'
  | 'scheme'
  | 'uzumSkuId'
  | 'skuTitle'
  | 'sellerSkuCode'
  | 'productTitle'
  | 'quantity'
  | 'date'
  | 'label'
> & {
  /** Uzumda bekor qilingan. */
  cancelled: boolean;
  /** Berilmasa — saqlangani o'zgarmaydi. */
  sale?: SaleStats | null;
};

export interface UzumStatus {
  /** Serverda Uzum integratsiyasi yoqilganmi (kalit ulash mumkinmi). */
  available: boolean;
  /** Foydalanuvchi o'z Uzum API kalitini ulaganmi. */
  configured: boolean;
  /** Uzum kalitni rad etdi — yangi kalit kiritish kerak. */
  invalid: boolean;
  shopIds: number[];
  /** Shu sanadan boshlab hujjatlar hisobga olinadi. */
  syncFrom: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  running: boolean;
  counts: Record<UzumEventStatus, number>;
}

// ---------- Sanab qo'yilgan son (boshlang'ich qoldiq) va undan oldingi hodisalar ----------

/**
 * Uzumdan kelgan, lekin qoldiqqa yozilmagan hodisaning sababi: u sanab qo'yilgan songa (boshlang'ich qoldiq, sanab tuzatish
 * yoki Uzum bilan tenglashtirish) allaqachon kirgan. Bunday sotuvlar qoldiqqa ta'sir qilmaydi, lekin sotuv tarixida
 * (prognoz va ta'minot rejasi uchun) hisobga olinadi.
 */
export const INCLUDED_IN_COUNT_REASON = tr`Sanab qo'yilgan qoldiqqa kirgan — qayta ayirilmaydi`;
/** Eski (import paytidagi) sabab — ma'nosi o'sha. */
export const LEGACY_INCLUDED_REASON = tr`Uzumdan import qilingan qoldiqqa kiritilgan`;

/** Platforma ulanishidan oldingi sotuv: faqat hisobot va prognoz uchun. Bazada shu matn bilan saqlangan va solishtiriladi — nom o'zgarsa ham matnni o'zgartirmang. */
export const PAST_SALE_REASON = tr`Slotbox ulanishidan oldingi sotuv`;

/** Sotuv qoldiqqa yozilmagan, lekin haqiqatda bo'lgan holatlar sabablari (baza so'rovlari ham shundan foydalanadi). */
export const includedReasons = (): string[] => [INCLUDED_IN_COUNT_REASON, LEGACY_INCLUDED_REASON, PAST_SALE_REASON];

/** Uzum bilan tenglashtirish yozuvining belgisi (tarixda ko'rinadi). */
export const RECONCILE_LABEL = tr`Uzum bilan tenglashtirish`;

export function isIncludedInCount(e: Pick<UzumEvent, 'status' | 'reason'>): boolean {
  return e.status === 'ignored' && includedReasons().includes(e.reason ?? '');
}

/**
 * Hodisa qaysi joydagi sanab qo'yilgan songa qarab hal qilinadi: Uzum omboridan sotuv (FBO) — Uzum ombori;
 * qolganlari (FBS sotuv, Uzumga jo'natish, Uzumdan qaytish) — omborim, chunki Uzumdagi farqni tenglashtirish o'zi tuzatadi.
 */
export function decisiveLocation(e: Pick<UzumEvent, 'kind' | 'location'>): 'own' | 'uzum' {
  return e.kind === 'sold' && e.location !== 'own' ? 'uzum' : 'own';
}

export interface CountBaseline {
  /** SKU kuzatila boshlangan kun — birinchi sanab qo'yilgan son (har qanday joyda). */
  first: string | null;
  own: string | null;
  uzum: string | null;
}

/**
 * Har bir joyda oxirgi marta son qachon sanab qo'yilgan (YYYY-MM-DD): sanab tuzatish yozuvlari (boshlang'ich qoldiq,
 * Uzumdan import, Uzum bilan tenglashtirish shular jumlasidan) va `uzumVerified` — Uzum soni ilovadagiga teng chiqqan kun.
 */
export function countBaseline(
  moves: readonly Pick<Movement, 'type' | 'location' | 'countedQuantity' | 'date' | 'voidedAt' | 'sourceLabel'>[],
  uzumVerified: string | null = null,
  /** SKU ilovada paydo bo'lgan kun — undan oldingi hodisalar uning boshlang'ich qoldig'iga kirgan. */
  trackedSince: string | null = null,
): CountBaseline {
  const result: CountBaseline = { first: trackedSince, own: null, uzum: uzumVerified };
  for (const m of moves) {
    if (m.type !== 'adjustment' || m.voidedAt !== null || m.countedQuantity === null) continue;
    if (m.location !== 'own' && m.location !== 'uzum') continue;
    const prev = result[m.location];
    if (prev === null || m.date > prev) result[m.location] = m.date;
    // Tenglashtirish — kuzatuvning boshlanishi emas (u faqat Uzumdagi sonni tuzatadi).
    if (m.sourceLabel === RECONCILE_LABEL) continue;
    if (result.first === null || m.date < result.first) result.first = m.date;
  }
  return result;
}

/**
 * Hodisa sanab qo'yilgan songa kirganmi: SKU kuzatila boshlangan kundan oldin bo'lgan, yoki hal qiluvchi joydagi oxirgi
 * sanashdan oldin bo'lgan. Shu kunning o'zidagisi — kirgan deb olinmaydi (son kun davomida o'zgaradi); Uzumda bunday
 * qolgan farqni tenglashtirish tuzatadi.
 */
export function includedInCount(e: Pick<UzumEvent, 'kind' | 'location' | 'date'>, baseline: CountBaseline): boolean {
  if (baseline.first !== null && e.date < baseline.first) return true;
  const last = baseline[decisiveLocation(e)];
  return last !== null && e.date < last;
}
