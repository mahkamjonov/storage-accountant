// Ilovaning asosiy tushunchalari. Bu fayl na bazaga, na serverga, na brauzerga bog'liq.

/** Qoldiq joyi: sotuvchining o'z ombori yoki Uzum ombori. */
export type Location = 'own' | 'uzum';

/**
 * Harakat turlari:
 * - received     — yetkazib beruvchidan mahsulot keldi (omborim +)
 * - to_uzum      — Uzumga jo'natildi (omborim −, Uzum +)
 * - sold         — Uzumda sotildi (Uzum −)
 * - returned     — Uzumdan qaytdi (omborim +, Uzum −)
 * - written_off  — brak / yo'qolgan (tanlangan joydan −)
 * - adjustment   — sanab tuzatish (tanlangan joyda farq + yoki −)
 * - transfer     — eski: omborlar orasida ko'chirish (funksiya olib tashlangan; jami qoldiqqa ta'sir qilmaydi, faqat tarixda)
 */
export type MovementType = 'received' | 'to_uzum' | 'sold' | 'returned' | 'written_off' | 'adjustment' | 'transfer';

export const MOVEMENT_TYPES: readonly MovementType[] = [
  'received',
  'to_uzum',
  'sold',
  'returned',
  'written_off',
  'adjustment',
  'transfer',
];

/** Faqat sanab tuzatish uchun: farq qaysi tomonga. */
export type Direction = 'increase' | 'decrease';

