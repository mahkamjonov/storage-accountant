// Uzum Seller OpenAPI mijozi. Hujjat: https://api-seller.uzum.uz/api/seller-openapi/swagger/swagger-ui/
// Faqat ilovaga kerakli endpointlar va maydonlar. Sinxronlash `UzumApi` interfeysiga tayanadi —
// testlarda soxta (fake) mijoz ishlatiladi.

export interface RawShop {
  id: number;
  name?: string;
}

export interface RawSku {
  skuId: number;
  skuTitle?: string;
  skuFullTitle?: string;
  productTitle?: string;
  article?: string | null;
  sellerItemCode?: string | null;
  barcode?: number | string | null;
  characteristics?: string | null;
  quantityActive?: number | null;
  /** Butun davrda sotilgani (FBS bilan birga, qaytganlarsiz) va brakka chiqarilgani. */
  quantitySold?: number | null;
  quantityDefected?: number | null;
  archived?: boolean;
  previewImage?: string | null;
  /** Sotuv narxi (Uzum bersa). */
  price?: number | string | null;
  /** Kabinetdagi tannarx (Uzum bersa). */
  purchasePrice?: number | string | null;
  /** Komissiya, foiz (Uzum bersa). */
  commission?: number | string | null;
}

export interface RawProductCard {
  productId: number;
  title?: string;
  previewImg?: string | null;
  /** Kartochka holati: ARCHIVED / DELETED — Uzumda arxivda. */
  status?: { value?: string | null } | null;
  skuList?: RawSku[];
}

export interface RawInvoiceSku {
  id: number;
  skuTitle?: string;
  quantityToStock?: number | null;
  quantityAccepted?: number | null;
  purchasePrice?: number | null;
}

/** Sotuvchi Uzum kabinetida yozgan tannarx, so'm; yozilmagan bo'lsa — 0 yoki yo'q. */
export type UzumSkuCost = Pick<RawInvoiceSku, 'purchasePrice'>;

export interface RawInvoiceProduct {
  id: number;
  productTitle?: string;
  skuTitle?: string;
  quantityToStock?: number | null;
  skuForInvoiceDtoList?: RawInvoiceSku[] | null;
}

export interface RawInvoice {
  id: number;
  shopId?: number;
  invoiceNumber?: number | null;
  dateCreated?: string | number | null;
  dateAccepted?: string | null;
  status?: string | null;
  invoiceStatus?: { value?: string | null; text?: string | null } | null;
  totalToStock?: number | null;
  totalAccepted?: number | null;
  productForInvoiceDto?: RawInvoiceProduct[] | null;
}

export interface RawReturnItem {
  id: number;
  skuId?: number | null;
  amount?: number | null;
  /** Haqiqatda yig'ib berilgani. */
  packedAmount?: number | null;
  skuTitle?: string;
  productTitle?: string;
}

export interface RawReturn {
  id: number;
  dateCreated?: string | number | null;
  completedDate?: string | null;
  canceledDate?: string | null;
  status?: string | null;
  type?: string | null;
  externalNumber?: string | null;
  returnItems?: RawReturnItem[] | null;
}

export interface RawOrderItem {
  id: number;
  orderId?: number;
  status?: string | null;
  date?: number | string | null;
  skuTitle?: string;
  sellerSkuCode?: string | null;
  productTitle?: string;
  /** Faqat FBS buyurtma qatorida bor. */
  skuId?: number | null;
  shopId?: number;
  /** Sof son: qaytganlar allaqachon ayirilgan (summa = sellPrice × amount bilan tekshirilgan). */
  amount?: number | null;
  /** Qaytgan son. Olishdan oldin bekor qilinganlar ham shu yerda keladi — ularni `dateIssued` ajratadi. */
  amountReturns?: number | null;
  /** Qaytish sababi: ruscha matn ("Не подошёл размер") yoki kod (BAD_QUALITY). */
  returnCause?: string | null;
  cancelled?: number | null;
  /** Xaridorga berilgan vaqt; berilmagan bo'lsa — yo'q. */
  dateIssued?: number | string | null;
  /** Bitta dona narxi, so'm (hujjatda `sellerPrice` deb yozilgan, aslida shunday keladi). */
  sellPrice?: number | null;
  /** Butun qator bo'yicha sotuvchiga tegadigan summa: narx × son − komissiya − yetkazish. */
  sellerProfit?: number | null;
  /** Uzum komissiyasi va yetkazish haqi, so'm — butun qator uchun. */
  commission?: number | null;
  logisticDeliveryFee?: number | null;
  /** 1 dona tannarxi, sotuvchi Uzum kabinetida yozgani bo'yicha; yozilmagan bo'lsa — 0. */
  purchasePrice?: number | null;
}

