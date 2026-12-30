// Obunalar: narxi, tarkibi va muddati. Sotuvdagi paketlar botda turadi (timeslot_bot/plans.py) va admin sahifasida o'zgaradi;
// sayt ularni botdan olib eslab qoladi. Bu yerdagi DEFAULT_PACKAGES — bot hali aytmagan paytdagi boshlang'ich sonlar.
// Sotib olishda sayt odam ko'rgan narxni yuboradi, bot o'zinikiga to'g'ri kelmasa rad etadi.
import { tr } from './i18n.ts';

export const TARIFF_IDS = ['start', 'pro', 'biznes'] as const;
export type TariffId = (typeof TARIFF_IDS)[number];

/** Paketda yopib qo'ysa bo'ladigan sahifalar. Ombor va Taymslotlar doim ochiq ("Yo'qolgan tovarlar" — `lost`). */
export const TARIFF_PAGES = ['taminot', 'narx', 'hisobotlar', 'tolovlar', 'sharhlar', 'aksiyalar'] as const;
export type TariffPage = (typeof TARIFF_PAGES)[number];
export const TARIFF_PAGE_NAME: Record<TariffPage, string> = {
  taminot: tr`Ta'minlashlar`, narx: tr`Haqiqiy tannarx`, hisobotlar: tr`Moliya va Tovarlar tahlili`, tolovlar: tr`To'lovlar kalendari`, sharhlar: tr`Sharhlar`, aksiyalar: tr`Aksiyalar`,
};

export interface TariffPlan {
  /** Bir oylik, so'm. 0 — bepul (faqat Start). */
  price: number;
  shops: number;
  /** Har oy shuncha taymslot narxning ichida. */
  slots: number;
  /** Undan keyingi har bir taymslot, so'm. */
  slotPrice: number;
  /** Xodimlar soni; null — cheklanmagan. */
  staff: number | null;
  /** Aksiyaga avtomatik qo'shish. */
  promos: boolean;
  /** Avtojavob hamma do'konda narxning ichida. */
  replies: boolean;
  /** "Yo'qolgan tovarlar" sahifasi. */
  lost: boolean;
  /** Bu paketda yopiq sahifalar. */
  closed: TariffPage[];
  /** Bepul sinov, kun; 0 — yo'q. Bepul paketda ma'nosi yo'q. */
  trialDays: number;
}

export interface Packages {
  plans: Record<TariffId, TariffPlan>;
  /** Obunasida avtojavob yo'q odamga: bir do'konga bir oy, so'm. */
  repliesPrice: number;
  /** Birdan olinsa necha foiz arzon: 3 va 12 oy. */
  off: { 3: number; 12: number };
  /** Obunani olgach shuncha kun ichida qaytarsa bo'ladi; 0 — qaytarilmaydi. */
  refundDays: number;
}

const PLANS: Record<TariffId, TariffPlan> = {
  start: { price: 0, shops: 1, slots: 0, slotPrice: 25_000, staff: 0, promos: false, replies: false, lost: false, closed: [], trialDays: 0 },
  pro: { price: 149_000, shops: 3, slots: 4, slotPrice: 20_000, staff: 1, promos: true, replies: true, lost: false, closed: [], trialDays: 7 },
  biznes: { price: 299_000, shops: 10, slots: 10, slotPrice: 20_000, staff: null, promos: true, replies: true, lost: true, closed: [], trialDays: 0 },
};
export const DEFAULT_PACKAGES: Packages = { plans: PLANS, repliesPrice: 25_000, off: { 3: 10, 12: 20 }, refundDays: 0 };

export const TARIFF_NAME: Record<TariffId, string> = { start: tr`Start`, pro: tr`Pro`, biznes: tr`Biznes` };

/** Necha oyga birdan olinadi. */
export const TERM_MONTHS = [1, 3, 12] as const;
export type Months = (typeof TERM_MONTHS)[number];

/** Shuncha oyga olinsa necha foiz arzon. */
export const offFor = (p: Packages, months: Months) => (months === 1 ? 0 : p.off[months]);

export function tariffPrice(p: Packages, id: TariffId, months: Months): number {
  return Math.floor((p.plans[id].price * months * (100 - offFor(p, months))) / 100);
}

export const MAX_SUM = 100_000_000;

