// Aksiyalar: tugagan aksiyadagi tovarlar keyingisiga o'zi o'tadi. Ishni Slotbox boti qiladi (timeslot_bot/monitor/promos.py).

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

export interface PromosOverview {
  shops: ShopPromos[];
  phone: string | null;
}

/** Tovar holati bir gap bilan. */
export function promoStatus(p: PromoProduct, day: (ms: number) => string, sum: (n: number) => string): { text: string; problem: boolean } {
  if (!p.auto) return { text: tr`O'zingiz ko'chirasiz`, problem: false };
  if (p.state === 'in') return { text: tr`«${p.sale}» aksiyasida, ${day(p.finish)}gacha`, problem: false };
  if (p.state === 'left') return { text: tr`Uzumda aksiyadan olingan, shuning uchun o'tkazilmaydi`, problem: false };
  switch (p.reason) {
    case 'cheap': {
      const [asked = 0, now = 0] = (p.detail ?? '').split('/').map(Number);
      return { text: tr`Uzum ${sum(asked)} so'm so'radi, narxingiz ${sum(now)} so'm. Narxni o'zimiz tushirmadik`, problem: true };
    }
    case 'price':
      return { text: tr`Oldingi aksiya narxi topilmadi. Bir marta Uzumda o'zingiz qo'shing, keyin o'zi o'tadi`, problem: true };
    case 'limit':
      return { text: tr`Aksiyada do'koningiz uchun joy qolmagan`, problem: true };
    case 'refused':
      return { text: tr`Uzum qabul qilmadi${p.detail ? `: ${p.detail}` : ''}`, problem: true };
    default:
      return { text: tr`Mos aksiya kutilmoqda`, problem: false };
  }
}
