// Foydalanuvchiga ko'rinadigan matnlar (o'zbekcha). Server ham, interfeys ham shu yerdan oladi.
import type { RuleError } from './rules.ts';
import type { Location, Movement, MovementType } from './types.ts';

export const TYPE_LABEL: Record<MovementType, string> = {
  received: 'Mahsulot keldi',
  to_uzum: "Uzumga jo'natdim",
  sold: 'Sotildi',
  returned: 'Qaytdi',
  written_off: "Brak / yo'qolgan",
  adjustment: 'Sanab tuzatish',
  transfer: "Ombordan omborga ko'chirildi",
};

export const TYPE_HINT: Record<MovementType, string> = {
  received: 'Yetkazib beruvchidan omborimga',
  to_uzum: 'Omborimdan Uzum omboriga',
  sold: 'Uzumda xaridorga sotildi',
  returned: 'Uzumdan omborimga qaytdi',
  written_off: 'Buzilgan yoki topilmadi',
  adjustment: 'Sanab, haqiqiy sonni yozaman',
  transfer: "Omborlarim orasida",
};

export const LOCATION_LABEL: Record<Location, string> = {
  own: 'Omborim',
  uzum: 'Uzum ombori',
};

/** "Omboringizda" / "Uzum omborida" */
const LOCATION_IN: Record<Location, string> = {
  own: 'Omboringizda',
  uzum: 'Uzum omborida',
};

/** Kamchilikni to'ldiradigan harakat. */
const REFILL_HINT: Record<Location, string> = {
  own: '"Mahsulot keldi"',
  uzum: `"Uzumga jo'natdim"`,
};

export function formatRuleError(error: RuleError): string {
  switch (error.code) {
    case 'INVALID_QUANTITY':
      return 'Sonni kiriting: 1 yoki undan katta butun son.';
    case 'INVALID_COUNT':
      return 'Sanagan soningizni kiriting: 0 yoki undan katta butun son.';
    case 'LOCATION_REQUIRED':
      return 'Qayerda ekanini tanlang: omborim yoki Uzum.';
    case 'WAREHOUSE_SHORT':
      return error.available === 0
        ? `«${error.warehouse}» omborida hozir bu mahsulot yo'q.`
        : `«${error.warehouse}» omborida faqat ${error.available} ta bor. Sonni ${error.available} tadan oshirmang.`;
    case 'SAME_WAREHOUSE':
      return "Qaysi ombordan va qaysi omborga — ikki xil omborni tanlang.";
    case 'NOT_ENOUGH': {
      const where = LOCATION_IN[error.location];
      if (error.available === 0) {
        return `${where} hozir bu mahsulot yo'q. Avval ${REFILL_HINT[error.location]}ni kiriting.`;
      }
      return `${where} faqat ${error.available} ta bor. Sonni ${error.available} tadan oshirmang yoki avval ${REFILL_HINT[error.location]}ni kiriting.`;
    }
    case 'NO_CHANGE':
      return `${LOCATION_IN[error.location]} hisob bo'yicha ham ${error.counted} ta. Hammasi to'g'ri, tuzatish shart emas.`;
    case 'ALREADY_VOIDED':
      return 'Bu yozuv allaqachon bekor qilingan.';
    case 'VOID_GOES_NEGATIVE':
      return (
        `Bu yozuvni bekor qilib bo'lmaydi. ${LOCATION_IN[error.location]} hozir ${error.available} ta bor, ` +
        `bekor qilinsa ${formatSigned(error.available - error.needed)} bo'lib qoladi. ` +
        `Avval shu mahsulotning keyingi yozuvlarini (masalan, jo'natish yoki sotuvni) bekor qiling.`
      );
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
    return `${LOCATION_LABEL[m.location]}: sanaldi ${m.countedQuantity} ta`;
  }
  if (m.type === 'written_off' && m.location) return LOCATION_LABEL[m.location];
  return TYPE_HINT[m.type];
}

// ---------- Kirish (Telegram orqali) va foydalanuvchi ----------

