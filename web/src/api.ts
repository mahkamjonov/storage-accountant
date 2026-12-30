// Server bilan aloqa. Interfeys faqat shu funksiyalardan foydalanadi.
import { tr, translate } from '../../domain/i18n.ts';
import { takeBoot } from './boot.ts';
import type {
  SaleChannel,
  Attribute,
  Contacts,
  Lang,
  PromoLimits,
  PromosOverview,
  PromoSale,
  PromoSku,
  RecentReview,
  SuggestionKind,
  Location,
  LabelType,
  LostClaim,
  LostReport,
  LostScheme,
  Rating,
  ReplyLang,
  Requisites,
  ReviewsOverview,
  StaffInvite,
  StaffMember,
  StaffSection,
  WaitingReview,
  WorkAccount,
  Movement,
  MovementType,
  ProductWithStock,
  CostHistory,
  MoneyReport,
  OwnExpense,
  PayoutPlan,
  PayoutSchedule,
  Period,
  PlanSettings,
  SalesReport,
  Shop,
  ShopWithStats,
  Stock,
  Supply,
  SupplySearches,
  ShopAccess,
  SupplyAccess,
  SupplyLine,
  SupplySlot,
  SupplyStep,
  Packages, TariffView, VipsView,
  TariffId,
  TariffPage,
  Months,
  SupplyStock,
  UzumEvent,
  UzumEventStatus,
  UzumStatus,
  VariantWithStock,
} from '../../domain/index.ts';

export interface ContactsView {
  contacts: Contacts;
  /** Shu odam kontaktlarni o'zgartira oladi. */
  admin: boolean;
  botUrl: string | null;
}

export interface User {
  id: string;
  telegramId: number;
  displayName: string;
  username: string | null;
  language: 'uz' | 'ru';
}

/** Kirish sahifasi uchun: qaysi usullar yoqilgan. */
export interface AuthOptions {
  telegram: boolean;
  /** Faqat lokal ishlab chiqishda: botsiz kirish. */
  devLogin: boolean;
}

export interface TelegramStart {
  code: string;
  botUrl: string;
  expiresAt: string;
}

export type TelegramStatus =
  | { status: 'pending'; botUrl: string; expiresAt: string }
  | { status: 'ok'; user: User }
  | { status: 'expired' };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Ma'lumot o'zgarganda (saqlash, bekor qilish, tahrirlash) ochiq sahifalar qayta yuklanadi. */
export const dataChanged = new EventTarget();

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

/** Joriy do'kon — har so'rovda serverga yuboriladi (ShopProvider o'rnatadi). */
let currentShopId: string | null = null;
export function setCurrentShopId(id: string | null) {
  currentShopId = id;
}
export const getCurrentShopId = () => currentShopId;

/** Qaysi hisobda ishlanyapti: o'ziniki yoki u xodim bo'lgan egasiniki. */
let currentAccount: string | null = null;
export function setCurrentAccount(id: string | null) {
  currentAccount = id;
}
let onAccountLost: () => void = () => {};
export function setAccountLostHandler(fn: () => void) {
  onAccountLost = fn;
}

/** Yozmaydigan yoki sahifa o'zi yangilaydigan so'rovlar: boshqa sahifalarni qayta yuklatmaydi. */
const QUIET = /^\/(supply\/.+\/(slots|labels|done)|reviews(?!\/switch$).*|promos.*|contacts|reports\/own-expenses|suggestions|staff.*|admin\/.+|invites\/.+)$/;

