// Saqlash qatlami shartnomasi. Ilovaning qolgan qismi faqat shu interfeysni biladi.
// Yangi baza (Postgres, Supabase, ...) uchun shu interfeysni amalga oshiradigan adapter yozish kifoya.
import type {
  Attribute,
  Direction,
  Location,
  Movement,
  MovementSource,
  MovementType,
  OrderCount,
  Product,
  SaleChannel,
  SaleScheme,
  SaleStats,
  Shop,
  StaffSection,
  TakenSale,
  UzumEvent,
  UzumEventStatus,
  UzumExpense,
  UzumSku,
  Variant,
} from '../../domain/index.ts';

export interface NewShop {
  name: string;
  uzumShopId?: number | null;
}

export interface NewProduct {
  shopId: string;
  name: string;
  lowStockThreshold: number;
  uzumProductId?: number | null;
}

export type ProductPatch = Partial<Omit<NewProduct, 'shopId'> & { archived: boolean }>;

export interface NewVariant {
  productId: string;
  code: string | null;
  attributes: Attribute[];
  uzumSkuId?: number | null;
}

export type VariantPatch = Partial<Omit<NewVariant, 'productId'> & { archived: boolean; costPrice: number | null; salePrice: number | null }>;

export interface NewMovement {
  variantId: string;
  type: MovementType;
  quantity: number;
  location: Location | null;
  direction: Direction | null;
  countedQuantity: number | null;
  note: string | null;
  date: string;
  source?: MovementSource;
  sourceLabel?: string | null;
  /** Omborimdagi qismi qaysi omborda (null — asosiy). Ko'chirishda — qaysi ombordan. */
  warehouseId?: string | null;
  /** Faqat ko'chirishda. */
  toWarehouseId?: string | null;
  /** Faqat Uzumdan tashqari sotuvda. */
  channel?: SaleChannel | null;
  price?: number | null;
}

export interface MovementFilter {
  variantIds?: string[];
  types?: MovementType[];
  /** Standart: true (tarixda bekor qilinganlar ham ko'rinadi). */
  includeVoided?: boolean;
  /** Faqat shu manbadan kelganlari. */
  source?: Movement['source'];
  /** YYYY-MM-DD, ikkalasi ham kiradi. */
  dateFrom?: string;
  dateTo?: string;
  /** Tartib: sana bo'yicha kamayish, keyin yaratilgan vaqt bo'yicha kamayish. */
  limit?: number;
  offset?: number;
}

export interface ArchivedFilter {
  includeArchived?: boolean;
  /** Faqat shu do'konniki. */
  shopId?: string;
}

// ---------- Foydalanuvchilar (Telegram orqali kiradi) ----------

export type UserLanguage = 'uz' | 'ru';

/** Ilova foydalanuvchisi. Har bir Telegram akkaunti — bitta foydalanuvchi. */
export interface AppUser {
  id: string;
  telegramId: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  language: UserLanguage;
  createdAt: string;
  updatedAt: string;
}

export type TelegramProfile = Pick<AppUser, 'telegramId' | 'firstName' | 'lastName' | 'username' | 'language'>;

/**
 * Do'kon a'zoligi: foydalanuvchi shu do'konni ko'radi va o'zgartiradi.
 * - owner — o'zi ochgan do'kon (yoki ko'p foydalanuvchiga o'tishdan oldingi ma'lumotlar egasi)
 * - uzum  — Uzum API kaliti shu do'konni ochadi (kalit o'chsa yoki do'konni ochmay qo'ysa — a'zolik ham o'chadi)
 */
export type MembershipSource = 'owner' | 'uzum';

export interface ShopMembership {
  shopId: string;
  userId: string;
  source: MembershipSource;
  createdAt: string;
}

