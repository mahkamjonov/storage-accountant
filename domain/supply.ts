// Uzumga ta'minlash (FBO nakladnoy): sayt, Slotbox boti va brauzer uchun umumiy turlar.

/** Bitta nakladnoydagi SKU'lar chegarasi (Uzum va bot). */
export const MAX_SUPPLY_SKUS = 100;
/** Bitta so'rovda bitta SKU uchun nakleyka soni chegarasi (Uzum). */
export const MAX_LABELS = 100;

export interface SupplyLine {
  variantId: string;
  quantity: number;
}

/** Tayyorgarlik qadamlari: QR nakleyka, dalolatnoma. 'box' endi ko'rsatilmaydi, eski yozuvlar uchun qoldirilgan. */
export const SUPPLY_STEPS = ['qr', 'act', 'box'] as const;
export type SupplyStep = (typeof SUPPLY_STEPS)[number];

export interface SupplySearch {
  /** `timed_out` — qidiruv muddati tugadi, `stopped` — to'xtatilgan. */
  state: 'active' | 'timed_out' | 'stopped';
  /** YYYY-MM-DD */
  days: string[];
  /** ms */
  until: number | null;
  /** Shu foydalanuvchi boshlaganmi. */
  mine: boolean;
}

/** Botning o'z yozuvidan (Uzumga so'rovsiz): faol qidiruvlar va oxirgi 7 kunda topilganlari. */
export interface SupplySearches {
  /** `checked` — bot oxirgi marta qachon qaragan, ms; hali qaramagan bo'lsa null. */
  active: { id: number; shopId: string; checked: number | null }[];
  /** `at` — bot vaqtni qachon band qilgan, `from` — o'sha vaqtning boshlanishi, ms. */
  found: { id: number; shopId: string; at: number; from: number }[];
}

export interface SupplyStock {
  id: number;
  title: string | null;
  address: string | null;
}

/** Boshlanishi va tugashi, ms. */
export type SupplySlot = [from: number, to: number];

export interface Supply {
  id: number;
  /** Ilovadagi do'kon. */
  shopId: string;
  number: string;
  status: string;
  units: number | null;
  stock: SupplyStock | null;
  slot: SupplySlot | null;
  hasTime: boolean;
  /** Vaqtni yana necha marta o'zgartirsa bo'ladi (Uzum aytsa). */
  updatesLeft: number | null;
  search: SupplySearch | null;
  /** Ichidagi SKU'lar: ilovada topilganlari. Ma'lum bo'lmasa — null. */
  lines: SupplyLine[] | null;
  done: SupplyStep[];
}

/** Vaqti bor nakladnoyga boshqa vaqt qidirilsa, olib borishga shuncha soat qolganda to'xtaydi: tovar yo'lda bo'lishi mumkin (botda ham shunday). */
export const MOVE_STOPS_BEFORE_HOURS = 12;

/** Nakladnoyga taymslot qidirsa bo'ladigan soat: vaqti yo'q bo'lsa chegarasiz, bo'lsa o'sha vaqtigacha qolgani. 0 — qidirib bo'lmaydi. */
export function searchRoom(s: Pick<Supply, 'hasTime' | 'slot' | 'updatesLeft'> | null, now: number): number {
  if (!s?.hasTime) return Infinity;
  if (!s.slot || s.updatesLeft === 0) return 0;
  return Math.max(0, Math.floor((s.slot[0] - now) / 3_600_000) - MOVE_STOPS_BEFORE_HOURS);
}

/** Slotbox do'konda ishlay oladimi va taymslot qidirish narxi (botdagi bilan bitta). */
/** "Do'kon ulash": Sellerbox raqami qaysi do'konlarda xodim. */
export interface ShopAccess {
  phone: string | null;
  shops: { shopId: string; uzumShopId: number; name: string; connected: boolean }[];
}

export interface SupplyAccess {
  connected: boolean;
  /** Birinchi taymslot tekin. */
  free: boolean;
  /** Navbatdagi taymslot obunadan: pul yechilmaydi. */
  package: boolean;
  /** Obunada qolgan taymslotlar. */
  slots: number;
  /** Qidiruvni boshlash uchun yetmayotgan summa. */
  short: number;
  /** Xodim qilib qo'shiladigan raqam. */
  phone: string | null;
  price: number;
  balance: number;
  searchHours: number;
  /** Balansni to'ldirish uchun Telegram bot. */
  /** Botda balansni to'ldirish oynasi. */
  topUpUrl: string | null;
}

export interface LabelType {
  id: number;
  title: string;
  /** mm */
  length: number;
  width: number;
  thermal: boolean;
}