export const USER_TEXT = {
  defaultShopName: "Mening do'konim",
  fallbackName: 'Sotuvchi',
  viaTelegram: 'Telegram orqali kirilgan',
  logout: 'Chiqish',
};

export const AUTH_TEXT = {
  title: 'Slotbox',
  subtitle: 'Omborim va Uzumdagi qoldiq bir joyda',
  heading: 'Hisobingizga kiring',
  lead: "Parol kerak emas — Telegram'dagi Slotbox boti tasdiqlaydi.",
  features: [
    "Yo'ldagi tovar nakladnoy bo'yicha o'zi hisoblanadi",
    "Nakladnoy, sotuv va qaytarishlar Uzumdan o'zi yoziladi",
    'Telefonda ham, kompyuterda ham qulay',
  ],
  telegramButton: 'Telegram orqali kirish',
  starting: 'Ochilmoqda…',
  waitingTitle: "Telegram'da tasdiqlang…",
  waitingHint: "Botda «✅ Kirish» tugmasini bosing — sahifa o'zi ochiladi.",
  openTelegram: "Telegram'ni ochish",
  qrHint: 'Yoki telefoningizda QR kodni skanerlang',
  expired: "Vaqt tugadi. Qaytadan urinib ko'ring.",
  retry: 'Qaytadan',
  cancel: 'Bekor qilish',
  devLogin: 'Lokal kirish (faqat dasturchi uchun)',
  notConfigured: "Telegram orqali kirish hali sozlanmagan. Birozdan keyin qayta urinib ko'ring.",
  unauthorized: 'Davom etish uchun tizimga kiring.',
};

export const UZUM_KEY_TEXT = {
  sectionTitle: 'Uzum Market',
  connectTitle: "Uzum'ni ulash",
  connectHint: "Ulangandan keyin nakladnoylar, sotuv va qaytarishlar o'zi yoziladi.",
  steps: [
    "Uzum sotuvchi kabinetida «Sozlamalar → API kalitlari» bo'limidan kalit yarating.",
    "Kalitni nusxalab, pastdagi maydonga qo'ying va «Ulash»ni bosing.",
  ],
  keyLabel: 'Uzum API kaliti',
  connectButton: 'Ulash',
  connecting: 'Tekshirilmoqda…',
  keySafe: "Kalit shifrlangan holda saqlanadi va hech kimga ko'rsatilmaydi.",
  connected: (shops: number) => `Ulandi: ${shops} ta do'kon. Mahsulotlar yuklanmoqda…`,
  keyRequired: 'Uzum API kalitini kiriting.',
  keyTooLong: "Kalit juda uzun. Uzum kabinetidan qaytadan nusxalang.",
  keyRejected: 'Uzum bu kalitni qabul qilmadi. Kalitni tekshiring yoki kabinetda yangisini yarating.',
  noShops: "Bu kalit bilan Uzum'da do'kon topilmadi.",
  notConnected: "Uzum ulanmagan. Profilda «Uzum'ni ulash» orqali kalitingizni kiriting.",
  invalid: 'Uzum kalitingizni qabul qilmayapti. Yangi kalit kiriting.',
  keyUnreadable: 'Saqlangan kalitni ochib bo\'lmadi. Kalitni qayta kiriting.',
  replaceKey: 'Kalitni almashtirish',
  disconnect: "Uzum'ni uzish",
  disconnectConfirm:
    "Uzum uzilsinmi? Uzum do'konlari ro'yxatingizdan yo'qoladi, ma'lumotlar o'chmaydi. Kalitni qayta kiritsangiz — qaytadi.",
  disconnected: 'Uzum uzildi',
  shopNotLinked: "Bu do'kon Uzumga bog'lanmagan. Yuqorida Uzum do'konini tanlang.",
  linkedShops: (names: string) => `Do'konlar: ${names}`,
  unavailable: "Uzum'ni ulash hozircha ishlamayapti. Birozdan keyin qayta urinib ko'ring.",
};
