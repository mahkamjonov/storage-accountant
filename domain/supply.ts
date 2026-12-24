// Uzumga ta'minlash (FBO nakladnoy): sayt, Slotbox boti va brauzer uchun umumiy turlar.

/** Bitta nakladnoydagi SKU'lar chegarasi (Uzum va bot). */
export const MAX_SUPPLY_SKUS = 100;
/** Bitta so'rovda bitta SKU uchun nakleyka soni chegarasi (Uzum). */
export const MAX_LABELS = 100;

export interface SupplyLine {
  variantId: string;
  quantity: number;
}

/** Tayyorgarlik qadamlari: QR nakleyka, dalolatnoma, quti. */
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

/** Slotbox do'konda ishlay oladimi va taymslot qidirish narxi (botdagi bilan bitta). */
export interface SupplyAccess {
  connected: boolean;
  /** Birinchi taymslot tekin. */
  free: boolean;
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
