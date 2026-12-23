// Yo'qolgan tovarlar — sof funksiyalar. Uzum qabul qilgan har bir dona hozir qayerdadir bo'lishi kerak: sotilgan, xaridorga
// ketyapti, sotuvchiga qaytgan, brak yoki sotuvda. Hech qayerda yo'g'i — "topilmadi".
// Shubhali holatda kamroq aytiladi: noaniq dona yo'qolgan deb hisoblanmaydi.

/** Bitta SKU bo'yicha Uzumning o'z sonlari (butun davr, faqat Uzum ombori — FBS kirmaydi). */
export interface LostBalance {
  /** Nakladnoylar bo'yicha Uzum qabul qilgan. */
  accepted: number;
  /** Uzum omboridan sotilgan. */
  sold: number;
  /** Hali xaridorga berilmagan buyurtmalar va yaqinda qaytgan (omborga yetib kelmagan bo'lishi mumkin) tovar. */
  way: number;
  /** Sotuvchiga qaytarilgan. */
  returned: number;
  defected: number;
  /** Hozir sotuvda. */
  active: number;
}

export function lostUnits(b: LostBalance): number {
  return Math.max(0, b.accepted - b.sold - b.way - b.returned - b.defected - b.active);
}

/** Kompensatsiya narxi nimadan olingan: 30 yoki 90 kunlik o'rtacha, oxirgi sotuv, kabinetdagi hozirgi narx. */
export type LostPriceFrom = '30' | '90' | 'last' | 'current';

export interface LostPrice {
  /** 1 dona uchun, so'm. */
  unit: number;
  from: LostPriceFrom;
}

/** Sotuv qatori: sana (ms), son, butun qator summasi va Uzum komissiyasi. */
export interface PricedSale {
  at: number;
  units: number;
  revenue: number;
  commission: number;
}

/** Narx yig'indisi — sotuvlar sahifalab o'qiladi, hammasini saqlash shart emas. */
export interface PriceSums {
  units30: number;
  net30: number;
  units90: number;
  net90: number;
  lastAt: number;
  lastUnit: number;
}

const DAY = 86_400_000;

export function addSale(sums: PriceSums | undefined, sale: PricedSale, now: number): PriceSums {
  const s = sums ?? { units30: 0, net30: 0, units90: 0, net90: 0, lastAt: 0, lastUnit: 0 };
  if (sale.units <= 0 || sale.revenue <= 0) return s;
  const net = sale.revenue - sale.commission;
  const age = now - sale.at;
  if (age <= 30 * DAY) {
    s.units30 += sale.units;
    s.net30 += net;
  }
  if (age <= 90 * DAY) {
    s.units90 += sale.units;
    s.net90 += net;
  }
  if (sale.at > s.lastAt) {
    s.lastAt = sale.at;
    s.lastUnit = net / sale.units;
  }
  return s;
}

/**
 * Uzum qoidasi: kompensatsiya = haqiqiy narx − Uzum komissiyasi (logistika ayirilmaydi). Haqiqiy narx — oxirgi 30 kundagi
 * o'rtacha sotuv narxi; bo'lmasa 90 kundagi; bo'lmasa oxirgi sotuv; hech sotilmagan bo'lsa — kabinetdagi hozirgi narx.
 * Hech biri ma'lum bo'lmasa — null (taxmin qilinmaydi).
 */
export function compensation(sums: PriceSums | undefined, current: { price: number | null; commission: number | null }): LostPrice | null {
  if (sums && sums.units30 > 0) return { unit: Math.round(sums.net30 / sums.units30), from: '30' };
  if (sums && sums.units90 > 0) return { unit: Math.round(sums.net90 / sums.units90), from: '90' };
  if (sums && sums.lastAt > 0) return { unit: Math.round(sums.lastUnit), from: 'last' };
  if (current.price === null || current.commission === null) return null;
  return { unit: Math.round(current.price * (1 - current.commission / 100)), from: 'current' };
}

/** Uzum bundan kam summaga da'vo qabul qilmaydi, so'm (shartnoma bekor qilinayotgan bo'lmasa). */
export const MIN_CLAIM = 500_000;

/** Sotuvchi belgilagani: nechta dona bo'yicha da'vo yuborilgan va nechtasi hal bo'lgan (to'langan yoki topilgan). */
export interface LostClaim {
  sent: number;
  done: number;
}

export type LostState = 'open' | 'sent' | 'done';

/** Yo'qolgan son uchga bo'linadi; belgilar undan oshmaydi (Uzum tovarni topsa, son o'zi kamayadi). */
export function splitLost(lost: number, claim: LostClaim | undefined): Record<LostState, number> {
  const done = Math.min(lost, claim?.done ?? 0);
  const sent = Math.min(lost - done, claim?.sent ?? 0);
  return { open: lost - done - sent, sent, done };
}

export interface LostSku extends LostBalance {
  skuId: number;
  shopId: string;
  uzumProductId: number;
  productName: string;
  /** Xususiyatlari: "Oq · 300 sm"; bo'lmasa — SKU kodi. */
  label: string;
  /** Uzum kabinetidagi to'liq SKU kodi. */
  code: string;
  barcode: string | null;
  image: string | null;
  lost: number;
  price: LostPrice | null;
  claim: LostClaim;
}

/** Uzum jo'natilgandan kam qabul qilgan nakladnoy. */
export interface ShortInvoice {
  id: number;
  number: string;
  shopId: string;
  /** YYYY-MM-DD */
  date: string;
  sent: number;
  accepted: number;
}

export interface LostReport {
  /** Uzumga ulangan do'kon bormi. */
  linked: boolean;
  /** Qachon hisoblangan (eng eskisi); null — hali hisoblanmagan. */
  at: string | null;
  skus: LostSku[];
  /** Oxirgi 12 oy, yangidan eskiga. */
  short: ShortInvoice[];
}