/** Uzum xarajati (saqlash, reklama, yetkazish...). Summa = paymentPrice × amount. */
export interface RawExpense {
  id: number;
  name?: string | null;
  source?: string | null;
  code?: string | null;
  sellerId?: number | null;
  /** 0 yoki yo'q — butun hisobga tegishli. */
  shopId?: number | null;
  paymentPrice?: number | null;
  amount?: number | null;
  status?: string | null;
  /** OUTCOME — ushlangan, INCOME — qaytarilgan. */
  type?: string | null;
  dateCreated?: number | string | null;
  dateService?: number | string | null;
}

export interface RawFbsOrder {
  id: number;
  status?: string | null;
  /** FBS yoki DBS — ikkalasida ham tovar sotuvchining o'z omboridan jo'natiladi. */
  scheme?: string | null;
  shopId?: number;
  dateCreated?: string | number | null;
  /** Uzumga topshirilgani: yo'lga chiqqan yoki berish punktiga yetgan vaqt. */
  deliveringDate?: string | number | null;
  deliveredToDeliveryPointDate?: string | number | null;
  returnDate?: string | number | null;
  orderItems?: RawOrderItem[] | null;
}

/** FBS/DBS buyurtma holatlari (Uzum API'da holatsiz so'rov bo'sh qaytadi, shuning uchun har biri alohida so'raladi). */
export const FBS_STATUSES = [
  'CREATED',
  'PACKING',
  'PENDING_DELIVERY',
  'DELIVERING',
  'DELIVERED',
  'ACCEPTED_AT_DP',
  'DELIVERED_TO_CUSTOMER_DELIVERY_POINT',
  'COMPLETED',
  'PENDING_CANCELLATION',
  'CANCELED',
  'RETURNED',
] as const;

export interface UzumApi {
  shops(): Promise<RawShop[]>;
  productsPage(shopId: number, page: number, size: number): Promise<{ productList: RawProductCard[]; totalProductsAmount?: number }>;
  /** Barcha do'konlarning FBO yetkazib berish nakladnoylari (tarkibi bilan). size ≤ 50. */
  invoicesPage(page: number, size: number): Promise<RawInvoice[]>;
  /** Nakladnoy tarkibi (agar ro'yxatda kelmagan bo'lsa). */
  invoiceProducts(shopId: number, invoiceId: number): Promise<RawInvoiceProduct[]>;
  /** Qaytarish nakladnoylari (Uzum → sotuvchi), tarkibi bilan. size ≤ 50. */
  returnsPage(page: number, size: number): Promise<RawReturn[]>;
  /** Sotuvlar (buyurtma qatorlari). */
  ordersPage(q: { shopIds: number[]; dateFrom: number; dateTo: number; page: number; size: number }): Promise<{
    orderItems: RawOrderItem[];
    totalElements?: number;
  }>;
  /** FBS/DBS buyurtmalari (sotuvchi o'z omboridan jo'natadi), sanalar ms'da; sanasiz — butun davr. size ≤ 50. */
  fbsOrdersPage(q: { shopIds: number[]; status: string; dateFrom?: number; dateTo?: number; page: number; size: number }): Promise<RawFbsOrder[]>;
  /** Uzum xarajatlari, yangidan eskiga. Sana — `dateCreated` bo'yicha. */
  expensesPage(q: { shopIds: number[]; dateFrom: number; dateTo: number; page: number; size: number }): Promise<RawExpense[]>;
}

export interface RawLabelType {
  id: number;
  title?: string | null;
  /** "ThermalPrinter" yoki varaqqa. */
  printType?: string | null;
  length?: number | null;
  width?: number | null;
}

/** Sotuvchi bosganda bajariladigan amallar (sinxronlash bularni ishlatmaydi). */
export interface UzumActions {
  labelTypes(): Promise<RawLabelType[]>;
  /** QR nakleykalar, PDF. Bir martada 100 tagacha SKU, har biridan 100 tagacha. */
  printLabels(shopId: number, data: { skuId: number; amount: number; barcodeTypeId: number }[]): Promise<Uint8Array>;
  /** Bitta kartochka SKU'larining Uzumdagi narxi. */
  sendPrices(shopId: number, productId: number, skuList: { skuId: number; fullPrice: number; sellPrice: number }[]): Promise<void>;
}