/** Admin yozgan paketlardagi xatolar, "pro.price" ko'rinishidagi maydon bo'yicha. Bot ham shu qoidalarni tekshiradi (`plans._apply`). */
export function packageErrors(p: Packages): Record<string, string> {
  const errors: Record<string, string> = {};
  const check = (key: string, n: number | null, low: number, high: number) => {
    if (n === null || !Number.isSafeInteger(n) || n < low || n > high) errors[key] = high === MAX_SUM ? tr`Summani so'mda yozing` : tr`${low} dan ${high} gacha son yozing`;
  };
  const { start, pro, biznes } = p.plans;
  check('start.slotPrice', start.slotPrice, 0, MAX_SUM);
  check('repliesPrice', p.repliesPrice, 0, MAX_SUM);
  for (const id of TARIFF_IDS) {
    const x = p.plans[id];
    check(`${id}.shops`, x.shops, 1, 1000);
    if (x.staff !== null) check(`${id}.staff`, x.staff, 0, 1000);
    if (x.price !== 0 || id !== 'start') check(`${id}.price`, x.price, 1000, MAX_SUM);
    check(`${id}.trialDays`, x.trialDays, 0, 90);
    check(`${id}.slots`, x.slots, 0, 1000);
    if (id === 'start') continue;
    check(`${id}.slotPrice`, x.slotPrice, 0, MAX_SUM);
    if (!errors[`${id}.slotPrice`] && x.slotPrice > start.slotPrice) errors[`${id}.slotPrice`] = tr`Start narxidan oshmasin`;
  }
  if (!errors['start.price'] && !errors['pro.price'] && pro.price <= start.price) errors['pro.price'] = tr`Start narxidan yuqori bo'lsin`;
  if (!errors['pro.price'] && !errors['biznes.price'] && biznes.price <= pro.price) errors['biznes.price'] = tr`Pro narxidan yuqori bo'lsin`;
  check('off.3', p.off[3], 0, 90);
  check('off.12', p.off[12], 0, 90);
  check('refundDays', p.refundDays, 0, 90);
  return errors;
}

/** Tashqaridan kelgan (bot, admin sahifasi, bazadagi nusxa) paketlar; shakli buzuq bo'lsa — null. */
export function readPackages(raw: unknown): Packages | null {
  try {
    const x = raw as Packages;
    const plan = (id: TariffId): TariffPlan => {
      const { price, shops, slots, slotPrice, staff, promos, replies, lost, closed, trialDays } = x.plans[id];
      if ([promos, replies, lost].some((f) => typeof f !== 'boolean')) throw new TypeError();
      if (!Array.isArray(closed) || closed.some((c) => !TARIFF_PAGES.includes(c))) throw new TypeError();
      return { price, shops, slots, slotPrice, staff, promos, replies, lost, closed: TARIFF_PAGES.filter((c) => closed.includes(c)), trialDays };
    };
    const p: Packages = { plans: { start: plan('start'), pro: plan('pro'), biznes: plan('biznes') }, repliesPrice: x.repliesPrice, off: { 3: x.off[3], 12: x.off[12] }, refundDays: x.refundDays };
    return Object.keys(packageErrors(p)).length ? null : p;
  } catch {
    return null;
  }
}

/** Admin sahifasidagi odam. */
export interface VipPerson {
  /** Telegram raqami. */
  id: number;
  name: string | null;
  username: string | null;
  shops: string[];
  plan: TariffId;
  admin: boolean;
  vip: boolean;
}
export interface Vip extends VipPerson {
  given: number;
  /** null — admin olib tashlaguncha. */
  until: number | null;
  note: string | null;
}
export interface VipsView {
  vips: Vip[];
  found: VipPerson[];
}
export const MAX_VIP_NOTE = 200;

/** Egasining hozirgi obunasi. Vaqtlar — ms. */
export interface Tariff {
  id: TariffId;
  /** Start pullik va hech narsa olinmagan: faqat bitta do'kon, Ombor va Taymslotlar ochiq. */
  none: boolean;
  trial: boolean;
  until: number | null;
  /** Obunada qolgan taymslotlar. */
  slots: number;
  /** Hozirgisi tugagach boshlanadigani. */
  next: { id: TariffId; from: number; until: number } | null;
  /** Bot adminlari va VIP: hammasi ochiq va bepul. */
  exempt: boolean;
  /** Admin bepul qilib qo'ygan odam; `until` null — muddatsiz. */
  vip: { until: number | null } | null;
  /** Obunasiz ham hammasi ochiq (obunalardan oldin ro'yxatdan o'tganlar); muddati bo'lsa — `everythingUntil`. */
  everything: boolean;
  everythingUntil: number | null;
  /** null — cheklanmagan. */
  shops: number | null;
  staff: number | null;
  promos: boolean;
  /** "Yo'qolgan tovarlar" ochiqmi. */
  lost: boolean;
  trialOk: boolean;
  /** Hozir bekor qilinsa balansga qaytadigan pul va oxirgi kuni. */
  refund: { amount: number; until: number } | null;
  /** Kattaroq obunaga o'tilsa, hozirgi obunaning qolgan kunlari uchun balansga qaytadigan pul. */
  credit: number;
  /** Navbatdagi taymslot narxi. */
  slotPrice: number;
}

export interface TariffView {
  /** null — bot obunalarni hali bilmaydi yoki ulanmagan: hech narsa cheklanmaydi. */
  tariff: Tariff | null;
  balance: number;
  topUpUrl: string | null;
  /** Paketlar va VIP'ni boshqara oladi. */
  admin: boolean;
}

/** Ochiq qoladigan do'konlar: oldindan ochiq turganlari (`chosen`, botda saqlanadi), keyin ulangan tartibida. Odam o'zi tanlamaydi. */
export function openShops(order: readonly number[], chosen: readonly number[], limit: number | null): number[] {
  if (limit === null) return [...order];
  const first = chosen.filter((x) => order.includes(x));
  return [...first, ...order.filter((x) => !first.includes(x))].slice(0, limit);
}
