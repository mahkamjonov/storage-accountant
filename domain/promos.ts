// Aksiyalar: tugagan aksiyadagi tovarlar keyingisiga avtomatik o'tadi. Ishni Slotbox boti qiladi (timeslot_bot/monitor/promos.py).

import { tr } from './i18n.ts';
import type { Pricing } from './types.ts';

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
  /** Uzumdagi muqovasi. */
  image: string | null;
  /** Takrorlanadigan aksiya ("Haftalik chegirmalar"): hamma davrasida bir xil nom; takrorlanmasa — null. */
  series: string | null;
}

/** Kutayotgan tovar nega o'tmadi. `series` — muammo emas: shu aksiyaning keyingisi hali e'lon qilinmagan. */
export type PromoReason = 'cheap' | 'price' | 'limit' | 'refused' | 'later' | 'loss' | 'stock' | 'series';

/** Tovar shu chegaradan o'tmasa, avtomatik qo'shilmaydi; null — chegara yo'q. */
export interface PromoLimits {
  /** Bitta sotuvdan kamida shuncha so'm qolsin. */
  profit: number | null;
  /** Uzumda sotuvda kamida shuncha dona bo'lsin. */
  stock: number | null;
}

export const PROMO_LOG_KINDS = ['joined', 'blocked', 'on', 'off', 'limits', 'product_on', 'product_off', 'added', 'repriced', 'removed'] as const;
/** Tarix: `joined` va `blocked` — Slotbox o'zi, qolgani — sotuvchi saytda. */
export interface PromoLogEntry {
  id: string;
  kind: (typeof PROMO_LOG_KINDS)[number];
  productId: number | null;
  title: string;
  sale: string;
  price: number | null;
  reason: PromoReason | null;
  detail: string | null;
  at: number;
}

export interface PromoProduct {
  id: number;
  title: string;
  image: string | null;
  /** false — sotuvchi o'zi ko'chiradi. */
  auto: boolean;
  /** Aksiyada · keyingisini kutyapti · sotuvchi o'zi aksiyadan olgan. */
  state: 'in' | 'waiting' | 'left';
  reason: PromoReason | null;
  /** `cheap` — "Uzum so'ragan/hozirgi" narx, `loss` va `stock` — "hozirgi/kerakli", `refused` — Uzumning gapi. */
  detail: string | null;
  /** Oxirgi (yoki hozirgi) aksiyasi. */
  sale: string;
  saleId: number | null;
  /** `reason` qaysi aksiya haqida: shu aksiyaga narxni sotuvchi o'zi qo'yishi mumkin. */
  tried: number | null;
  finish: number;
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
  limits: PromoLimits;
  log: PromoLogEntry[];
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
  /** Uzum shu SKU uchun aytgan eng past narx; aytmasa — aksiyaning umumiy chegarasi. */
  min?: number | null;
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

/** Hamma SKU'ga bir xil narx; Uzum kamroq ruxsat bergan SKU'da — o'shaning eng yuqorisi. */
export function promoSamePrice(skus: Pick<PromoSku, 'id' | 'max'>[], price: number): { prices: Record<number, number>; capped: number } {
  let capped = 0;
  const prices = Object.fromEntries(
    skus.map((s) => {
      const top = s.max ? Math.floor(s.max / PROMO_STEP) * PROMO_STEP : null;
      if (top === null || price <= top) return [s.id, price];
      capped += 1;
      return [s.id, top];
    }),
  );
  return { prices, capped };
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

export type PromoTone = 'ok' | 'wait' | 'problem' | 'off';

/** Tovar holati: qisqa belgi va izohi. */
export function promoStatus(p: PromoProduct, day: (ms: number) => string, sum: (n: number) => string): { tone: PromoTone; label: string; text: string } {
  if (!p.auto) return { tone: 'off', label: tr`Avtomatik emas`, text: tr`Keyingi aksiyaga o'zingiz qo'shasiz` };
  if (p.state === 'left') return { tone: 'off', label: tr`Avtomatik emas`, text: tr`Aksiyadan olib tashlangan` };
  if (p.state === 'in') return { tone: 'ok', label: tr`Aksiyada`, text: tr`«${p.sale}» aksiyasida, ${day(p.finish)}gacha` };
  const text = promoReason(p.reason, p.detail, sum);
  if (text) return { tone: 'problem', label: tr`Qo'shilmadi`, text };
  return { tone: 'wait', label: tr`Kutyapti`, text: p.reason === 'series' ? tr`«${p.sale}» aksiyasining keyingisi e'lon qilinishini kutyapti` : tr`Uzum mos aksiya e'lon qilishini kutyapti` };
}

/** Tovar nega avtomatik qo'shilmadi; muammo bo'lmasa — null. */
export function promoReason(reason: PromoReason | null, detail: string | null, sum: (n: number) => string): string | null {
  const [a, b] = (detail ?? '').split('/').map(Number) as [number, number?];
  const pair = Number.isFinite(a) && Number.isFinite(b);
  switch (reason) {
    case 'cheap':
      return pair ? tr`Uzum ${sum(a)} so'm so'radi, narxingiz ${sum(b!)} so'm. Narxni o'zimiz tushirmadik` : tr`Uzum pastroq narx so'radi. Narxni o'zimiz tushirmadik`;
    case 'price':
      return tr`Oldingi aksiya narxi topilmadi. Bir marta narxini qo'ying, keyin avtomatik o'tadi`;
    case 'loss':
      if (!pair) return tr`Foydasi siz qo'ygan chegaradan kam`;
      return a < 0 ? tr`Har sotuvda ${sum(-a)} so'm zarar bo'lardi` : tr`Har sotuvdan ${sum(a)} so'm qoladi, siz kamida ${sum(b!)} so'm degansiz`;
    case 'stock':
      return pair && a > 0 ? tr`Uzumda ${a} dona qolgan, siz kamida ${b!} dona degansiz` : tr`Uzumda tugagan. Tovar borgach, o'zi qo'shiladi`;
    case 'limit':
      return tr`Aksiyada do'koningiz uchun joy qolmagan`;
    case 'refused':
      return tr`Uzum qabul qilmadi${detail ? `: ${detail}` : ''}`;
    default:
      return null;
  }
}

/** Foyda chegarasi uchun: narxdan sotuvchiga qoladigan ulush va narxga bog'liq bo'lmagan xarajat. Biri noma'lum — null. */
export function promoCost(p: Pick<Pricing, 'cost' | 'commission' | 'logistics'>, taxRate: number | null): { keep: number; fixed: number } | null {
  if (p.cost === null || p.commission === null || p.logistics === null) return null;
  return { keep: Math.round((1 - (p.commission + (taxRate ?? 0)) / 100) * 1e6) / 1e6, fixed: Math.round(p.cost + p.logistics) };
}
