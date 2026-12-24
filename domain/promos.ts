// Aksiyalar: tugagan aksiyadagi tovarlar keyingisiga o'zi o'tadi. Ishni Slotbox boti qiladi (timeslot_bot/monitor/promos.py).

export const DEFAULT_MAX_DISCOUNT = 10;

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
export type PromoReason = 'cheap' | 'loss' | 'limit' | 'refused' | 'later';

export interface PromoProduct {
  id: number;
  title: string;
  image: string | null;
  /** false — sotuvchi o'zi ko'chiradi. */
  auto: boolean;
  /** Aksiyada · keyingisini kutyapti · sotuvchi o'zi aksiyadan olgan. */
  state: 'in' | 'waiting' | 'left';
  reason: PromoReason | null;
  /** `cheap` — so'ralgan chegirma (%), `loss` — bir donada yetmaydigan so'm, `refused` — Uzumning gapi. */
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
  /** Tovar joriy narxidan ko'pi bilan shuncha foiz arzonlashadi. */
  maxDiscount: number;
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
export function promoStatus(p: PromoProduct, maxDiscount: number, day: (ms: number) => string, sum: (n: number) => string): { text: string; problem: boolean } {
  if (!p.auto) return { text: "O'zingiz ko'chirasiz", problem: false };
  if (p.state === 'in') return { text: `«${p.sale}» aksiyasida, ${day(p.finish)}gacha`, problem: false };
  if (p.state === 'left') return { text: "Uzumda aksiyadan olingan, shuning uchun o'tkazilmaydi", problem: false };
  switch (p.reason) {
    case 'cheap':
      return { text: `Aksiya ${p.detail}% chegirma so'radi, chegarangiz ${maxDiscount}%`, problem: true };
    case 'loss':
      return { text: `Aksiya narxida bir donada tannarxdan ${sum(Number(p.detail))} so'm kam qoladi`, problem: true };
    case 'limit':
      return { text: "Aksiyada do'koningiz uchun joy qolmagan", problem: true };
    case 'refused':
      return { text: `Uzum qabul qilmadi${p.detail ? `: ${p.detail}` : ''}`, problem: true };
    default:
      return { text: 'Mos aksiya kutilmoqda', problem: false };
  }
}
