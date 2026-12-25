// Aksiyalar: tugagan aksiyadagi tovarlar keyingisiga avtomatik o'tadi. Ishni Slotbox boti qiladi (timeslot_bot/monitor/promos.py).

import { tr } from './i18n.ts';
export interface Promo {
  id: number;
  title: string;
  /** ms */
  start: number;
  finish: number;
  /** Do'konning shu aksiyadagi tovarlari. */
  involved: number;
  /** Uzum mos deb topgan, hali qo'shilmaganlari. */
  suitable: number;
}

/** Kutayotgan tovar nega o'tmadi. */
export type PromoReason = 'cheap' | 'price' | 'limit' | 'refused' | 'later';

export interface PromoProduct {
  id: number;
  title: string;
  image: string | null;
  /** false — sotuvchi o'zi ko'chiradi. */
  auto: boolean;
  /** Aksiyada · keyingisini kutyapti · sotuvchi o'zi aksiyadan olgan. */
  state: 'in' | 'waiting' | 'left';
  reason: PromoReason | null;
  /** `cheap` — "Uzum so'ragan/hozirgi" narx, `refused` — Uzumning gapi. */
  detail: string | null;
  /** Oxirgi (yoki hozirgi) aksiyasi. */
  sale: string;
  saleId: number | null;
  /** `reason` qaysi aksiya haqida: shu aksiyaga narxni sotuvchi o'zi qo'yishi mumkin. */
  tried: number | null;
  finish: number;
}

export interface PromoMove {
  id: number;
  productId: number;
  title: string;
  sale: string;
  price: number;
  at: number;
}

export interface ShopPromos {
  shopId: string;
  connected: boolean;
  /** Uzumdagi aksiyalar o'qilmadi: rol yetmaydi yoki aloqa yo'q. */
  problem: 'forbidden' | 'unavailable' | null;
  enabled: boolean;
  /** Oxirgi tekshiruv (ms); null — hali tekshirilmagan. */
  checked: number | null;
  sales: Promo[];
  products: PromoProduct[];
  moves: PromoMove[];
}

export interface PromoSku {
  id: number;
  /** "Qora · L"; bitta SKU bo'lsa — bo'sh. */
  name: string;
  image: string | null;
  /** Aksiyasiz narxi. */
  price: number | null;
  /** Shu aksiyadagi narxi; hali aksiyada bo'lmasa — null. */
  salePrice: number | null;
  /** Uzum shu aksiyaga ruxsat bergan eng yuqori narx. */
  max: number | null;
  /** Oldingi aksiyadagi narxi. */
  kept: number | null;
}

export interface PromoItem {
  id: number;
  title: string;
  image: string | null;
  /** Mos tovarlarda bo'sh: SKU'lari tanlanganda olinadi. */
  skus: PromoSku[];
}

/** Bitta aksiya ichi: undagi tovarlar yoki qo'shsa bo'ladiganlari. */
export interface PromoSale extends Promo {
  minPrice: number;
  /** Do'kondan eng ko'pi bilan shuncha tovar; null — chegara yo'q. */
  maxProducts: number | null;
  /** false — Uzum aksiyani hozir yoqyapti yoki tugatyapti, tovarga tegib bo'lmaydi. */
  editable: boolean;
  products: PromoItem[];
  more: boolean;
}

/** Uzum aksiyada faqat 0 bilan tugaydigan narxni qabul qiladi. */
export const PROMO_STEP = 10;

/** Aksiya narxi yaroqlimi; null — yaroqli. */
export function promoPriceIssue(price: number, min: number, max: number | null): 'empty' | 'low' | 'high' | 'step' | null {
  if (!price) return 'empty';
  if (max && price > max) return 'high';
  if (price < min) return 'low';
  return price % PROMO_STEP ? 'step' : null;
}

/** Yangi tovarga taklif: oldingi aksiyadagi narxi, bo'lmasa Uzum ruxsat bergan eng yuqorisi. */
export function promoStartPrice(s: Pick<PromoSku, 'salePrice' | 'kept' | 'max' | 'price'>): number {
  if (s.salePrice) return s.salePrice;
  const top = Math.floor((s.max ?? s.price ?? 0) / PROMO_STEP) * PROMO_STEP;
  return s.kept && s.kept <= top ? s.kept : top;
}

export interface PromosOverview {
  shops: ShopPromos[];
  phone: string | null;
}

/** Tovar holati bir gap bilan. */
export function promoStatus(p: PromoProduct, day: (ms: number) => string, sum: (n: number) => string): { text: string; problem: boolean } {
  if (!p.auto) return { text: tr`O'zingiz ko'chirasiz`, problem: false };
  if (p.state === 'in') return { text: tr`«${p.sale}» aksiyasida, ${day(p.finish)}gacha`, problem: false };
  if (p.state === 'left') return { text: tr`Aksiyadan olingan, shuning uchun o'tkazilmaydi`, problem: false };
  switch (p.reason) {
    case 'cheap': {
      const [asked = 0, now = 0] = (p.detail ?? '').split('/').map(Number);
      if (!(asked > 0 && now > 0)) return { text: tr`Uzum pastroq narx so'radi. Narxni o'zimiz tushirmadik`, problem: true };
      return { text: tr`Uzum ${sum(asked)} so'm so'radi, narxingiz ${sum(now)} so'm. Narxni o'zimiz tushirmadik`, problem: true };
    }
    case 'price':
      return { text: tr`Oldingi aksiya narxi topilmadi. Bir marta narxini qo'ying, keyin avtomatik o'tadi`, problem: true };
    case 'limit':
      return { text: tr`Aksiyada do'koningiz uchun joy qolmagan`, problem: true };
    case 'refused':
      return { text: tr`Uzum qabul qilmadi${p.detail ? `: ${p.detail}` : ''}`, problem: true };
    default:
      return { text: tr`Mos aksiya kutilmoqda`, problem: false };
  }
}