/** Telegram orqali kirish so'rovi: brauzer yaratadi, bot tasdiqlaydi, brauzer kirib bo'lgach o'chiriladi. */
export interface LoginRequest {
  code: string;
  /** Brauzer cookie'sidagi maxfiy qatorning SHA-256 xeshi (hex). */
  pollHash: string;
  expiresAt: string;
  /** Bot tasdiqlagan foydalanuvchi; tasdiqlanmagan bo'lsa — null. */
  userId: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

/** Foydalanuvchining Uzum API kaliti — faqat shifrlangan holda saqlanadi. */
export interface StoredUzumKey {
  id: string;
  userId: string;
  /** AES-256-GCM bilan shifrlangan kalit (server/auth/secretBox.ts). */
  secret: string;
  /** Uzum kalitni rad etgan vaqt (401/403); null — ishlaydi. */
  invalidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Egasining xodimi (yoki hali qabul qilinmagan taklif: `userId` null). */
export interface StoredStaff {
  id: string;
  ownerId: string;
  userId: string | null;
  /** Egasi yozgan ism. */
  name: string;
  sections: StaffSection[];
  shopIds: string[];
  /** Taklif havolasidagi maxfiy qatorning SHA-256 xeshi; qabul qilingach — null. */
  inviteHash: string | null;
  inviteUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Qaysi yozuvning do'konini aniqlash (huquqni tekshirish uchun). */
export type OwnedKind = 'product' | 'variant' | 'movement';

export type UzumEventInput = Omit<UzumEvent, 'id' | 'createdAt' | 'updatedAt'>;

export interface UzumEventFilter {
  statuses?: UzumEventStatus[];
  variantId?: string;
  /** Uzumdagi do'kon bo'yicha. */
  uzumShopId?: number;
  /** Shu Uzum do'konlaridan biriniki. `withoutShop` — do'koni noma'lum hodisalar ham. */
  uzumShopIds?: number[];
  withoutShop?: boolean;
  /** YYYY-MM-DD, shu kun ham kiradi. */
  dateFrom?: string;
  limit?: number;
}

/** Sotuv hodisasining hisob uchun kerakli qismi: matnlar faqat SKU'ga bog'lanmaganida to'ldiriladi (trafik tejaladi). */
export type SaleRow = Pick<
  UzumEvent,
  'id' | 'kind' | 'uzumShopId' | 'location' | 'uzumSkuId' | 'skuTitle' | 'sellerSkuCode' | 'productTitle' | 'quantity' | 'date' | 'status' | 'reason' | 'variantId' | 'movementId' | 'sale'
>;

export interface SaleFilter {
  uzumShopIds?: number[];
  variantIds?: string[];
  /** YYYY-MM-DD, ikkalasi ham kiradi. */
  dateFrom?: string;
  dateTo?: string;
}

/** Bitta SKU'ning butun tarixi bo'yicha yig'indi (`computeStock` bilan bir xil natija). */
export interface StockSummary {
  own: number;
  uzum: number;
  /** Bekor qilinmagan eng birinchi harakat kuni. */
  firstDate: string | null;
  /** Oxirgi yozuv vaqti (bekor qilingani ham). */
  lastAt: string;
}

/** Oxirgi 30 kundan oldingi sotuvlardan kerakli ikki narsa. */
export interface EarlierSales {
  /** Komissiyasi va yetkazishi ma'lum oxirgi sotuv. */
  last: { date: string; sale: SaleStats } | null;
  /** Qoldiqqa yozilmagan (sanoqqa kirgan yoki kutilayotgan) birinchi sotuv kuni. */
  firstUnwritten: string | null;
}

export interface UzumExpenseFilter {
  uzumShopIds: number[];
  /** YYYY-MM-DD, ikkalasi ham kiradi. */
  from: string;
  to: string;
}

/** Bir kunda olingan (yoki hali olinmagan) sotuvlar yig'indisi. `taken` bo'lib `day` yo'q — sanasi hali yig'ilmagan. */
export interface PayoutRow {
  taken: boolean;
  day: string | null;
  sum: number;
  units: number;
}

/** Tranzaksiya qulflari nomlari — faqat shu yerda. */
export const lockOf = {
  /** Do'kon ichidagi hamma narsa: kartochka, SKU, harakat, Uzum hodisalari, tannarx tarixi. */
  shop: (shopId: string) => `shop:${shopId}`,
  user: (userId: string) => `user:${userId}`,
  key: (keyId: string) => `key:${keyId}`,
  login: (code: string) => `login:${code}`,
  /** Uzum do'koni bo'yicha katalog, ochiq nakladnoylar va yo'qolgan tovarlar. */
  uzumShop: (uzumShopId: number) => `uzum:${uzumShopId}`,
  /** Uzum do'konini ilovadagi do'konga bog'lash: bitta do'kon ikki marta ochilmasin. */
  shopList: 'shops',
} as const;

export interface Repository {
  // Do'konlar
  /** `userId` berilsa — faqat shu foydalanuvchi a'zo bo'lgan do'konlar. */
  listShops(filter?: { userId?: string }): Promise<Shop[]>;
  getShop(id: string): Promise<Shop | null>;
  findShopByUzumId(uzumShopId: number): Promise<Shop | null>;
  createShop(input: NewShop): Promise<Shop>;
  updateShop(id: string, patch: Partial<NewShop>): Promise<Shop | null>;

