// Foydalanuvchiga ko'rinadigan matnlar (o'zbekcha). Server ham, interfeys ham shu yerdan oladi.
import { tr } from './i18n.ts';
import type { RuleError } from './rules.ts';
import type { Location, Movement, MovementType } from './types.ts';

export const TYPE_LABEL: Record<MovementType, string> = {
  received: tr`Mahsulot keldi`,
  to_uzum: tr`Uzumga jo'natdim`,
  sold: tr`Sotildi`,
  returned: tr`Qaytdi`,
  written_off: tr`Brak / yo'qolgan`,
  adjustment: tr`Sanab tuzatish`,
  transfer: tr`Ombordan omborga ko'chirildi (eski)`,
};

export const TYPE_HINT: Record<MovementType, string> = {
  received: tr`Yetkazib beruvchidan omborimga`,
  to_uzum: tr`Omborimdan Uzum omboriga`,
  sold: tr`Uzumda xaridorga sotildi`,
  returned: tr`Uzumdan omborimga qaytdi`,
  written_off: tr`Buzilgan yoki topilmadi`,
  adjustment: tr`Sanab, haqiqiy sonni yozaman`,
  transfer: tr`Omborlarim orasida`,
};

export const LOCATION_LABEL: Record<Location, string> = {
  own: tr`Omborim`,
  uzum: tr`Uzum ombori`,
};

/** "Omboringizda" / "Uzum omborida" */
const LOCATION_IN: Record<Location, string> = {
  own: tr`Omboringizda`,
  uzum: tr`Uzum omborida`,
};

/** Kamchilikni to'ldiradigan harakat. */
const REFILL_HINT: Record<Location, string> = {
  own: tr`"Mahsulot keldi"`,
  uzum: tr`"Uzumga jo'natdim"`,
};

export function formatRuleError(error: RuleError): string {
  switch (error.code) {
    case 'INVALID_QUANTITY':
      return tr`Sonni kiriting: 1 yoki undan katta butun son.`;
    case 'INVALID_COUNT':
      return tr`Sanagan soningizni kiriting: 0 yoki undan katta butun son.`;
    case 'LOCATION_REQUIRED':
      return tr`Qayerda ekanini tanlang: omborim yoki Uzum.`;
    case 'NOT_ENOUGH': {
      const where = LOCATION_IN[error.location];
      if (error.available === 0) {
        return tr`${where} hozir bu mahsulot yo'q. Avval ${REFILL_HINT[error.location]}ni kiriting.`;
      }
      return tr`${where} faqat ${error.available} ta bor. Sonni ${error.available} tadan oshirmang yoki avval ${REFILL_HINT[error.location]}ni kiriting.`;
    }
    case 'NO_CHANGE':
      return tr`${LOCATION_IN[error.location]} hisob bo'yicha ham ${error.counted} ta. Hammasi to'g'ri, tuzatish shart emas.`;
    case 'ALREADY_VOIDED':
      return tr`Bu yozuv allaqachon bekor qilingan.`;
    case 'VOID_GOES_NEGATIVE':
      return tr`Bu yozuvni bekor qilib bo'lmaydi. ${LOCATION_IN[error.location]} hozir ${error.available} ta bor, bekor qilinsa ${formatSigned(error.available - error.needed)} bo'lib qoladi. Avval shu mahsulotning keyingi yozuvlarini (masalan, jo'natish yoki sotuvni) bekor qiling.`;
  }
}

/** Manfiy sonni haqiqiy minus belgisi bilan yozadi: −5 */
export function formatSigned(n: number, withPlus = false): string {
  if (n < 0) return `−${Math.abs(n)}`;
  return withPlus && n > 0 ? `+${n}` : String(n);
}

/** Harakat nomi joy bilan: FBS sotuv/qaytarish alohida ko'rinadi. */
export function movementTitle(m: Pick<Movement, 'type' | 'location'>): string {
  if ((m.type === 'sold' || m.type === 'returned') && m.location === 'own') return `${TYPE_LABEL[m.type]} (FBS)`;
  return TYPE_LABEL[m.type];
}

/** Tarixda ko'rsatish uchun qisqa tavsif, masalan: "Omborim −5" yoki "Sanaldi: 45 ta". */
export function describeMovement(m: Movement): string {
  if (m.type === 'adjustment' && m.countedQuantity !== null && m.location) {
    return tr`${LOCATION_LABEL[m.location]}: sanaldi ${m.countedQuantity} ta`;
  }
  if (m.type === 'written_off' && m.location) return LOCATION_LABEL[m.location];
  return TYPE_HINT[m.type];
}

