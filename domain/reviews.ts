// Sharhlarga avtojavob: Slotbox botidagi xizmatning o'zi, sozlamalari ham bitta.

export const RATINGS = [5, 4, 3, 2, 1] as const;
export type Rating = (typeof RATINGS)[number];
export type ReplyLang = 'uz' | 'ru';
export const MAX_REPLY = 500;

export interface RatingReply {
  enabled: boolean;
  texts: Record<ReplyLang, string>;
  standard: Record<ReplyLang, string>;
}

export interface ShopReviews {
  shopId: string;
  /** Slotbox bu do'konda xodim. Bo'lmasa qolgan maydonlar bo'sh. */
  connected: boolean;
  enabled: boolean;
  /** Uzum javob yozishga ruxsat bermadi: Slotbox xodimining roli «Menejer» emas. */
  forbidden: boolean;
  /** Shu vaqtgacha to'langan (ms). */
  paidUntil: number | null;
  /** Do'kon obunada: avtojavob uchun alohida to'lanmaydi. */
  package: boolean;
  /** Shu paytgacha yozilgan javoblar. */
  replied: number;
  ratings: Record<Rating, RatingReply> | null;
}

export interface ReviewsOverview {
  shops: ShopReviews[];
  /** Slotbox xodimining telefon raqami (kabinetga qo'shish uchun). */
  phone: string | null;
  /** Bitta do'kon uchun bir oylik narx; 0 — bepul. */
  price: number;
  balance: number;
  /** Necha daqiqada bir tekshiriladi. */
  every: number;
  /** Botda balansni to'ldirish oynasi. */
  topUpUrl: string | null;
}

export interface WaitingReview {
  id: number;
  rating: Rating;
  text: string;
  /** ms */
  created: number | null;
  image: string | null;
  product: string | null;
}