  // Kartochkalar
  listProducts(filter?: ArchivedFilter): Promise<Product[]>;
  getProduct(id: string): Promise<Product | null>;
  createProduct(input: NewProduct): Promise<Product>;
  updateProduct(id: string, patch: ProductPatch): Promise<Product | null>;

  // Variantlar (SKU)
  listVariants(filter?: ArchivedFilter & { productId?: string }): Promise<Variant[]>;
  getVariant(id: string): Promise<Variant | null>;
  /** Do'kon ichida artikul bo'yicha (katta-kichik harfsiz, `normalizeCode` qoidasi bilan). Artikul faqat do'kon ichida takrorlanmas. */
  findVariantByCode(shopId: string, code: string): Promise<Variant | null>;
  findVariantByUzumSku(skuId: number): Promise<Variant | null>;
  createVariant(input: NewVariant): Promise<Variant>;
  updateVariant(id: string, patch: VariantPatch): Promise<Variant | null>;

  // Harakatlar
  listMovements(filter?: MovementFilter): Promise<Movement[]>;
  getMovement(id: string): Promise<Movement | null>;
  /** Yangi yozuv qo'shadi. Yozuvlar hech qachon o'chirilmaydi va o'zgartirilmaydi. */
  insertMovement(input: NewMovement): Promise<Movement>;
  /** Yagona ruxsat etilgan o'zgarish: bekor qilingan vaqtni belgilash. */
  voidMovement(id: string, voidedAt: string): Promise<Movement | null>;

  /** Id bo'yicha bir nechta harakat (topilmaganlari natijada bo'lmaydi). */
  getMovements(ids: string[]): Promise<Movement[]>;
  /** Qoldiqlar: harakatlar bazaning o'zida qo'shiladi, butun tarix serverga o'qilmaydi. Harakati yo'q SKU natijada bo'lmaydi. */
  stockSummaries(variantIds: string[]): Promise<Map<string, StockSummary>>;

  /** Yozuvlar (kartochka, variant yoki harakat) qaysi do'konga tegishli: id → do'kon id. Topilmaganlar natijada bo'lmaydi. */
  shopIdsOf(kind: OwnedKind, ids: string[]): Promise<Map<string, string>>;

  // Uzum katalogi (oxirgi yangilashdagi holat). Faqat berilgan Uzum do'konlarining SKU'lari almashtiriladi.
  replaceUzumSkus(uzumShopIds: number[], skus: UzumSku[]): Promise<void>;
  /** Qo'shadi yoki yangilaydi, hech narsani o'chirmaydi (Uzum katalogni to'liq bermagan bo'lsa). */
  saveUzumSkus(skus: UzumSku[]): Promise<void>;
  /** Faqat narxini almashtiradi. */
  setUzumPrices(prices: { skuId: number; price: number }[]): Promise<void>;
  listUzumSkus(filter?: { uzumShopIds?: number[] }): Promise<UzumSku[]>;