// ---------- Kirish (Telegram orqali) va foydalanuvchi ----------

export const USER_TEXT = {
  defaultShopName: tr`Mening do'konim`,
  fallbackName: tr`Sotuvchi`,
  viaTelegram: tr`Telegram orqali kirilgan`,
  logout: tr`Chiqish`,
};

export const AUTH_TEXT = {
  title: 'Slotbox',
  subtitle: tr`Omborim va Uzumdagi qoldiq bir joyda`,
  heading: tr`Hisobingizga kiring`,
  lead: tr`Parol kerak emas — Telegram'dagi Slotbox boti tasdiqlaydi.`,
  features: [
    tr`Yo'ldagi tovar nakladnoy bo'yicha o'zi hisoblanadi`,
    tr`Nakladnoy, sotuv va qaytarishlar Uzumdan o'zi yoziladi`,
    tr`Telefonda ham, kompyuterda ham qulay`,
  ],
  telegramButton: tr`Telegram orqali kirish`,
  starting: tr`Ochilmoqda…`,
  waitingTitle: tr`Telegram'da tasdiqlang…`,
  waitingHint: tr`Botda «✅ Kirish» tugmasini bosing — sahifa o'zi ochiladi.`,
  openTelegram: tr`Telegram'ni ochish`,
  qrHint: tr`Yoki telefoningizda QR kodni skanerlang`,
  expired: tr`Vaqt tugadi. Qaytadan urinib ko'ring.`,
  retry: tr`Qaytadan`,
  cancel: tr`Bekor qilish`,
  devLogin: tr`Lokal kirish (faqat dasturchi uchun)`,
  notConfigured: tr`Telegram orqali kirish hali sozlanmagan. Birozdan keyin qayta urinib ko'ring.`,
  unauthorized: tr`Davom etish uchun tizimga kiring.`,
};

export const UZUM_KEY_TEXT = {
  sectionTitle: 'Uzum Market',
  connectTitle: tr`Uzum'ni ulash`,
  connectHint: tr`Ulangandan keyin nakladnoylar, sotuv va qaytarishlar o'zi yoziladi.`,
  steps: [
    tr`Uzum sotuvchi kabinetida «Sozlamalar → API kalitlari» bo'limidan kalit yarating.`,
    tr`Kalitni nusxalab, pastdagi maydonga qo'ying va «Ulash»ni bosing.`,
  ],
  keyLabel: tr`Uzum API kaliti`,
  connectButton: tr`Ulash`,
  connecting: tr`Tekshirilmoqda…`,
  keySafe: tr`Kalit shifrlangan holda saqlanadi va hech kimga ko'rsatilmaydi.`,
  connected: (shops: number) => tr`Ulandi: ${shops} ta do'kon. Mahsulotlar yuklanmoqda…`,
  keyRequired: tr`Uzum API kalitini kiriting.`,
  keyTooLong: tr`Kalit juda uzun. Uzum kabinetidan qaytadan nusxalang.`,
  keyRejected: tr`Uzum bu kalitni qabul qilmadi. Kalitni tekshiring yoki kabinetda yangisini yarating.`,
  noShops: tr`Bu kalit bilan Uzum'da do'kon topilmadi.`,
  notConnected: tr`Uzum ulanmagan. Profilda «Uzum'ni ulash» orqali kalitingizni kiriting.`,
  invalid: tr`Uzum kalitingizni qabul qilmayapti. Yangi kalit kiriting.`,
  keyUnreadable: tr`Saqlangan kalitni ochib bo'lmadi. Kalitni qayta kiriting.`,
  replaceKey: tr`Kalitni almashtirish`,
  disconnect: tr`Uzum'ni uzish`,
  disconnectConfirm:
    tr`Uzum uzilsinmi? Uzum do'konlari ro'yxatingizdan yo'qoladi, ma'lumotlar o'chmaydi. Kalitni qayta kiritsangiz — qaytadi.`,
  disconnected: tr`Uzum uzildi`,
  shopNotLinked: tr`Bu do'kon Uzumga bog'lanmagan. Yuqorida Uzum do'konini tanlang.`,
  linkedShops: (names: string) => tr`Do'konlar: ${names}`,
  unavailable: tr`Uzum'ni ulash hozircha ishlamayapti. Birozdan keyin qayta urinib ko'ring.`,
};
