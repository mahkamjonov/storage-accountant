// Yo'qolgan tovarlar — sof funksiyalar. Uzum qabul qilgan har bir dona hozir qayerdadir bo'lishi kerak: sotilgan, xaridorga
// ketyapti, sotuvchiga qaytgan, brak yoki sotuvda. Hech qayerda yo'g'i — "topilmadi".
// Shubhali holatda kamroq aytiladi: noaniq dona yo'qolgan deb hisoblanmaydi.

/**
 * fbo — Uzum omboridagi tovar; fbs — sotuvchi o'z omboridan jo'natgan, xaridor qaytargan, lekin sotuvchiga berilmagan tovar.
 */
export type LostScheme = 'fbo' | 'fbs';

/** Bitta SKU bo'yicha Uzumning o'z sonlari (butun davr). FBO va FBS alohida hisoblanadi. */
export interface LostBalance {
  /** FBO: nakladnoylar bo'yicha Uzum qabul qilgan. FBS: xaridor qaytargan, ya'ni Uzum sizga berishi kerak. */
  accepted: number;
  /** Uzum omboridan sotilgan, xaridorga ketayotganlari bilan (Uzumning o'z soni). FBS'da 0. */
  sold: number;
  /** Yaqinda xaridordan qaytgan: hali yetib kelmagan bo'lishi mumkin. */
  way: number;
  /** Sotuvchiga qaytarilgan. */
  returned: number;
  defected: number;
  /** Hozir sotuvda. */
  active: number;
  /** Shu mahsulotning boshqa SKU'sida hujjatdagidan ortiq chiqqan: Uzum almashtirib yozgan, yo'qolgan emas. */
  mixed: number;
}

export function lostUnits(b: LostBalance): number {
  return Math.max(0, b.accepted - b.sold - b.way - b.returned - b.defected - b.active - b.mixed);
}

/** Yo'qolgan donalar: [eng erta mumkin bo'lgan kun, nechta], eskidan yangiga. */
export type LostSince = [day: string, units: number][];

/**
 * Uzum yo'qolgan kunni aytmaydi, lekin hujjatlardan "bu kundan oldin yo'qolmagan" degan chegara chiqadi: bir kuni Uzumda
 * hujjat bo'yicha 3 dona qolgan bo'lsa, shu kungacha 3 tadan ortiq yo'qolgan bo'lishi mumkin emas, qolgani keyin yo'qolgan.
 * `net` — kunlik o'zgarish (qabul − sotuv − qaytarish), `now` — hujjat bo'yicha hozir Uzumda bo'lishi kerak bo'lgan son.
 */
export function lostSince(lost: number, now: number, net: Record<string, number>, bounds: { today: string; first: string; horizon?: string }): LostSince {
  const out: LostSince = [];
  let left = lost;
  let stock = now;
  let later = bounds.today;
  for (const day of Object.keys(net).filter((d) => !bounds.horizon || d >= bounds.horizon).sort().reverse()) {
    if (left <= 0) break;
    const possible = Math.max(0, stock);
    if (possible < left) {
      out.unshift([later, left - possible]);
      left = possible;
    }
    stock -= net[day]!;
    later = day;
  }
  if (left > 0) out.unshift([bounds.first, left]);
  return mergeSince(out);
}

const mergeSince = (list: LostSince): LostSince => {
  const out: LostSince = [];
  for (const [day, n] of list) {
    const last = out.at(-1);
    if (last && last[0] === day) last[1] += n;
    else out.push([day, n]);
  }
  return out;
};

/** Avvalgi hisobda bo'lmagan donalar o'sha hisobdan keyin yo'qolgan; avval aniqlangan chegara ham yo'qolib ketmaydi. */
export function refineSince(since: LostSince, before: { at: string; known: number; since: LostSince }): LostSince {
  const old = before.since.flatMap(([d, n]) => Array<string>(n).fill(d));
  let i = 0;
  let max = '';
  const days = since.flatMap(([d, n]) => Array<string>(n).fill(d)).map((d) => {
    const floor = i < old.length ? old[i]! : i >= before.known ? before.at : '';
    i += 1;
    max = [d, floor, max].sort().at(-1)!;
    return max;
  });
  return mergeSince(days.map((d) => [d, 1]));
}

/** Shu kundan oldin yo'qolmagani aniq bo'lgan donalar. */
export const lostFrom = (since: LostSince, from: string | null): number => since.reduce((n, [d, k]) => (from === null || d >= from ? n + k : n), 0);

/** Xato almashtirib yozilgan donalar: bitta mahsulotning bir SKU'sida ortiqcha chiqsa, boshqasidagi kamomaddan ayiriladi. */
export function spreadSurplus<T extends LostBalance & { productId: number }>(rows: T[]): T[] {
  const surplus = new Map<number, number>();
  for (const r of rows) {
    const diff = r.accepted - r.sold - r.returned - r.defected - r.active;
    // Umuman qabul qilinmagan SKU — hujjati o'qilmagan, "ortiqcha" emas.
    if (r.accepted > 0 && diff < 0) surplus.set(r.productId, (surplus.get(r.productId) ?? 0) - diff);
  }
  for (const r of [...rows].sort((a, b) => lostUnits(b) - lostUnits(a))) {
    const n = Math.min(surplus.get(r.productId) ?? 0, lostUnits(r));
    if (n <= 0) continue;
    r.mixed += n;
    surplus.set(r.productId, surplus.get(r.productId)! - n);
  }
  return rows;
}

/** Kompensatsiya narxi nimadan olingan: 30 yoki 90 kunlik o'rtacha, oxirgi sotuv, kabinetdagi hozirgi narx yoki sotuvchi o'zi yozgani. */
export type LostPriceFrom = '30' | '90' | 'last' | 'current' | 'own';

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
  /** Da'vo qaysi kuni yuborilgan (YYYY-MM-DD); bir necha marta bo'lsa — birinchisi. Eski belgilarda yo'q. */
  sentAt?: string;
  /** Ariza fayli yuklab olingan, lekin yuborilgani hali aytilmagan: qachon (ISO, bitta faylda hammasiniki bir xil) va nechta dona. */
  file?: { at: string; units: number };
}

/** Yuklab olingan ariza haqida shuncha kun so'raladi. */
export const FILE_ASK_DAYS = 30;

export type LostState = 'open' | 'sent' | 'done';

/** Yo'qolgan son uchga bo'linadi; belgilar undan oshmaydi (Uzum tovarni topsa, son o'zi kamayadi). */
export function splitLost(lost: number, claim: LostClaim | undefined): Record<LostState, number> {
  const done = Math.min(lost, claim?.done ?? 0);
  const sent = Math.min(lost - done, claim?.sent ?? 0);
  return { open: lost - done - sent, sent, done };
}

export interface LostSku extends LostBalance {
  skuId: number;
  scheme: LostScheme;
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
  since: LostSince;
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