/** Serverning o'zi 60 soniyada javob beradi; undan keyin kutish foydasiz. */
const READ_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 65_000;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  const account = currentAccount;
  try {
    res = (method === 'GET' && (await takeBoot(path, currentShopId, account))) || await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', ...(currentShopId ? { 'x-shop-id': currentShopId } : {}), ...(account ? { 'x-account': account } : {}) },
      body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
      signal: AbortSignal.timeout(method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new ApiError(0, 'TIMEOUT', method === 'GET' ? tr`Server uzoq javob bermayapti. Bir ozdan keyin qaytadan urinib ko'ring.` : tr`Server uzoq javob bermadi. Sahifani yangilab, saqlangan-saqlanmaganini tekshiring.`);
    }
    throw new ApiError(0, 'OFFLINE', tr`Internet aloqasi yo'q. Aloqani tekshirib, qaytadan urinib ko'ring.`);
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
    if (data?.error?.code === 'ACCOUNT_LOST' && account && account === currentAccount) onAccountLost();
    throw new ApiError(
      res.status,
      data?.error?.code ?? 'UNKNOWN',
      data?.error?.message ? translate(data.error.message) : tr`Server javob bermadi (${res.status}). Bir ozdan keyin qaytadan urinib ko'ring.`,
    );
  }
  // Javob o'rniga boshqa narsa keldi (masalan, Wi-Fi'ning kirish sahifasi) yoki yarmida uzildi: bo'sh ma'lumot deb ko'rsatilmaydi.
  if (data === null) throw new ApiError(0, 'OFFLINE', tr`Internet aloqasi yo'q. Aloqani tekshirib, qaytadan urinib ko'ring.`);
  if (method !== 'GET' && !path.startsWith('/auth/') && path !== '/reports/collect' && !QUIET.test(path)) dataChanged.dispatchEvent(new Event('change'));
  return data as T;
}

export interface LowStockItem {
  productId: string;
  productName: string;
  productImage: string | null;
  variant: VariantWithStock;
}

export interface Overview {
  totals: Stock;
  transit: number;
  productCount: number;
  variantCount: number;
  low: LowStockItem[];
  /** Bugun Uzumdan avtomatik kelganlar (dona). */
  uzumToday: { to_uzum: number; sold_fbo: number; sold_fbs: number; returned: number };
}

export interface BatchInput {
  type: MovementType;
  location?: Location | null;
  /** `cost` — omborga qo'shishda bitta dona tannarxi (SKU tannarxi yangilanadi). */
  /** `price` — Uzumdan tashqari sotuvda bitta donasi necha so'mdan. */
  items: { variantId: string; quantity?: number; counted?: number; cost?: number; price?: number }[];
  /** Uzumdan tashqari sotuv: qayerda. */
  channel?: SaleChannel;
  date?: string;
  note?: string;
}

export interface BatchResult {
  movements: Movement[];
  changes: { variantId: string; before: Stock; after: Stock }[];
}

export interface RecordResult {
  movement: Movement;
  before: Stock;
  after: Stock;
}

export interface MovementInput {
  variantId: string;
  type: MovementType;
  quantity?: number;
  counted?: number;
  location?: Location | null;
  note?: string;
  date?: string;
}

export interface VariantForm {
  code: string;
  attributes: Attribute[];
  initialOwn?: number;
  initialUzum?: number;
}

export interface ProductForm {
  name: string;
  lowStockThreshold: number;
}

export interface SyncReport {
  catalogSkus: number;
  linked: number;
  documents: number;
  changes: Record<UzumEventStatus, number>;
  /** To'liq aylana tugadimi (aks holda — yana chaqirish kerak). */
  done: boolean;
  /** Uzumdan avtomatik qo'shilgan SKU'lar. */
  imported: number;
}

/** Uzum holati joriy do'kon uchun: shopLinked — bu do'kon Uzumdagi do'kon bilan bog'langanmi. */
export type UzumShopStatus = UzumStatus & { shopLinked: boolean };

/** Telegram bildirishnomalari sozlamasi (server/services/notifications.ts). */
export interface NotifyStatus {
  lang: Lang;
  /** Toshkent vaqti bo'yicha soat. */
  hour: number;
  /** Shuncha kun ichida tugaydiganlar haqida. */
  days: number;
  /** Serverda bot tokeni bormi. */
  available: boolean;
  lastSentAt: string | null;
  lastError: string | null;
}

const id = (s: string) => encodeURIComponent(s);
const supplyPath = (shopId: string, invoiceId?: number | string) => `/supply/${id(shopId)}${invoiceId === undefined ? '' : `/${id(String(invoiceId))}`}`;

export interface StaffInput {
  name: string;
  sections: StaffSection[];
  shopIds: string[];
}