export class UzumApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const BASE_URL = 'https://api-seller.uzum.uz/api/seller-openapi';

export class HttpUzumApi implements UzumApi, UzumActions {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = BASE_URL,
    private readonly timeoutMs = 20_000,
    private readonly minGapMs = 400,
    /** Bitta o'qishda qayta urinishlarga ketadigan eng ko'p vaqt (sahifa kutib turgan chaqiruvda qisqa). */
    private readonly maxWaitMs = 60_000,
  ) {}

  private nextAt = 0;

  /** Uzum tez-tez so'rovlarni cheklaydi (429) — so'rovlar orasida kamida `minGapMs` pauza. */
  private async pace(): Promise<void> {
    const wait = this.nextAt - Date.now();
    this.nextAt = Math.max(Date.now(), this.nextAt) + this.minGapMs;
    if (wait > 0) await sleep(wait);
  }

  private async get<T>(path: string, query: Record<string, string | number | number[] | undefined> = {}): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) for (const item of v) url.searchParams.append(k, String(item));
      else url.searchParams.set(k, String(v));
    }

    const giveUp = Date.now() + this.maxWaitMs;
    const canWait = (ms: number) => Date.now() + ms < giveUp;
    for (let attempt = 0; ; attempt++) {
      await this.pace();
      let res: Response;
      try {
        res = await fetch(url, {
          headers: { Authorization: this.apiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch {
        if (attempt < 2 && canWait(1000 * (attempt + 1))) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        throw new UzumApiError(0, "Uzum serveriga ulanib bo'lmadi. Internet aloqasini tekshiring.");
      }
      // Juda ko'p so'rov (Uzum cheklovi) yoki vaqtinchalik xato — kutib, qayta urinamiz.
      const pause = Math.min(1500 * 2 ** attempt, 15_000);
      if (res.status === 429 && attempt < 6 && canWait(pause)) {
        await sleep(pause);
        continue;
      }
      if (res.status >= 500 && attempt < 2 && canWait(2000 * (attempt + 1))) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      if (res.status === 429) {
        throw new UzumApiError(429, "Uzum hozir juda ko'p so'rov deyapti. Bir necha daqiqadan keyin qayta yangilang.");
      }
      if (res.status === 401 || res.status === 403) {
        throw new UzumApiError(res.status, "Uzum API kaliti qabul qilinmadi. Kalitni tekshiring yoki Uzum kabinetida yangisini yarating.");
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        // Manzil va javob matni — jurnalga, sotuvchiga tushunarli gap.
        console.error(`Uzum ${res.status} ${path}: ${text.slice(0, 200)}`);
        throw new UzumApiError(res.status, `Uzum hozir ma'lumot bermayapti (xato ${res.status}). Birozdan keyin o'zimiz yana urinamiz.`);
      }
      return (await res.json()) as T;
    }
  }

  /** O'zgartiruvchi so'rov hech qachon o'zi takrorlanmaydi: javob kelmasa ham bajarilgan bo'lishi mumkin. */
  private async post(path: string, body: unknown, accept = 'application/json'): Promise<Response> {
    await this.pace();
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        method: 'POST',
        headers: { Authorization: this.apiKey, Accept: accept, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new UzumApiError(0, "Uzumdan javob kelmadi. Birozdan keyin tekshirib ko'ring.");
    }
    if (res.ok) return res;
    if (res.status === 401) throw new UzumApiError(401, 'Uzum API kaliti qabul qilinmadi. Profilda yangisini kiriting.');
    if (res.status === 403) throw new UzumApiError(403, "Uzum API kalitingizda bu ish uchun ruxsat yo'q. Kabinetda ruxsati bor yangi kalit yaratib, Profilda almashtiring.");
    if (res.status === 429) throw new UzumApiError(429, "Uzum hozir juda ko'p so'rov deyapti. Bir daqiqadan keyin qayta urinib ko'ring.");
    throw new UzumApiError(res.status, errorText(await res.text().catch(() => '')) ?? `Uzum rad etdi (${res.status}).`);
  }

  async labelTypes(): Promise<RawLabelType[]> {
    const data = await this.get<{ barcodeLabelTypes?: RawLabelType[]; payload?: { barcodeLabelTypes?: RawLabelType[] } }>('/v1/product/barcodes/types');
    return data.barcodeLabelTypes ?? data.payload?.barcodeLabelTypes ?? [];
  }

  async printLabels(shopId: number, data: { skuId: number; amount: number; barcodeTypeId: number }[]): Promise<Uint8Array> {
    const res = await this.post(`/v1/product/shop/${shopId}/barcodes/print`, { data }, 'application/pdf');
    return new Uint8Array(await res.arrayBuffer());
  }

  async sendPrices(shopId: number, productId: number, skuList: { skuId: number; fullPrice: number; sellPrice: number }[]): Promise<void> {
    await this.post(`/v1/product/${shopId}/sendPriceData`, { productId, skuList });
  }

  async shops(): Promise<RawShop[]> {
    const data = await this.get<RawShop[] | { payload?: RawShop[] }>('/v1/shops');
    return Array.isArray(data) ? data : (data.payload ?? []);
  }

  async productsPage(shopId: number, page: number, size: number) {
    const data = await this.get<{ productList?: RawProductCard[]; totalProductsAmount?: number }>(`/v1/product/shop/${shopId}`, {
      page,
      size,
    });
    return { productList: data.productList ?? [], totalProductsAmount: data.totalProductsAmount };
  }

  async invoicesPage(page: number, size: number): Promise<RawInvoice[]> {
    return unwrapList(await this.get<unknown>('/v1/invoice', { page, size }));
  }

  async invoiceProducts(shopId: number, invoiceId: number): Promise<RawInvoiceProduct[]> {
    return unwrapList(await this.get<unknown>(`/v1/shop/${shopId}/invoice/products`, { invoiceId }));
  }

  async returnsPage(page: number, size: number): Promise<RawReturn[]> {
    return unwrapList(await this.get<unknown>('/v1/return', { page, size }));
  }

  async ordersPage(q: { shopIds: number[]; dateFrom: number; dateTo: number; page: number; size: number }) {
    const data = await this.get<{ orderItems?: RawOrderItem[]; totalElements?: number; payload?: { orderItems?: RawOrderItem[]; totalElements?: number } }>(
      '/v1/finance/orders',
      { shopIds: q.shopIds, dateFrom: q.dateFrom, dateTo: q.dateTo, page: q.page, size: q.size, group: 'false' },
    );
    const body = data.payload ?? data;
    return { orderItems: body.orderItems ?? [], totalElements: body.totalElements };
  }

  async fbsOrdersPage(q: { shopIds: number[]; status: string; dateFrom?: number; dateTo?: number; page: number; size: number }) {
    return fetchFbsOrdersPage((path, query) => this.get(path, query), q);
  }

  async expensesPage(q: { shopIds: number[]; dateFrom: number; dateTo: number; page: number; size: number }): Promise<RawExpense[]> {
    const data = await this.get<{ payload?: { payments?: RawExpense[] } }>('/v1/finance/expenses', {
      shopIds: q.shopIds,
      dateFrom: q.dateFrom,
      dateTo: q.dateTo,
      page: q.page,
      size: q.size,
    });
    return data.payload?.payments ?? [];
  }
}

export async function fetchFbsOrdersPage(
  get: <T>(path: string, query: Record<string, string | number | number[] | undefined>) => Promise<T>,
  q: { shopIds: number[]; status: string; dateFrom?: number; dateTo?: number; page: number; size: number },
): Promise<RawFbsOrder[]> {
  // Bu so'rovda sana SEKUNDDA (moliya so'rovlarida ms). ms yuborilsa, Uzum xato bermaydi — jimgina bo'sh ro'yxat qaytaradi.
  const seconds = (ms: number | undefined) => (ms === undefined ? undefined : Math.floor(ms / 1000));
  const data = await get<{ payload?: { orders?: RawFbsOrder[] } }>('/v2/fbs/orders', {
    shopIds: q.shopIds,
    status: q.status,
    dateFrom: seconds(q.dateFrom),
    dateTo: seconds(q.dateTo),
    page: q.page,
    size: q.size,
  });
  return data.payload?.orders ?? [];
}

/** Uzum xato matni: { errors: [{ message }] } yoki { message }. */
function errorText(text: string): string | null {
  try {
    const body = JSON.parse(text) as { message?: unknown; errors?: { message?: unknown; detailMessage?: unknown }[] };
    const first = body.errors?.[0];
    const message = first?.detailMessage ?? first?.message ?? body.message;
    return typeof message === 'string' && message.trim() ? message.trim().slice(0, 300) : null;
  } catch {
    return null;
  }
}

/** Ba'zi javoblar ro'yxat, ba'zilari { payload: [...] } ko'rinishida keladi. */
function unwrapList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    const payload = (data as { payload?: unknown }).payload;
    if (Array.isArray(payload)) return payload as T[];
    if (payload && typeof payload === 'object') return [payload as T];
  }
  return [];
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
