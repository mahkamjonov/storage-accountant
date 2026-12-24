// Xodimlar: do'kon egasi kimga qaysi do'kon va bo'limlarni ochgani.

/** Xodimga ochiladigan bo'limlar (menyudagi sahifalar). Profil, Uzum kaliti va Xodimlar faqat egasida. */
export const STAFF_SECTIONS = ['ombor', 'narx', 'taminot', 'yoqolgan', 'sharhlar', 'hisobotlar'] as const;
export type StaffSection = (typeof STAFF_SECTIONS)[number];

export const STAFF_SECTION_TEXT: Record<StaffSection, { name: string; hint: string }> = {
  ombor: { name: 'Ombor', hint: "Qoldiqni ko'radi, tovar qo'shadi va sanaydi" },
  narx: { name: 'Narx va foyda', hint: "Tannarx va foydani ko'radi, Uzumdagi narxni o'zgartiradi" },
  taminot: { name: "Ta'minlashlar va Taymslotlar", hint: "Nakladnoy yaratadi, tannarxni ko'radi. Taymslot puli sizning balansingizdan yechiladi" },
  yoqolgan: { name: "Yo'qolgan tovarlar", hint: "Yo'qolganlarni ko'radi va hisobot tayyorlaydi" },
  sharhlar: { name: 'Sharhlar', hint: 'Xaridorlarga javob yozadi, tayyor javoblarni tahrirlaydi' },
  hisobotlar: { name: 'Hisobotlar', hint: "Sotuv va umumiy foydani ko'radi" },
};

/** Tannarx faqat shu bo'limlardan biri ochiq xodimga ko'rinadi (serverda ham yashiriladi). */
export const seesCost = (sections: readonly StaffSection[] | null) => sections === null || sections.includes('narx') || sections.includes('taminot');

export const MAX_STAFF = 20;
export const INVITE_DAYS = 7;

export interface StaffMember {
  id: string;
  name: string;
  sections: StaffSection[];
  shopIds: string[];
  /** Qo'shilgan odam; hali havolani ochmagan bo'lsa — null. */
  person: { name: string; username: string | null } | null;
  /** Taklif havolasi shu vaqtgacha ishlaydi (qo'shilgan bo'lsa — null). */
  inviteUntil: string | null;
}

/** Taklif sahifasida ko'rinadigani. */
export interface StaffInvite {
  owner: string;
  shops: string[];
  sections: StaffSection[];
  /** O'zining havolasini ochgan egasi. */
  own: boolean;
}

/** Foydalanuvchi ishlay oladigan hisob: o'ziniki yoki u xodim bo'lgan egasiniki. */
export interface WorkAccount {
  id: string;
  name: string;
  mine: boolean;
}