export interface PriceItem {
  variantId: string;
  costPrice?: number | null;
  salePrice?: number | null;
  /** Yangi tannarx oldingi sotuvlarga ham (xato tuzatish). */
  costForAll?: boolean;
  /** Yozish boshlangandagi tannarx: yozilayotganda saqlangan chala sonlar tarixga tushmaydi. */
  costFrom?: number | null;
  /** `costForAll` ni qaytarish uchun: server bergan oldingi tarix. */
  costHistory?: CostHistory;
}

export const api = {
  me: () => request<{ user: User }>('GET', '/auth/me'),
  authOptions: () => request<AuthOptions>('GET', '/auth/options'),
  telegramStart: () => request<TelegramStart>('POST', '/auth/telegram/start'),
  telegramStatus: () => request<TelegramStatus>('GET', '/auth/telegram/status'),
  devLogin: () => request<{ user: User }>('POST', '/auth/dev-login'),
  logout: () => request<{ ok: true }>('POST', '/auth/logout'),

  shops: () => request<{ shops: ShopWithStats[]; current: string; supply: boolean; needsKey: boolean; closed: TariffPage[]; account: { id: string; sections: StaffSection[] | null } }>('GET', '/shops'),
  renameShop: (shopId: string, name: string) => request<{ shop: ShopWithStats }>('PATCH', `/shops/${id(shopId)}`, { name }),

  // Xodimlar va taklif
  accounts: () => request<{ accounts: WorkAccount[] }>('GET', '/accounts'),
  staff: () => request<{ staff: StaffMember[] }>('GET', '/staff'),
  addStaff: (input: StaffInput) => request<{ member: StaffMember; token: string }>('POST', '/staff', input),
  updateStaff: (staffId: string, input: StaffInput) => request<{ member: StaffMember }>('PUT', `/staff/${id(staffId)}`, input),
  renewInvite: (staffId: string) => request<{ member: StaffMember; token: string }>('POST', `/staff/${id(staffId)}/invite`),
  removeStaff: (staffId: string) => request<{ ok: true }>('DELETE', `/staff/${id(staffId)}`),
  invite: (token: string) => request<{ invite: StaffInvite }>('GET', `/invites/${id(token)}`),
  acceptInvite: (token: string) => request<{ account: string }>('POST', `/invites/${id(token)}`),

  // Sharhlarga avtojavob
  /** Obuna, balans va to'ldirish havolasi. `changed` — ochiq do'konlar o'zgardi. */
  tariff: () => request<TariffView & { changed: boolean }>('GET', '/tariff'),
  startTrial: (id: TariffId) => request<TariffView>('POST', '/tariff/trial', { id }),
  /** Sotuvdagi paketlar, kirmagan odamga ham ochiq. */
  packages: () => request<{ packages: Packages }>('GET', '/packages'),
  savePackages: (packages: Packages) => request<{ packages: Packages }>('PUT', '/admin/packages', { packages }),
  vips: (q: string) => request<VipsView>('GET', `/admin/vips?q=${encodeURIComponent(q)}`),
  /** `until` — shu vaqtgacha (ms), null — muddatsiz. `q` — ochiq turgan qidiruv, javobda natijasi ham yangilanadi. */
  setVip: (input: { id: number; on: boolean; until?: number | null; note?: string | null; q: string }) => request<VipsView>('PUT', '/admin/vips', input),
  /** `price` — odam ko'rgan summa, `requestId` — takror yuborilsa ikkinchi marta yechilmaydi. */
  buyTariff: (input: { id: TariffId; months: Months; price: number; requestId: string }) => request<TariffView>('POST', '/tariff/buy', input),
  cancelTariff: (amount: number) => request<TariffView>('POST', '/tariff/cancel', { amount }),
  reviews: (fresh = false) => request<ReviewsOverview>('GET', `/reviews${fresh ? '?fresh=1' : ''}`),
  /** `price` — foydalanuvchi rozi bo'lgan summa. */
  switchReviews: (shopIds: string[], on: boolean, price: number) => request<{ ok: true }>('PUT', '/reviews/switch', { shopIds, on, price }),
  saveReply: (shopIds: string[], rating: Rating, patch: Partial<Record<ReplyLang, string | null>> & { enabled?: boolean }) => request<{ ok: true }>('PUT', '/reviews', { shopIds, rating, ...patch }),
  waitingReviews: (shopId: string) => request<{ reviews: WaitingReview[]; more: boolean }>('GET', `/reviews/${id(shopId)}/waiting`),
  recentReviews: (shopId: string) => request<{ reviews: RecentReview[]; more: boolean }>('GET', `/reviews/${id(shopId)}/recent`),
  promos: (fresh = false) => request<PromosOverview>('GET', `/promos${fresh ? '?fresh=1' : ''}`),
  savePromos: (shopId: string, patch: { on: boolean }) => request<{ ok: true }>('PUT', `/promos/${id(shopId)}`, patch),
  setPromoLimits: (shopId: string, limits: PromoLimits) => request<{ ok: true }>('PUT', `/promos/${id(shopId)}/limits`, limits),
  promoSale: (shopId: string, saleId: number, opts: { suitable?: boolean; page?: number; q?: string } = {}) =>
    request<PromoSale>('GET', `/promos/${id(shopId)}/sales/${saleId}?${new URLSearchParams({ ...(opts.suitable ? { suitable: '1' } : {}), ...(opts.page ? { page: String(opts.page) } : {}), ...(opts.q ? { q: opts.q } : {}) })}`),
  promoSkus: (shopId: string, saleId: number, productId: number) => request<{ skus: PromoSku[] }>('GET', `/promos/${id(shopId)}/sales/${saleId}/products/${productId}`),
  putPromo: (shopId: string, saleId: number, productId: number, body: { prices: { skuId: number; price: number }[]; title: string; change: boolean }) =>
    request<{ ok: true }>('PUT', `/promos/${id(shopId)}/sales/${saleId}/products/${productId}`, body),
  removePromo: (shopId: string, saleId: number, productId: number) => request<{ ok: true }>('DELETE', `/promos/${id(shopId)}/sales/${saleId}/products/${productId}`),
  setPromoProduct: (shopId: string, productId: number, on: boolean) => request<{ ok: true }>('PUT', `/promos/${id(shopId)}/products/${productId}`, { on }),
  contacts: () => request<ContactsView>('GET', '/contacts'),
  saveContacts: (contacts: Contacts) => request<ContactsView>('PUT', '/contacts', contacts),
  suggest: (kind: SuggestionKind, text: string) => request<{ ok: true }>('POST', '/suggestions', { kind, text }),
  replyReview: (shopId: string, reviewId: number, text: string) => request<{ ok: true }>('POST', `/reviews/${id(shopId)}/reply`, { reviewId, text }),

  overview: () => request<Overview>('GET', '/overview'),

  products: (opts: { all?: boolean } = {}) => request<{ products: ProductWithStock[] }>('GET', `/products${opts.all ? '?all=1' : ''}`),
  taxRate: () => request<{ rate: number | null }>('GET', '/settings/tax'),
  setTaxRate: (rate: number | null) => request<{ rate: number | null }>('PUT', '/settings/tax', { rate }),
  salesReport: (q: Period & { all?: boolean }) =>
    request<{ report: SalesReport }>('GET', `/reports/sales?to=${id(q.to)}${q.from ? `&from=${id(q.from)}` : ''}${q.by ? `&by=${q.by}` : ''}${q.all ? '&all=1' : ''}`),
  money: (q: Period) => request<{ report: MoneyReport }>('GET', `/reports/money?to=${id(q.to)}${q.from ? `&from=${id(q.from)}` : ''}${q.by ? `&by=${q.by}` : ''}`),
  saveOwnExpenses: (own: OwnExpense[]) => request<{ own: OwnExpense[] }>('PUT', '/reports/own-expenses', { own }),
  /** Ulanishdan oldingi sotuvlarni yig'ish; `done: false` — davom ettirish uchun yana chaqiriladi. */
  payouts: () => request<{ plan: PayoutPlan }>('GET', '/reports/payouts'),
  savePayoutSchedule: (schedule: PayoutSchedule) => request<{ plan: PayoutPlan }>('PUT', '/reports/payouts', { schedule }),
  collectPast: () => request<{ done: boolean; percent: number }>('POST', '/reports/collect'),
  /** `closed` — obunada yo'q: faqat nechta topilmagani. */
  lost: (opts: { all: boolean }) => request<{ report: LostReport; closed?: undefined } | { report: null; closed: { linked: boolean; at: string | null; units: number } }>('GET', `/lost${opts.all ? '?all=1' : ''}`),
  /** Uzum hujjatlarini o'qish; `done: false` — davom ettirish uchun yana chaqiriladi. */
  lostScan: () => request<{ done: boolean }>('POST', '/lost/scan'),
  requisites: () => request<{ requisites: Requisites | null }>('GET', '/settings/requisites'),
  saveRequisites: (requisites: Requisites | null) => request<{ requisites: Requisites | null }>('PUT', '/settings/requisites', { requisites }),
  setLostClaims: (items: ({ skuId: number; scheme: LostScheme } & LostClaim)[], opts: { all: boolean }) =>
    request<{ report: LostReport }>('PUT', `/lost/claims${opts.all ? '?all=1' : ''}`, { items }),
  /** Ariza fayli yuklab olindi: ichidagi SKU va donalar. */
  noteLostFile: (items: { skuId: number; scheme: LostScheme; units: number }[], opts: { all: boolean }) =>
    request<{ report: LostReport }>('PUT', `/lost/file${opts.all ? '?all=1' : ''}`, { items }),
  setLostPrices: (items: { skuId: number; scheme: LostScheme; price: number | null }[], opts: { all: boolean }) =>
    request<{ report: LostReport }>('PUT', `/lost/prices${opts.all ? '?all=1' : ''}`, { items }),
  product: (productId: string) => request<{ product: ProductWithStock }>('GET', `/products/${id(productId)}`),
  createProduct: (input: ProductForm & { variants: VariantForm[] }) =>
    request<{ product: ProductWithStock }>('POST', '/products', input),
  updateProduct: (productId: string, patch: Partial<ProductForm & { archived: boolean }>) =>
    request<{ product: ProductWithStock }>('PATCH', `/products/${id(productId)}`, patch),
  addVariant: (productId: string, input: VariantForm) =>
    request<{ product: ProductWithStock }>('POST', `/products/${id(productId)}/variants`, input),
  updateVariant: (
    variantId: string,
    patch: Partial<{ code: string; attributes: Attribute[]; archived: boolean; costPrice: number | null; salePrice: number | null }>,
  ) =>
    request<{ product: ProductWithStock }>('PATCH', `/variants/${id(variantId)}`, patch),

  movements: (q: { productId?: string; variantId?: string; type?: MovementType | ''; limit?: number; offset?: number }) => {
    const params = new URLSearchParams();
    if (q.productId) params.set('productId', q.productId);
    if (q.variantId) params.set('variantId', q.variantId);
    if (q.type) params.set('type', q.type);
    if (q.limit) params.set('limit', String(q.limit));
    if (q.offset) params.set('offset', String(q.offset));
    return request<{ movements: Movement[]; hasMore: boolean }>('GET', `/movements?${params}`);
  },
  recordMovement: (input: MovementInput) => request<RecordResult>('POST', '/movements', input),
  voidMovement: (movementId: string) => request<RecordResult>('POST', `/movements/${id(movementId)}/void`),
  recordBatch: (input: BatchInput) => request<BatchResult>('POST', '/movements/batch', input),
  voidBatch: (ids: string[]) => request<{ voided: number }>('POST', '/movements/void', { ids }),

  /** Bir nechta SKU tannarxi/narxini birdan (Excel'dan import). null — o'chirish. */
  updatePrices: (items: PriceItem[]) =>
    request<{ updated: number; costHistory?: Record<string, CostHistory> }>('POST', '/variants/prices', { items }),

  // Uzumga ta'minlash: nakladnoy, vaqti, taymslot qidirish, nakleyka
  supplies: () => request<{ supplies: Supply[] }>('GET', '/supply'),
  supplySearches: () => request<SupplySearches>('GET', '/supply/searches'),
  supply: (shopId: string, invoiceId: number | string) => request<{ supply: Supply }>('GET', supplyPath(shopId, invoiceId)),
  supplyAccess: (shopId: string, fresh = false) => request<SupplyAccess>('GET', `${supplyPath(shopId)}/access${fresh ? '?fresh=1' : ''}`),
  /** Sellerbox raqami qaysi do'konlarda xodim. */
  shopAccess: (fresh = false) => request<ShopAccess>('GET', `/supply/access${fresh ? '?fresh=1' : ''}`),
  supplySlots: (shopId: string, q: { lines: SupplyLine[] } | { invoiceId: number }) =>
    request<{ stock: SupplyStock | null; slots: SupplySlot[] }>('POST', `${supplyPath(shopId)}/slots`, q),
  /** `requestId` bir xil bo'lsa, takror yuborish ikkinchi nakladnoy yaratmaydi. */
  createSupply: (shopId: string, input: { requestId: string; stockId: number; lines: SupplyLine[]; timeFrom?: number; days?: string[] }) =>
    request<{ supply: Supply }>('POST', supplyPath(shopId), input),
  setSupplyTime: (shopId: string, invoiceId: number, timeFrom: number) => request<{ supply: Supply }>('PUT', `${supplyPath(shopId, invoiceId)}/time`, { timeFrom }),
  searchSupplyTime: (shopId: string, invoiceId: number, days: string[]) => request<{ supply: Supply }>('PUT', `${supplyPath(shopId, invoiceId)}/search`, { days }),
  stopSupplySearch: (shopId: string, invoiceId: number) => request<{ supply: Supply }>('DELETE', `${supplyPath(shopId, invoiceId)}/search`),
  setSupplyDone: (shopId: string, invoiceId: number, done: SupplyStep[]) => request<{ done: SupplyStep[] }>('PUT', `${supplyPath(shopId, invoiceId)}/done`, { done }),
  cancelSupply: (shopId: string, invoiceId: number) => request<{ ok: true }>('DELETE', supplyPath(shopId, invoiceId)),
  supplyAct: (shopId: string, invoiceId: number) => request<{ pdf: string }>('GET', `${supplyPath(shopId, invoiceId)}/act`),
  labelTypes: () => request<{ types: LabelType[] }>('GET', '/supply/labels/types'),
  labels: (shopId: string, input: { typeId: number; lines: SupplyLine[]; part: number }) =>
    request<{ pdf: string; parts: number }>('POST', `${supplyPath(shopId)}/labels`, input),
  /** Uzumdagi sotuv narxi. `strikeFrom` — xaridorga chizilgan eski narx. */
  setUzumPrices: (items: { variantId: string; price: number; strikeFrom?: number }[]) => request<{ updated: number }>('PUT', '/uzum/prices', { items }),

  uzumStatus: () => request<UzumShopStatus>('GET', '/uzum/status'),
  uzumSync: () => request<{ report: SyncReport; status: UzumShopStatus }>('POST', '/uzum/sync'),
  uzumSetSyncFrom: (date: string) => request<UzumShopStatus>('PUT', '/uzum/sync-from', { date }),
  /** O'z Uzum API kalitini ulash yoki almashtirish. Kalit serverda shifrlanadi va qaytarilmaydi. */
  uzumConnect: (apiKey: string) => request<{ shops: Shop[]; status: UzumShopStatus }>('PUT', '/uzum/key', { apiKey }),
  uzumDisconnect: () => request<{ ok: true }>('DELETE', '/uzum/key'),
  notifications: () => request<NotifyStatus>('GET', '/notifications'),
  saveNotifications: (patch: Partial<Pick<NotifyStatus, 'lang' | 'hour' | 'days'> & PlanSettings>) => request<NotifyStatus>('PUT', '/notifications', patch),
  testNotification: () => request<NotifyStatus>('POST', '/notifications/test'),
  uzumEvents: (statuses?: UzumEventStatus[], limit?: number) =>
    request<{ events: UzumEvent[] }>(
      'GET',
      `/uzum/events?${new URLSearchParams({ ...(statuses ? { status: statuses.join(',') } : {}), ...(limit ? { limit: String(limit) } : {}) })}`,
    ),
};