  // Uzum hodisalari
  getUzumEvent(externalRef: string): Promise<UzumEvent | null>;
  /** Kalitlari bo'yicha birdaniga (topilmaganlari natijada bo'lmaydi). */
  getUzumEvents(externalRefs: string[]): Promise<UzumEvent[]>;
  /** Sotuvlar (`kind: 'sold'`), yangisidan eskisiga. */
  listSales(filter: SaleFilter): Promise<SaleRow[]>;
  /** `from` ≤ sana < `before` oralig'idagi sotuvlardan SKU bo'yicha xulosa. */
  earlierSales(variantIds: string[], from: string, before: string): Promise<Map<string, EarlierSales>>;
  listUzumEvents(filter?: UzumEventFilter): Promise<UzumEvent[]>;
  /** externalRef bo'yicha qo'shadi yoki yangilaydi. */
  saveUzumEvent(input: UzumEventInput): Promise<UzumEvent>;
  /**
   * Ulanishdan oldingi sotuvlarni birdaniga qo'shadi. Bazada bor hodisaning holati, sababi va harakatiga tegmaydi: faqat sanasi
   * va hisobot sonlari yangilanadi (qoldiqqa yozilmaganining soni va bog'lanmagan SKU'si ham).
   */
  savePastSales(list: UzumEventInput[]): Promise<void>;
  /** Turi noma'lum sotuvlarga FBS yoki DBS ekanini yozadi. Belgisi borlariga, qoldiq va harakatlarga tegmaydi. */
  markSaleSchemes(list: { externalRef: string; scheme: SaleScheme }[]): Promise<void>;
  /** Holatlar bo'yicha hodisalar soni. */
  countUzumEvents(uzumShopId: number): Promise<Partial<Record<UzumEventStatus, number>>>;
  /** Sotuvchiga tegadigan pul, xaridor olgan kun bo'yicha. `from`dan keyingi buyurtmalar; sanasi yo'qlari — faqat `recent`dan. */
  payoutDays(uzumShopIds: number[], from: string, recent: string): Promise<PayoutRow[]>;
  /** Buyurtmalar soni: do'kon, sotuv turi va holati bo'yicha. Bir buyurtmadagi hamma SKU — bitta buyurtma. */
  countOrders(uzumShopIds: number[], from: string, to: string): Promise<OrderCount[]>;
  /** Xaridor shu kunlarda olgan sotuvlar, yangisidan eskisiga. */
  listTaken(uzumShopIds: number[], from: string, to: string, limit: number): Promise<TakenSale[]>;
  /** Shu kundan beri sotuv summasi (bekor qilingan va qaytganlarsiz). */
  revenueSince(uzumShopIds: number[], from: string): Promise<number>;
  /** Shu do'konlarda birinchi haqiqiy sotuv kuni. */
  firstSaleDate(uzumShopIds: number[]): Promise<string | null>;

  /** Uzum xarajatlari — Uzumdagi raqami (id) bo'yicha qo'shadi yoki yangilaydi. */
  saveUzumExpenses(list: UzumExpense[]): Promise<void>;
  /** Shu do'konlarning xarajatlari va o'sha sotuvchining do'konga bo'linmagan (umumiy) xarajatlari. */
  listUzumExpenses(filter: UzumExpenseFilter): Promise<UzumExpense[]>;

  // Sozlamalar (kalit → qiymat)
  getSetting(key: string): Promise<string | null>;
  /** Bir nechta sozlama birdaniga: faqat qiymati borlari qaytadi. */
  getSettings(keys: string[]): Promise<Map<string, string>>;
  setSetting(key: string, value: string | null): Promise<void>;