/** Do'kon. Har bir do'konning hisobi (kartochkalar, qoldiq, tarix) alohida. */
export interface Shop {
  id: string;
  name: string;
  /** Uzumdagi do'kon (shopId), bog'langan bo'lsa. */
  uzumShopId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopWithStats extends Shop {
  productCount: number;
  /** Obunaga sig'magan: ma'lumoti turibdi, lekin ochilmaydi. */
  locked?: boolean;
}

/** Mahsulot kartochkasi (Uzumdagi kabi): umumiy nom, ichida variantlar. */
export interface Product {
  id: string;
  shopId: string;
  name: string;
  /** Har bir variant qoldig'i shu songa teng yoki kam bo'lsa — "tugab qolmoqda". */
  lowStockThreshold: number;
  archived: boolean;
  /** Uzumdagi kartochka (productId), bog'langan bo'lsa. */
  uzumProductId: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Variantning bitta xususiyati, masalan { name: "Rang", value: "Qora" }. */
export interface Attribute {
  name: string;
  value: string;
}

/** Variant (SKU): kartochka ichidagi aniq rang/o'lcham. Qoldiq variant bo'yicha yuritiladi. */
export interface Variant {
  id: string;
  productId: string;
  /** Sotuvchi artikuli. Uzumdagi artikul bilan bir xil bo'lsa, avtomatik bog'lanadi. */
  code: string | null;
  attributes: Attribute[];
  archived: boolean;
  /** Uzumdagi SKU (skuId), bog'langan bo'lsa. */
  uzumSkuId: number | null;
  /** Tannarx — bitta dona sotuvchiga necha so'mga tushadi (qo'lda kiritiladi). */
  costPrice: number | null;
  /** Sotuv narxi, so'm (qo'lda; bo'lmasa — Uzumdagi narx). */
  salePrice: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Harakat qayerdan kelgan: qo'lda kiritilgan yoki Uzumdan avtomatik. */
export type MovementSource = 'manual' | 'uzum';

/** Uzumdan tashqari sotuv qayerda bo'lgan. */
export const SALE_CHANNELS = ['instagram', 'telegram', 'market', 'friend', 'other'] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];

export interface Movement {
  id: string;
  variantId: string;
  type: MovementType;
  /** Doim musbat butun son. */
  quantity: number;
  /** Faqat written_off va adjustment uchun. */
  location: Location | null;
  /** Faqat adjustment uchun. */
  direction: Direction | null;
  /** Faqat adjustment uchun: sotuvchi sanagan haqiqiy son (tarixda ko'rsatish uchun). */
  countedQuantity: number | null;
  note: string | null;
  /** Harakat sanasi, YYYY-MM-DD. */
  date: string;
  /** Yozuv yaratilgan vaqt, ISO. */
  createdAt: string;
  /** Bekor qilingan vaqt, ISO. null — amalda. */
  voidedAt: string | null;
  source: MovementSource;
  /** Uzumdagi hujjat, masalan "Nakladnoy №1234". */
  sourceLabel: string | null;
  /** Eski (olib tashlangan bir nechta ombor funksiyasi) — bazada saqlanadi, hisobda ishlatilmaydi. */
  warehouseId: string | null;
  toWarehouseId: string | null;
  /** Faqat Uzumdan tashqari sotuvda: qayerda va 1 donasi necha so'mdan. */
  channel: SaleChannel | null;
  price: number | null;
}

export interface Stock {
  own: number;
  uzum: number;
  total: number;
}

/** Qoldiqqa ta'sir qiladigan maydonlar. */
export type MovementEffectInput = Pick<Movement, 'type' | 'quantity' | 'location' | 'direction'>;

/** Narx va foyda (bitta dona uchun, so'm). */
export interface Pricing {
  /** Tannarx: sotuvchi kiritgani, bo'lmasa — Uzumdagisi. */
  cost: number | null;
  /** Tannarx qayerdan: sotuvchi o'zi kiritgan yoki hozircha Uzumdan (xato bo'lishi mumkin). */
  costSource: 'own' | 'uzum' | null;
  /** Sotuv narxi (qo'lda kiritilgan yoki Uzumdagi). */
  price: number | null;
  /** Narx qayerdan: qo'lda yoki Uzumdan. */
  priceSource: 'manual' | 'uzum' | null;
  /** Uzum komissiyasi, foiz (Uzum bergan bo'lsa). */
  commission: number | null;
  /** 1 dona uchun Uzum oladigan yetkazish haqi, so'm (haqiqiy sotuvlardan). null — noma'lum. Uzumga ulanmagan SKU'da — 0. */
  logistics: number | null;
  /** Yetkazish haqi qayerdan olingan: shu SKU'ning 30 kunlik sotuvlari, undan oldingi sotuvi yoki shu mahsulotning boshqa SKU'lari. */
  logisticsFrom: 'recent' | 'earlier' | 'siblings' | null;
  /** Oxirgi 30 kunda Uzumda sotilgani: haqiqiy summalar. null — Uzum ma'lumoti yo'q. */
  recent: RecentSales | null;
}

export interface RecentSales {
  /** Shundan komissiya va logistikasi alohida ma'lum dona: o'rtacha haq shulardan olinadi. */
  feeUnits: number;
  /** Summasi ma'lum bo'lgan sotilgan dona. */
  units: number;
  revenue: number;
  /** Komissiya va yetkazishdan keyin sotuvchiga tegadigani. */
  payout: number;
  /** Uzum ushlaganining bo'linishi. Ba'zi sotuvda bo'linishi noma'lum bo'lsa, ular yig'indisi revenue − payout dan kam. */
  commission: number;
  logistics: number;
  /** Sotilgan, lekin summasi hali yig'ilmagan dona. */
  unknown: number;
}

/** "Qachon tugaydi" prognozi (domain/forecast.ts). */
export interface Forecast {
  /** Davrdagi sotuv, dona. */
  sold: number;
  /** Davr uzunligi, kun (7–30). */
  days: number;
  /** O'rtacha kunlik sotuv. */
  perDay: number;
  /** Jami qoldiq (omborim + Uzum) necha kunga yetadi. null — davrda sotilmagan. */
  daysLeft: number | null;
  /** Uzumda sotuvdagisi necha kunga yetadi. null — davrda sotilmagan. */
  uzumDaysLeft: number | null;
}

export interface VariantWithStock extends Variant {
  stock: Stock;
  /** Qoldiq "tugab qolmoqda" chegarasidan oshmaydi. */
  low: boolean;
  /** Oxirgi harakat vaqti — tez-tez ishlatiladiganlarni yuqoriga chiqarish uchun. */
  lastMovementAt: string | null;
  /** Uzum ma'lumoti bo'yicha Uzum omboridagi son (oxirgi yangilashda). */
  uzumReported: number | null;
  /**
   * Yetkazishda: Uzumga jo'natilgan (nakladnoy yozilgan), lekin hali sotuvga chiqmagan son.
   * `stock.uzum` ichiga kiradi; sotuvdagisi = stock.uzum - transit.
   */
  transit: number;
  /** Uzum hali qabul qilmagan nakladnoylardagi to'liq son — omborimda qoldiq kiritilmagani uchun hali yozilmagan bo'lsa ham. */
  incoming: number;
  /** SKU'ning Uzumdagi rasmi (bo'lmasa — kartochka rasmi). */
  image: string | null;
  /** Sotuv tezligi va qachon tugashi. */
  forecast: Forecast;
  pricing: Pricing;
  /** Uzumdagi shtrix-kod (bog'langan bo'lsa) — nakladnoy ro'yxati uchun. */
  barcode: string | null;
}

/** Kartochka, uning variantlari va hisoblangan qoldig'i (API javobi). */
export interface ProductWithStock extends Product {
  variants: VariantWithStock[];
  /** Barcha variantlar yig'indisi. */
  stock: Stock;
  /** Kamida bitta variant tugab qolmoqda. */
  low: boolean;
  lastMovementAt: string | null;
  /** Uzumdagi asosiy rasm (kichik o'lchamda); Uzumga bog'lanmagan bo'lsa — null. */
  image: string | null;
  /** Variantlardagi "Yetkazishda" yig'indisi. */
  transit: number;
  /** Kunlik sotuv — SKU'lar yig'indisi; "qachon tugaydi" — eng tez tugaydigan SKU bo'yicha. */
  forecast: Forecast;
}