  // Foydalanuvchilar
  getUser(id: string): Promise<AppUser | null>;
  findUserByTelegramId(telegramId: number): Promise<AppUser | null>;
  /** Telegram ID bo'yicha qo'shadi yoki ism, username va tilni yangilaydi. */
  saveTelegramUser(profile: TelegramProfile): Promise<AppUser>;

  // Do'kon a'zoligi
  listMemberships(userId: string): Promise<ShopMembership[]>;
  /** Do'kon a'zolari (bo'sh — hali hech kimga tegishli emas, ya'ni ko'p foydalanuvchidan oldin yaratilgan). */
  listShopMembers(shopId: string): Promise<ShopMembership[]>;
  /** A'zo qiladi. Allaqachon a'zo bo'lsa: 'owner' berilsa — 'owner' bo'ladi; 'owner' hech qachon 'uzum'ga tushmaydi. */
  addShopMember(input: { shopId: string; userId: string; source: MembershipSource }): Promise<void>;
  removeShopMember(shopId: string, userId: string): Promise<void>;

  // Xodimlar
  listStaff(ownerId: string): Promise<StoredStaff[]>;
  /** Shu odam xodim bo'lgan hisoblar. */
  listStaffOf(userId: string): Promise<StoredStaff[]>;
  findStaffByInvite(inviteHash: string): Promise<StoredStaff | null>;
  /** Qo'shadi yoki (id bo'yicha) yangilaydi. */
  saveStaff(row: StoredStaff): Promise<void>;
  /** Taklifni bir marta qabul qiladi; havola almashgan yoki ishlatilgan bo'lsa — false. */
  acceptStaff(id: string, inviteHash: string, userId: string): Promise<boolean>;
  deleteStaff(id: string): Promise<void>;

  // Telegram orqali kirish so'rovlari
  createLoginRequest(input: Omit<LoginRequest, 'userId' | 'confirmedAt'>): Promise<void>;
  getLoginRequest(code: string): Promise<LoginRequest | null>;
  findLoginRequestByPoll(pollHash: string): Promise<LoginRequest | null>;
  /** Faqat hali tasdiqlanmagan so'rovni tasdiqlaydi. Tasdiqlangan bo'lsa — true. */
  confirmLoginRequest(code: string, userId: string, confirmedAt: string): Promise<boolean>;
  deleteLoginRequest(code: string): Promise<void>;
  /** Muddati shu vaqtdan oldin tugagan so'rovlarni o'chiradi. */
  deleteLoginRequestsExpiredBefore(at: string): Promise<void>;

  // Uzum API kalitlari (har bir foydalanuvchida bittadan)
  getUzumKey(userId: string): Promise<StoredUzumKey | null>;
  listUzumKeys(): Promise<StoredUzumKey[]>;
  /** Foydalanuvchining kalitini almashtiradi (yangi id bilan). */
  saveUzumKey(userId: string, secret: string): Promise<StoredUzumKey>;
  deleteUzumKey(userId: string): Promise<void>;
  setUzumKeyInvalid(id: string, invalidAt: string | null): Promise<void>;

  /**
   * `fn` ichidagi o'qish va yozishlar bir butun bo'lib bajariladi (tekshirish + yozish orasida
   * boshqa so'rov aralashmaydi). Xato bo'lsa, hammasi bekor qilinadi.
   *
   * `scope` — nima band qilinadi (`lockOf` nomlari): faqat shu nomlardan birini band qilgan tranzaksiyalar bir-birini kutadi,
   * boshqa do'konlarniki parallel ketadi. Berilmasa — hammasi bilan navbatda. Bitta do'konning qoldig'iga yozadigan hamma
   * joy `lockOf.shop` bilan yozishi shart, aks holda qoldiq tekshiruvi buziladi.
   */
  transaction<T>(fn: (repo: Repository) => Promise<T>, scope?: string | string[]): Promise<T>;

  close?(): Promise<void>;
}
