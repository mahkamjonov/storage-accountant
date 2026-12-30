// Biznes oqimlari: kartochkalar, variantlar, harakatlar, qoldiq. Faqat Repository interfeysi va domain funksiyalariga tayanadi.
import {
  addDays,
  adjustmentFromCount,
  allowsLocation,
  chargeDays,
  checkVoid,
  combineForecasts,
  onSale,
  computeStock,
  isValidPrice,
  pricingOf,
  emptySales,
  EMPTY_STOCK,
  FORECAST_WINDOW_DAYS,
  formatRuleError,
  isIsoDate,
  isLowStock,
  isValidCount,
  isValidQuantity,
  isValidTax,
  makeStock,
  MAX_QUANTITY,
  MAX_TAX,
  periodReport,
  parseOwnExpenses,
  previousPeriod,
  costAt,
  nextCostHistory,
  MOVEMENT_TYPES,
  needsLocation,
  normalizeCode,
  normalizeDraft,
  previewMovement,
  saleFees,
  shopDays,
  salesForecast,
  sumStocks,
  todayIso,
  uzumThumbUrl,
  variantLabel,
  type Attribute,
  type CostHistory,
  type Period,
  type ExpenseTotals,
  type Location,
  type MoneyReport,
  type Movement,
  type MovementType,
  type OwnExpense,
  type PayoutPlan,
  type Product,
  type ProductWithStock,
  type ReportSku,
  type ReportSkuRow,
  type RuleError,
  type SaleLine,
  type SaleStats,
  type SalesReport,
  type Shop,
  type ShopWithStats,
  type Stock,
  type UzumEvent,
  type Variant,
  type VariantWithStock,
  isIncludedInCount,
  isOutside,
  SALE_CHANNELS,
  type OutsideSale,
  type SaleChannel,
} from '../../domain/index.ts';
import { lockOf, type MovementFilter, type NewMovement, type OwnedKind, type Repository, type SaleRow } from '../storage/repository.ts';
import { PAST_START, readPastMark } from './past.ts';
import { transitBySku } from '../integrations/uzum/transit.ts';

export class AppError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 502 | 503,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }

  static rule(error: RuleError): AppError {
    return new AppError(409, error.code, formatRuleError(error));
  }
}

export interface VariantInput {
  code?: unknown;
  attributes?: unknown;
  /** Boshlang'ich qoldiq (faqat yaratishda, ixtiyoriy). */
  initialOwn?: unknown;
  initialUzum?: unknown;
}

export interface ProductInput {
  name?: unknown;
  lowStockThreshold?: unknown;
}

export interface CreateProductInput extends ProductInput {
  variants?: unknown;
}

export interface RecordMovementInput {
  variantId?: unknown;
  type?: unknown;
  /** Sanab tuzatishdan boshqa turlar uchun. */
  quantity?: unknown;
  /** Faqat sanab tuzatish uchun: sanalgan haqiqiy son. */
  counted?: unknown;
  location?: unknown;
  note?: unknown;
  date?: unknown;
}

export interface RecordResult {
  movement: Movement;
  before: Stock;
  after: Stock;
}

export interface LowStockItem {
  productId: string;
  productName: string;
  productImage: string | null;
  variant: VariantWithStock;
}

export interface BatchInput {
  type?: unknown;
  location?: unknown;
  /**
   * [{ variantId, quantity }] yoki sanab tuzatishda [{ variantId, counted }].
   * Omborga qo'shishda ixtiyoriy `cost` — bitta dona tannarxi (SKU tannarxi yangilanadi).
   */
  items?: unknown;
  date?: unknown;
  note?: unknown;
  /** Uzumdan tashqari sotuv: qayerda. Unda har qatorda `price` (1 donasi necha so'mdan) ham bo'lishi shart. */
  channel?: unknown;
}

export interface BatchResult {
  movements: Movement[];
  changes: { variantId: string; before: Stock; after: Stock }[];
}

export interface MovementQuery {
  shopId?: string;
  productId?: string;
  variantId?: string;
  types?: MovementType[];
  limit?: number;
  offset?: number;
}

/** Avtomatik (Uzumdan) harakat yozish natijasi: yozilmasa — foydalanuvchiga tushunarli sabab. */
export type TryInsertResult = { ok: true; movement: Movement; after: Stock } | { ok: false; error: RuleError; before: Stock };

const DEFAULT_THRESHOLD = 10;
const MAX_TEXT = 200;
const MAX_NOTE = 500;
const MAX_VARIANTS = 200;

function bad(code: string, message: string): AppError {
  return new AppError(400, code, message);
}

function optionalText(value: unknown, max: number, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw bad('INVALID_INPUT', `${field} matn bo'lishi kerak.`);
  const t = value.replace(/\s+/g, ' ').trim();
  if (t.length > max) throw bad('TOO_LONG', `${field} juda uzun. ${max} belgidan qisqaroq yozing.`);
  return t === '' ? null : t;
}

function parseThreshold(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > MAX_QUANTITY) {
    throw bad('INVALID_THRESHOLD', '"Tugab qolmoqda" chegarasi 0 yoki undan katta butun son bo\'lsin.');
  }
  return n;
}

function parseInitial(value: unknown, label: string): number {
  if (value === undefined || value === null || value === '' || value === 0) return 0;
  if (!isValidCount(value)) throw bad('INVALID_INITIAL', `${label}: 0 yoki undan katta butun son kiriting.`);
  return value;
}

function parseLocation(value: unknown): Location | null {
  return value === 'own' || value === 'uzum' ? value : null;
}

function parseAttributes(value: unknown): Attribute[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw bad('INVALID_ATTRIBUTES', "Xususiyatlar noto'g'ri yuborildi.");
  const seen = new Set<string>();
  const result: Attribute[] = [];
  for (const raw of value) {
    const a = raw as { name?: unknown; value?: unknown };
    const name = optionalText(a?.name, 60, 'Xususiyat nomi');
    const val = optionalText(a?.value, 100, 'Xususiyat qiymati');
    if (!name || !val) continue;
    if (seen.has(name.toLowerCase())) throw bad('DUPLICATE_ATTRIBUTE', `"${name}" xususiyati ikki marta yozilgan.`);
    seen.add(name.toLowerCase());
    result.push({ name, value: val });
  }
  return result;
}

function attributesKey(attrs: readonly Attribute[]): string {
  return attrs.map((a) => `${a.name.toLowerCase()}=${a.value.toLowerCase()}`).join('|');
}

export function describeVariant(productName: string, variant: Pick<Variant, 'attributes' | 'code'>): string {
  const label = variantLabel(variant.attributes);
  return label ? `${productName} (${label})` : productName;
}

type StockListener = (variantIds: string[]) => Promise<void>;

function parsePrice(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' ? Number(value.replace(/\s/g, '')) : value;
  if (!isValidPrice(n)) throw bad('INVALID_PRICE', `${label}: 0 yoki undan katta butun son (so'm) kiriting.`);
  return n;
}

/** Shu do'kon xarajatlari qaysi sanadan boshlab to'liq yig'ilgan (yo'q — hali yig'ilmagan). */
/** O'tgan xarajatlar "Haftalik pul yechish haqi" alohida ajratilgandan keyin qayta o'qilgan. */
export const expenseNamesKey = (uzumShopId: number) => `uzum.expenseNames.${uzumShopId}`;
export const expensesFromKey = (uzumShopId: number) => `uzum.expensesFrom.${uzumShopId}`;
/** Do'kondagi SKU'larning oldingi tannarxlari: variant id → tarix. */
const costsKey = (shopId: string) => `costs.${shopId}`;
const taxKey = (userId: string) => `user.${userId}.taxRate`;
const ownExpensesKey = (userId: string) => `user.${userId}.ownExpenses`;
/** Moliya sahifasidagi Operatsiyalarda ko'pi bilan shuncha sotuv. */
const TAKEN_LIMIT = 100;

/** Kartochka hisoblari (komissiya, logistika, prognoz) shuncha kunlik sotuvdan chiqadi. */
const EVENT_DAYS = 365;

/** Uzumga ulangan, lekin katalogda ko'rinmayotgan SKU. */
const NO_UZUM_PRICES = { price: null, purchasePrice: null, commission: null };

/** Hodisa — haqiqiy sotuvmi: sotuvchi o'zi bekor qilgani va bekor qilingan FBS buyurtma kirmaydi. */
function isSale(e: SaleRow): boolean {
  if (e.kind !== 'sold' || (e.status === 'ignored' && !isIncludedInCount(e))) return false;
  return !(e.status === 'cancelled' && !e.sale && e.location === 'own');
}
const saleUnits = (e: SaleRow) => e.sale?.net ?? (e.status === 'cancelled' ? 0 : e.quantity);

interface CostChange {
  /** O'zgarishdan oldingi holati. */
  variant: Variant;
  cost: number | null | undefined;
  forAll?: boolean;
  history?: CostHistory;
  /** Yozish boshlangandagi tannarx (berilmasa — hozirgisi). */
  from?: number | null;
}

async function readCosts(repo: Repository, shopId: string): Promise<Record<string, CostHistory>> {
  const stored = await repo.getSetting(costsKey(shopId));
  return stored ? (JSON.parse(stored) as Record<string, CostHistory>) : {};
}

function parseCostHistory(v: unknown): CostHistory {
  const ok = Array.isArray(v) && v.length <= 1000 && v.every((r) => Array.isArray(r) && r.length === 2 && isIsoDate(r[0]) && isValidPrice(r[1]));
  if (!ok) throw bad('INVALID_PRICE', "Tannarx tarixi noto'g'ri.");
  return v as CostHistory;
}

export class InventoryService {
  private listeners: StockListener[] = [];

  constructor(
    private readonly repo: Repository,
    /** Prognoz uchun "bugun" (testlarda almashtiriladi). */
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Qoldiq o'zgarganda chaqiriladi (masalan, kutilayotgan Uzum hodisalarini qayta urinish uchun). */
  onStockChanged(listener: StockListener): void {
    this.listeners.push(listener);
  }

  /** Tinglovchilar kutiladi: javob qaytguncha bog'liq o'zgarishlar ham yozilib bo'ladi. Ularning xatosi asosiy amalni buzmaydi. */
  private async emitStockChanged(variantIds: string[]): Promise<void> {
    for (const l of this.listeners) {
      await l(variantIds).catch((err: unknown) => console.error("Qoldiq o'zgarishi tinglovchisida xato:", err));
    }
  }

  /** Yozish: faqat shu yozuvlar do'konlari band qilinadi, boshqa sotuvchilar kutmaydi. */
  private async write<T>(kind: OwnedKind, ids: string[], fn: (tx: Repository) => Promise<T>): Promise<T> {
    const shops = new Set((await this.repo.shopIdsOf(kind, [...new Set(ids)])).values());
    // Hech biri topilmasa, `fn`ning o'zi "topilmadi" deydi — baribir bitta nom kerak, aks holda hamma kutib qoladi.
    return this.repo.transaction(fn, shops.size ? [...shops].map(lockOf.shop) : 'none');
  }

  // ---------- O'qish ----------

  /**
   * `hideUzumArchived` — Uzumda arxivga olingan SKU'lar ko'rsatilmaydi; barcha SKU'lari arxivda bo'lgan kartochka ham.
   * (Bazadan hech narsa o'chirilmaydi — faqat ro'yxatda ko'rinmaydi.)
   */
  private async assemble(products: Product[], shopId: string, opts: { onlyProductId?: string; hideUzumArchived?: boolean } = {}): Promise<ProductWithStock[]> {
    const { onlyProductId, hideUzumArchived = false } = opts;
    const today = todayIso(this.now());
    const recentSince = addDays(today, -(FORECAST_WINDOW_DAYS - 1));
    // Uzum ma'lumoti (qoldiq, rasm) faqat shu do'konning Uzumdagi do'konidan olinadi.
    const [shop, variants] = await Promise.all([
      this.repo.getShop(shopId),
      this.repo.listVariants({ includeArchived: onlyProductId !== undefined, shopId, productId: onlyProductId }),
    ]);
    const uzumShopIds = shop?.uzumShopId != null ? [shop.uzumShopId] : [];
    const variantIds = variants.map((v) => v.id);
    // Qoldiq bazaning o'zida qo'shiladi; prognoz va komissiyaga oxirgi 30 kun yetarli, undan oldingisidan faqat xulosa olinadi.
    const [uzumSkus, transit, summaries, soldMoves, sales, earlier] = await Promise.all([
      this.repo.listUzumSkus({ uzumShopIds }),
      transitBySku(this.repo, uzumShopIds),
      this.repo.stockSummaries(variantIds),
      this.repo.listMovements({ variantIds, types: ['sold'], includeVoided: false, dateFrom: recentSince }).then((list) => list.filter((m) => !isOutside(m))),
      this.repo.listSales({ variantIds, dateFrom: recentSince }),
      this.repo.earlierSales(variantIds, addDays(today, -EVENT_DAYS), recentSince),
    ]);
    // Komissiya va yetkazish — haqiqiy sotuvlardan (Hisobotlardagi bilan bir xil sotuvlar).
    const salesByVariant = new Map<string, { date: string; sale: SaleStats | null; units: number }[]>();
    for (const [id, { last }] of earlier) if (last) salesByVariant.set(id, [{ ...last, units: last.sale.net }]);
    for (const e of sales) {
      if (e.variantId === null || !isSale(e)) continue;
      const line = { date: e.date, sale: e.sale, units: saleUnits(e) };
      const list = salesByVariant.get(e.variantId);
      if (list) list.push(line);
      else salesByVariant.set(e.variantId, [line]);
    }
    // Qoldiqqa yozilmagan, lekin haqiqatda bo'lgan sotuvlar sotuv tarixi (prognoz) uchun kerak: sanab qo'yilgan songa kirganlari
    // va qoldiq yetmagani uchun kutayotganlari. Kutayotganning yozuvi bo'lsa (soni o'zgargan), u harakatlarda allaqachon bor.
    const countedSales = new Map<string, Movement[]>();
    for (const e of sales) {
      if (e.variantId === null || e.quantity <= 0) continue;
      if (e.status === 'pending' ? e.movementId !== null : !isIncludedInCount(e)) continue;
      const m = { id: e.id, variantId: e.variantId, type: 'sold', quantity: e.quantity, date: e.date, voidedAt: null } as Movement;
      const list = countedSales.get(e.variantId);
      if (list) list.push(m);
      else countedSales.set(e.variantId, [m]);
    }
    const uzumQty = new Map(uzumSkus.map((s) => [s.skuId, s.quantityActive]));
    const uzumById = new Map(uzumSkus.map((s) => [s.skuId, s]));
    const uzumArchived = new Set(uzumSkus.filter((s) => s.archived).map((s) => s.skuId));
    // Kartochka rasmi: Uzum kartochkasi bo'yicha, bo'lmasa bog'langan SKU'lardan birinchisi.
    const imageByUzumProduct = new Map<number, string>();
    const imageBySku = new Map<number, string>();
    for (const s of uzumSkus) {
      const url = uzumThumbUrl(s.image);
      if (!url) continue;
      if (!imageByUzumProduct.has(s.productId)) imageByUzumProduct.set(s.productId, url);
      imageBySku.set(s.skuId, url);
    }
    const movesByVariant = new Map<string, Movement[]>();
    for (const m of soldMoves) {
      const list = movesByVariant.get(m.variantId);
      if (list) list.push(m);
      else movesByVariant.set(m.variantId, [m]);
    }
    const variantsByProduct = new Map<string, Variant[]>();
    for (const v of variants) {
      const list = variantsByProduct.get(v.productId);
      if (list) list.push(v);
      else variantsByProduct.set(v.productId, [v]);
    }

    const result: ProductWithStock[] = [];
    for (const p of products) {
      const all = variantsByProduct.get(p.id) ?? [];
      const fees = new Map(all.map((v) => [v.id, saleFees(salesByVariant.get(v.id) ?? [], recentSince)]));
      // Hali sotilmagan SKU uchun yetkazish — shu mahsulotning boshqa SKU'larinikidan (o'lchami odatda bir xil).
      const known = [...fees.values()].map((f) => f.logistics).filter((x): x is number => x !== null);
      const siblingLogistics = known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null;
      const shown = hideUzumArchived ? all.filter((v) => v.uzumSkuId === null || !uzumArchived.has(v.uzumSkuId)) : all;
      if (shown.length === 0 && all.length > 0) continue;
      const productImage =
        (p.uzumProductId != null ? imageByUzumProduct.get(p.uzumProductId) : undefined) ??
        all.map((v) => (v.uzumSkuId !== null ? imageBySku.get(v.uzumSkuId) : undefined)).find(Boolean) ??
        null;
      const vs: VariantWithStock[] = shown.map((v) => {
        const moves = movesByVariant.get(v.id) ?? [];
        const summary = summaries.get(v.id);
        const stock = summary ? makeStock(summary.own, summary.uzum) : EMPTY_STOCK;
        const lastMovementAt = summary?.lastAt ?? null;
        const firstDate = [summary?.firstDate, earlier.get(v.id)?.firstUnwritten].filter((d): d is string => Boolean(d)).sort()[0] ?? null;
        const uzumReported = v.uzumSkuId !== null ? (uzumQty.get(v.uzumSkuId) ?? null) : null;
        // Uzum hali qabul qilmagan nakladnoylardagi son (ilovadagi Uzumdagi qoldiqdan oshmaydi).
        const inTransit = v.uzumSkuId !== null ? Math.min(transit.get(v.uzumSkuId) ?? 0, Math.max(0, stock.uzum)) : 0;
        return {
          ...v,
          stock,
          // Hali hech qachon kelmagan variant "tugab qolmoqda" emas — u shunchaki hali yo'q.
          low: !v.archived && lastMovementAt !== null && isLowStock(stock, p.lowStockThreshold),
          lastMovementAt,
          uzumReported,
          transit: inTransit,
          incoming: v.uzumSkuId !== null ? (transit.get(v.uzumSkuId) ?? 0) : 0,
          image: (v.uzumSkuId !== null ? imageBySku.get(v.uzumSkuId) : undefined) ?? productImage,
          forecast: salesForecast(countedSales.has(v.id) ? [...moves, ...countedSales.get(v.id)!] : moves, stock, inTransit, today, firstDate),
          pricing: pricingOf(v, v.uzumSkuId !== null ? (uzumById.get(v.uzumSkuId) ?? NO_UZUM_PRICES) : null, fees.get(v.id), siblingLogistics),
          barcode: v.uzumSkuId !== null ? (uzumById.get(v.uzumSkuId)?.barcode ?? null) : null,
        };
      });
      const active = vs.filter((v) => !v.archived);
      const lastMovementAt = vs.reduce<string | null>(
        (at, v) => (v.lastMovementAt && (!at || v.lastMovementAt > at) ? v.lastMovementAt : at),
        null,
      );
      result.push({
        ...p,
        variants: vs,
        stock: active.length ? sumStocks(active.map((v) => v.stock)) : EMPTY_STOCK,
        low: active.some((v) => v.low),
        lastMovementAt,
        image: productImage,
        transit: active.reduce((n, v) => n + v.transit, 0),
        forecast: combineForecasts(active),
      });
    }
    return result;
  }

  // ---------- Do'konlar ----------

  /**
   * Barcha do'konlar (foydalanuvchidan qat'i nazar — faqat testlar va ichki ishlar uchun; HTTP qatlami UserInventory'ni
   * ishlatadi). Hali birorta bo'lmasa — bitta "Mening do'konim" yaratiladi.
   */
  async listShops(): Promise<ShopWithStats[]> {
    let shops = await this.repo.listShops();
    if (shops.length === 0) {
      await this.repo.transaction(async (tx) => {
        if ((await tx.listShops()).length === 0) await tx.createShop({ name: "Mening do'konim" });
      });
      shops = await this.repo.listShops();
    }
    const products = await this.repo.listProducts();
    return shops.map((s) => ({ ...s, productCount: products.filter((p) => p.shopId === s.id).length }));
  }

  async renameShop(id: string, name: unknown): Promise<Shop> {
    const clean = optionalText(name, 100, "Do'kon nomi");
    if (!clean) throw bad('NAME_REQUIRED', "Do'kon nomini yozing.");
    const shop = await this.repo.transaction((tx) => tx.updateShop(id, { name: clean }), lockOf.shop(id));
    if (!shop) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi.");
    return shop;
  }

  // ---------- Kartochkalar ----------

  async listProducts(shopId: string, opts: { includeArchived?: boolean } = {}): Promise<ProductWithStock[]> {
    const products = await this.repo.listProducts({ includeArchived: opts.includeArchived, shopId });
    return this.assemble(products, shopId, { hideUzumArchived: !opts.includeArchived });
  }

  async getProduct(id: string): Promise<ProductWithStock> {
    const product = await this.repo.getProduct(id);
    if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', "Mahsulot topilmadi. Ro'yxatdan qaytadan tanlang.");
    return (await this.assemble([product], product.shopId, { onlyProductId: id }))[0]!;
  }

  async overview(shopId: string): Promise<{ totals: Stock; transit: number; productCount: number; variantCount: number; low: LowStockItem[] }> {
    const products = await this.listProducts(shopId);
    const low: LowStockItem[] = [];
    for (const p of products) {
      for (const v of p.variants) if (v.low) low.push({ productId: p.id, productName: p.name, productImage: p.image, variant: v });
    }
    low.sort((a, b) => a.variant.stock.total - b.variant.stock.total);
    return {
      totals: products.length ? sumStocks(products.map((p) => p.stock)) : EMPTY_STOCK,
      transit: products.reduce((n, p) => n + p.transit, 0),
      productCount: products.length,
      variantCount: products.reduce((n, p) => n + p.variants.length, 0),
      low,
    };
  }

  // ---------- Kartochka va variantlar ----------

  /** Artikul shu do'konning boshqa variantida band emasligini tekshiradi. */
  private async assertCodeFree(repo: Repository, shopId: string, code: string | null, exceptVariantId?: string): Promise<void> {
    if (!code) return;
    const other = await repo.findVariantByCode(shopId, code);
    if (other && other.id !== exceptVariantId) {
      const product = await repo.getProduct(other.productId);
      throw new AppError(
        409,
        'CODE_TAKEN',
        `"${code}" artikuli allaqachon bor: ${describeVariant(product?.name ?? '', other)}. Boshqa artikul yozing.`,
      );
    }
  }

  private async insertInitialStock(repo: Repository, variantId: string, initialOwn: number, initialUzum: number) {
    const date = todayIso(this.now());
    // Boshlang'ich qoldiq "sanab tuzatish" sifatida yoziladi: sotuvchi bor narsani sanab kiritadi.
    for (const [location, counted] of [['own', initialOwn], ['uzum', initialUzum]] as const) {
      if (counted > 0) {
        await repo.insertMovement({
          variantId,
          type: 'adjustment',
          quantity: counted,
          location,
          direction: 'increase',
          countedQuantity: counted,
          note: "Boshlang'ich qoldiq",
          date,
        });
      }
    }
  }

  private parseVariantInputs(value: unknown) {
    const list = Array.isArray(value) && value.length > 0 ? value : [{}];
    if (list.length > MAX_VARIANTS) throw bad('TOO_MANY_VARIANTS', `Bitta kartochkada ${MAX_VARIANTS} tadan ko'p SKU bo'lmasin.`);
    const parsed = list.map((raw) => {
      const v = (raw ?? {}) as VariantInput;
      return {
        code: optionalText(v.code, MAX_TEXT, 'Artikul'),
        attributes: parseAttributes(v.attributes),
        initialOwn: parseInitial(v.initialOwn, "Omborimdagi boshlang'ich son"),
        initialUzum: parseInitial(v.initialUzum, "Uzumdagi boshlang'ich son"),
      };
    });
    const codes = new Set<string>();
    const combos = new Set<string>();
    for (const v of parsed) {
      const norm = normalizeCode(v.code);
      if (norm) {
        if (codes.has(norm)) throw bad('DUPLICATE_CODE', `"${v.code}" artikuli ikki SKU'da takrorlangan. Har biriga alohida artikul yozing.`);
        codes.add(norm);
      }
      const key = attributesKey(v.attributes);
      if (combos.has(key)) {
        throw bad('DUPLICATE_VARIANT', `"${variantLabel(v.attributes) || 'Asosiy'}" SKU ikki marta yozilgan.`);
      }
      combos.add(key);
    }
    return parsed;
  }

  async createProduct(shopId: string, input: CreateProductInput & { uzumProductId?: number | null }): Promise<ProductWithStock> {
    const name = optionalText(input.name, MAX_TEXT, 'Nom');
    if (!name) throw bad('NAME_REQUIRED', 'Mahsulot nomini yozing.');
    const lowStockThreshold = parseThreshold(input.lowStockThreshold) ?? DEFAULT_THRESHOLD;
    const variants = this.parseVariantInputs(input.variants);

    const id = await this.repo.transaction(async (tx) => {
      if (!(await tx.getShop(shopId))) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi. Sahifani yangilang.");
      for (const v of variants) await this.assertCodeFree(tx, shopId, v.code);
      const product = await tx.createProduct({ shopId, name, lowStockThreshold, uzumProductId: input.uzumProductId ?? null });
      for (const v of variants) {
        const variant = await tx.createVariant({ productId: product.id, code: v.code, attributes: v.attributes });
        await this.insertInitialStock(tx, variant.id, v.initialOwn, v.initialUzum);
      }
      return product.id;
    }, lockOf.shop(shopId));
    return this.getProduct(id);
  }

  async updateProduct(id: string, input: ProductInput & { archived?: unknown }): Promise<ProductWithStock> {
    const patch: Parameters<Repository['updateProduct']>[1] = {};
    if (input.name !== undefined) {
      const name = optionalText(input.name, MAX_TEXT, 'Nom');
      if (!name) throw bad('NAME_REQUIRED', 'Mahsulot nomini yozing.');
      patch.name = name;
    }
    const threshold = parseThreshold(input.lowStockThreshold);
    if (threshold !== undefined) patch.lowStockThreshold = threshold;
    if (input.archived !== undefined) patch.archived = input.archived === true;

    const updated = await this.write('product', [id], (tx) => tx.updateProduct(id, patch));
    if (!updated) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Mahsulot topilmadi.');
    return this.getProduct(id);
  }

  async addVariant(productId: string, input: VariantInput): Promise<ProductWithStock> {
    const [v] = this.parseVariantInputs([input]);
    await this.write('product', [productId], async (tx) => {
      const product = await tx.getProduct(productId);
      if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Mahsulot topilmadi.');
      await this.assertCodeFree(tx, product.shopId, v!.code);
      const existing = await tx.listVariants({ productId, includeArchived: true });
      if (existing.some((e) => attributesKey(e.attributes) === attributesKey(v!.attributes))) {
        throw new AppError(409, 'DUPLICATE_VARIANT', `"${variantLabel(v!.attributes) || 'Asosiy'}" SKU bu kartochkada allaqachon bor.`);
      }
      const variant = await tx.createVariant({ productId, code: v!.code, attributes: v!.attributes });
      await this.insertInitialStock(tx, variant.id, v!.initialOwn, v!.initialUzum);
    });
    return this.getProduct(productId);
  }

  async updateVariant(
    id: string,
    input: { code?: unknown; attributes?: unknown; archived?: unknown; costPrice?: unknown; salePrice?: unknown },
  ): Promise<ProductWithStock> {
    const productId = await this.write('variant', [id], async (tx) => {
      const variant = await tx.getVariant(id);
      if (!variant) throw new AppError(404, 'VARIANT_NOT_FOUND', 'SKU topilmadi.');
      const patch: Parameters<Repository['updateVariant']>[1] = {};
      if (input.code !== undefined) {
        patch.code = optionalText(input.code, MAX_TEXT, 'Artikul');
        const product = await tx.getProduct(variant.productId);
        await this.assertCodeFree(tx, product!.shopId, patch.code, id);
      }
      if (input.attributes !== undefined) {
        patch.attributes = parseAttributes(input.attributes);
        const siblings = await tx.listVariants({ productId: variant.productId, includeArchived: true });
        if (siblings.some((s) => s.id !== id && attributesKey(s.attributes) === attributesKey(patch.attributes!))) {
          throw new AppError(409, 'DUPLICATE_VARIANT', 'Bunday SKU bu kartochkada allaqachon bor.');
        }
      }
      if (input.archived !== undefined) patch.archived = input.archived === true;
      if (input.costPrice !== undefined) patch.costPrice = parsePrice(input.costPrice, 'Tannarx');
      if (input.salePrice !== undefined) patch.salePrice = parsePrice(input.salePrice, 'Sotuv narxi');
      await tx.updateVariant(id, patch);
      await this.keepCosts(tx, [{ variant, cost: patch.costPrice }]);
      return variant.productId;
    });
    return this.getProduct(productId);
  }

  /**
   * Bir nechta SKU tannarxi va narxini birdan yangilash (Excel'dan import). Hammasi yoziladi yoki hech biri.
   * Har qatorda `costPrice` va/yoki `salePrice`; null — o'chirish, berilmasa — o'zgarmaydi. Yangi tannarx bugundan amal
   * qiladi; `costForAll` — oldingi sotuvlarga ham (xato tuzatish), bunda o'chirilgan tarix qaytariladi va uni
   * `costHistory` bilan tiklash mumkin. `costFrom` — yozish boshlangandagi tannarx: son yozilayotganda o'zi saqlanib
   * turadi, chala son ("45", keyin "45 000") oldingi sotuvlarning tannarxi bo'lib qolmasin.
   */
  async updatePrices(items: unknown): Promise<{ updated: number; costHistory?: Record<string, CostHistory> }> {
    if (!Array.isArray(items) || items.length === 0) throw bad('ITEMS_REQUIRED', "O'zgaradigan narx yo'q.");
    if (items.length > MAX_VARIANTS) throw bad('TOO_MANY_ITEMS', `Bir martada ${MAX_VARIANTS} tadan ko'p qator kiritib bo'lmaydi.`);
    const rows = items as { variantId?: unknown; costPrice?: unknown; salePrice?: unknown; costForAll?: unknown; costHistory?: unknown; costFrom?: unknown }[];
    const ids = rows.flatMap((r) => (r && typeof r.variantId === 'string' ? [r.variantId] : []));
    return this.write('variant', ids, async (tx) => {
      let n = 0;
      const costs: CostChange[] = [];
      for (const row of rows) {
        if (!row || typeof row.variantId !== 'string') throw bad('VARIANT_REQUIRED', 'Mahsulotni tanlang.');
        const variant = await tx.getVariant(row.variantId);
        if (!variant) throw new AppError(404, 'VARIANT_NOT_FOUND', 'SKU topilmadi.');
        const name = variant.code ?? variantLabel(variant.attributes);
        const patch: Parameters<Repository['updateVariant']>[1] = {};
        if (row.costPrice !== undefined) patch.costPrice = parsePrice(row.costPrice, `${name}: tannarx`);
        if (row.salePrice !== undefined) patch.salePrice = parsePrice(row.salePrice, `${name}: narx`);
        if (patch.costPrice === undefined && patch.salePrice === undefined) continue;
        await tx.updateVariant(row.variantId, patch);
        costs.push({ variant, cost: patch.costPrice, forAll: row.costForAll === true, history: row.costHistory === undefined ? undefined : parseCostHistory(row.costHistory), from: row.costFrom === undefined ? undefined : parsePrice(row.costFrom, `${name}: tannarx`) });
        n += 1;
      }
      const removed = await this.keepCosts(tx, costs);
      return Object.keys(removed).length ? { updated: n, costHistory: removed } : { updated: n };
    });
  }

  /** Tannarx o'zgarishini tarixga yozadi: o'tgan davrlar foydasi o'zgarib ketmasin. `costForAll` o'chirgan tarixni qaytaradi. */
  private async keepCosts(tx: Repository, changes: CostChange[]): Promise<Record<string, CostHistory>> {
    const removed: Record<string, CostHistory> = {};
    const byShop = new Map<string, Record<string, CostHistory>>();
    const touched = new Set<string>();
    for (const { variant, cost, forAll, history, from } of changes) {
      if (cost === undefined) continue;
      const shopId = (await tx.getProduct(variant.productId))!.shopId;
      let all = byShop.get(shopId);
      if (!all) byShop.set(shopId, (all = await readCosts(tx, shopId)));
      const before = all[variant.id] ?? [];
      const next = history ?? (forAll ? [] : nextCostHistory(before, from === undefined ? variant.costPrice : from, cost, todayIso(this.now())));
      // Tarix bo'sh bo'lsa ham qaytariladi: usiz "Qaytarish" yangi o'zgarish deb yozilib, oldingi sotuvlar tiklanmasdi.
      if (forAll) removed[variant.id] = before;
      if (next === before || (!next.length && !before.length)) continue;
      if (next.length) all[variant.id] = next;
      else delete all[variant.id];
      touched.add(shopId);
    }
    for (const shopId of touched) await tx.setSetting(costsKey(shopId), JSON.stringify(byShop.get(shopId)));
    return removed;
  }

  // ---------- Harakatlar ----------

  async listMovements(q: MovementQuery): Promise<Movement[]> {
    const filter: MovementFilter = { types: q.types, limit: q.limit, offset: q.offset };
    if (q.variantId) filter.variantIds = [q.variantId];
    else if (q.productId) {
      filter.variantIds = (await this.repo.listVariants({ productId: q.productId, includeArchived: true })).map((v) => v.id);
    } else if (q.shopId) {
      filter.variantIds = (await this.repo.listVariants({ shopId: q.shopId, includeArchived: true })).map((v) => v.id);
    }
    return this.repo.listMovements(filter);
  }

  /**
   * Tanlangan davr uchun sotuv hisoboti. Sotuvlar — Uzum hodisalari (qoldiqqa yozilgan-yozilmaganidan qat'i nazar) va qo'lda kiritilgan
   * "Sotildi" yozuvlari. Sotuvchi o'zi bekor qilgan sotuv kirmaydi.
   */
  async salesReport(shopIds: string[], period: Period, opts: { wholeAccount?: boolean } = {}): Promise<SalesReport> {
    return (await this.readSales(shopIds, period, opts)).report;
  }

  /** Moliya: do'konlar va kunlar bo'yicha. Yig'indilarni sahifaning o'zi chiqaradi (domain/money.ts), do'kon almashsa so'rov ketmaydi. */
  async moneyReport(shopIds: string[], period: Period, opts: { wholeAccount: boolean; payouts: Promise<PayoutPlan>; ownerId: string }): Promise<MoneyReport> {
    const today = todayIso(this.now());
    const { report: r, lines, outside, shops, shopOfSku } = await this.readSales(shopIds, period, { wholeAccount: opts.wholeAccount });
    const ids = shops.map((s) => s.uzumShopId).filter((x): x is number => x !== null);
    const shopOf = (id: number) => shops.find((s) => s.uzumShopId === id)?.id ?? null;
    const year = `${today.slice(0, 4)}-01-01`;
    const p = r.previous;
    const [charges, before, orders, taken, revenue, own, payouts] = await Promise.all([
      this.repo.listUzumExpenses({ uzumShopIds: ids, from: r.from, to: r.to }),
      p ? this.repo.listUzumExpenses({ uzumShopIds: ids, from: p.from, to: p.to }) : [],
      this.repo.countOrders(ids, r.from, r.to),
      this.repo.listTaken(ids, r.from, r.to, TAKEN_LIMIT),
      opts.wholeAccount ? this.repo.revenueSince(ids, year) : null,
      this.getOwnExpenses(opts.ownerId),
      opts.payouts,
    ]);
    const mine = <T extends { uzumShopId: number }>(list: T[]) => list.map(({ uzumShopId, ...x }) => ({ ...x, shopId: shopOf(uzumShopId) ?? '' }));
    return {
      from: r.from,
      to: r.to,
      firstDate: r.firstDate,
      collecting: r.collecting,
      // Sotilmaganlari bu sahifada kerak emas.
      skus: r.skus.filter((s) => s.units > 0 || s.pricedUnits > 0 || s.issued > 0),
      days: shopDays(lines, shopOfSku, r.from, r.to),
      charges: r.expenses && chargeDays(charges, shopOf),
      previous: p && {
        from: p.from,
        to: p.to,
        days: shopDays(lines, shopOfSku, p.from, p.to),
        charges: p.expenses && chargeDays(before, shopOf),
        sure: p.costed.units > 0 && p.pricedUnits >= p.units && r.pricedUnits >= r.units && (p.expenses === null) === (r.expenses === null),
      },
      orders: mine(orders),
      taken: mine(taken),
      year: revenue === null ? null : { from: year, to: today, revenue: outside.reduce((n, s) => (s.date >= year ? n + s.revenue : n), revenue) },
      payouts,
      own,
      outside: outside.filter((s) => (s.date >= r.from && s.date <= r.to) || (p && s.date >= p.from && s.date <= p.to)),
      whole: opts.wholeAccount,
    };
  }

  /** Sotuvchining o'z xarajatlari (ijara, qadoq, ish haqi). */
  async getOwnExpenses(ownerId: string): Promise<OwnExpense[]> {
    const stored = await this.repo.getSetting(ownExpensesKey(ownerId));
    return stored ? (parseOwnExpenses(JSON.parse(stored)) ?? []) : [];
  }

  async setOwnExpenses(ownerId: string, shopIds: readonly string[], input: unknown): Promise<OwnExpense[]> {
    const list = parseOwnExpenses(input);
    if (!list) throw new AppError(400, 'INVALID_EXPENSES', "Xarajat noto'g'ri kiritilgan. Summa va sanani tekshiring.");
    // O'chirilgan do'konning eski xarajati ro'yxatda qolishi mumkin, begona do'konga yangisi yozilmaydi.
    const before = await this.getOwnExpenses(ownerId);
    if (list.some((e) => e.shopId !== null && !shopIds.includes(e.shopId) && !before.some((b) => b.id === e.id && b.shopId === e.shopId))) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi.");
    await this.repo.setSetting(ownExpensesKey(ownerId), list.length ? JSON.stringify(list) : null);
    return list;
  }

  private async readSales(shopIds: string[], period: Period, opts: { wholeAccount?: boolean }): Promise<{ report: SalesReport; lines: SaleLine[]; outside: OutsideSale[]; shops: Shop[]; shopOfSku: (sku: string) => string | undefined }> {
    const shops = (await Promise.all(shopIds.map((id) => this.repo.getShop(id)))).filter((s): s is Shop => s !== null);
    const uzumShopIds = shops.map((s) => s.uzumShopId).filter((x): x is number => x !== null);
    const today = todayIso(this.now());
    // Faqat tanlangan va solishtiriladigan davr o'qiladi; birinchi sotuv kuni alohida so'raladi.
    const to = period.to > today ? today : period.to;
    const dateFrom = period.from === null || period.from > to ? undefined : [period.from, previousPeriod(period.from, to, today, period.by).from].sort()[0];
    const [events, firstSale, products, variants, costs, past] = await Promise.all([
      uzumShopIds.length ? this.repo.listSales({ uzumShopIds, dateFrom, dateTo: to }) : [],
      this.repo.firstSaleDate(uzumShopIds),
      Promise.all(shops.map((s) => this.listProducts(s.id, { includeArchived: true }))).then((x) => x.flat()),
      Promise.all(shops.map((s) => this.repo.listVariants({ shopId: s.id, includeArchived: true }).then((vs) => vs.map((v) => ({ ...v, shopId: s.id }))))).then((x) => x.flat()),
      Promise.all(shops.map((s) => readCosts(this.repo, s.id))).then((x) => Object.assign({}, ...x) as Record<string, CostHistory>),
      Promise.all(uzumShopIds.map(async (id) => ({ sales: await readPastMark(this.repo, id), expenses: await this.repo.getSetting(expensesFromKey(id)) }))),
    ]);
    const moves = await this.repo.listMovements({ variantIds: variants.map((v) => v.id), types: ['sold'], includeVoided: false, source: 'manual' });

    const lines: SaleLine[] = [];
    const info = new Map<string, ReportSku>();
    const costOn = (sku: string, date: string) => {
      const now = info.get(sku)?.cost ?? null;
      return now === null ? null : costAt(costs[sku], now, date);
    };
    const hidden = new Set<string>();
    const shopOf = new Map(shops.map((s) => [s.uzumShopId, s.id]));
    for (const p of products) {
      for (const v of p.variants) {
        const now = onSale(v);
        info.set(v.id, { sku: v.id, shopId: p.shopId, name: p.name, attributes: v.attributes, code: v.code, now, image: v.image, cost: v.pricing.cost, uzumCost: v.pricing.costSource === 'uzum' });
        if (p.archived || v.archived) hidden.add(v.id);
      }
    }
    // Bekor qilingan (shu jumladan olib, qaytarilgan) buyurtma SKU'ga bog'lanmay saqlanadi — qaytarish alohida qator bo'lib
    // qolmasligi uchun SKU shu yerda sinxronlashdagi tartibda topiladi: Uzum raqami, keyin artikul.
    const byUzumSku = new Map(variants.filter((v) => v.uzumSkuId !== null).map((v) => [v.uzumSkuId, v.id]));
    const byCode = new Map(variants.filter((v) => v.code).map((v) => [`${v.shopId}:${normalizeCode(v.code)}`, v.id]));
    const findSku = (e: SaleRow): string | undefined =>
      byUzumSku.get(e.uzumSkuId) ??
      [e.sellerSkuCode, e.skuTitle].map((c) => (c ? byCode.get(`${shopOf.get(e.uzumShopId)}:${normalizeCode(c)}`) : undefined)).find(Boolean);
    for (const e of events) {
      if (!isSale(e)) continue;
      const code = e.sellerSkuCode ?? e.skuTitle;
      const sku = e.variantId ?? findSku(e) ?? `uzum:${e.uzumShopId}:${code ?? e.productTitle ?? ''}`;
      if (!info.has(sku)) {
        info.set(sku, { sku, shopId: shopOf.get(e.uzumShopId) ?? '', name: e.productTitle ?? code ?? 'Nomsiz mahsulot', attributes: code ? [{ name: 'SKU', value: code }] : [], code, now: 0, image: null, cost: null, uzumCost: false });
      }
      lines.push({ date: e.date, sku, units: saleUnits(e), sale: e.sale, cost: costOn(sku, e.date), manual: false });
    }
    const outside: OutsideSale[] = [];
    for (const m of moves) {
      if (!isOutside(m)) {
        lines.push({ date: m.date, sku: m.variantId, units: m.quantity, sale: null, manual: true });
        continue;
      }
      const s = info.get(m.variantId);
      const one = costOn(m.variantId, m.date);
      if (s) outside.push({ id: m.id, date: m.date, shopId: s.shopId, title: s.name, channel: m.channel!, units: m.quantity, revenue: (m.price ?? 0) * m.quantity, cost: one === null ? null : one * m.quantity, guess: s.uzumCost });
    }

    // Butun davr tanlansa, Uzumdagi birinchi sotuvdan oldingi tashqi sotuvlar ham kiradi.
    const first = [firstSale, ...(period.from === null ? outside.map((s) => s.date) : [])].filter((d) => d !== null).sort()[0] ?? null;
    const report = periodReport(lines, period, today, first);
    const totals = new Map(report.skus.map((s) => [s.sku, s]));
    const skus: ReportSkuRow[] = [];
    for (const s of info.values()) {
      const t = totals.get(s.sku);
      // Arxivdagi yoki tugagan va sotilmagan SKU hisobotda kerak emas.
      if (t && (t.units > 0 || t.returned > 0 || t.issued > 0)) skus.push({ ...s, ...t });
      else if (s.now > 0 && !hidden.has(s.sku)) skus.push({ ...s, ...emptySales() });
    }
    const whole = opts.wholeAccount ?? false;
    // Birinchi sotuvdan oldingi kunlar uchun xarajat yig'ilgan-yig'ilmagani ahamiyatsiz.
    const start = report.late ? report.firstDate! : firstSale !== null && firstSale > report.from ? firstSale : report.from;
    const [expenses, before] = await Promise.all([
      this.expensesIn(uzumShopIds, start, report.to, whole),
      report.previous && this.expensesIn(uzumShopIds, report.previous.from, report.previous.to, whole),
    ]);
    const collecting = past.some((x) => !x.sales) ? 'sales' : past.some((x) => x.expenses === null || x.expenses > PAST_START) ? 'expenses' : null;
    return { report: { ...report, skus, expenses, collecting, previous: report.previous && { ...report.previous, expenses: before } }, lines, outside, shops, shopOfSku: (sku) => info.get(sku)?.shopId };
  }

  /**
   * Uzum shu kunlarda ushlagan boshqa xarajatlar. Birorta do'konniki hali yig'ilmagan bo'lsa — null ("0" deb ko'rsatib bo'lmaydi).
   * Do'konga bo'linmagan xarajat (pul yechib olish haqi) faqat hamma do'kon birga ko'rilganda qo'shiladi.
   */
  private async expensesIn(uzumShopIds: number[], from: string, to: string, wholeAccount: boolean): Promise<ExpenseTotals | null> {
    const t: ExpenseTotals = { storage: 0, ads: 0, withdrawal: 0, other: 0, shared: 0 };
    if (uzumShopIds.length === 0) return t;
    const marks = await Promise.all(uzumShopIds.map((id) => this.repo.getSetting(expensesFromKey(id))));
    if (marks.some((m) => m === null || m.slice(0, 7) > from.slice(0, 7))) return null;
    for (const e of await this.repo.listUzumExpenses({ uzumShopIds, from, to })) {
      t[e.uzumShopId === null && !wholeAccount ? 'shared' : e.kind] += e.amount;
    }
    return t;
  }

  /** Sotuvdan to'lanadigan soliq foizi; null — hali so'ralmagan. */
  async getTaxRate(userId: string): Promise<number | null> {
    const stored = await this.repo.getSetting(taxKey(userId));
    return stored === null || stored === '' || !isValidTax(Number(stored)) ? null : Number(stored);
  }

  async setTaxRate(userId: string, rate: unknown): Promise<number | null> {
    if (rate !== null && !isValidTax(rate)) throw new AppError(400, 'INVALID_TAX', `Soliq foizi 0 dan ${MAX_TAX} gacha bo'lsin.`);
    await this.repo.setSetting(taxKey(userId), rate === null ? null : String(rate));
    return rate;
  }

  /** Bugungi (yoki berilgan kundagi) Uzumdan kelgan harakatlar xulosasi — bosh sahifa uchun. */
  async uzumToday(shopId: string, date = todayIso(this.now())): Promise<Record<'to_uzum' | 'sold_fbo' | 'sold_fbs' | 'returned', number>> {
    const variantIds = (await this.repo.listVariants({ shopId, includeArchived: true })).map((v) => v.id);
    const moves = await this.repo.listMovements({ variantIds, includeVoided: false, source: 'uzum', dateFrom: date, dateTo: date });
    const sum = { to_uzum: 0, sold_fbo: 0, sold_fbs: 0, returned: 0 };
    for (const m of moves) {
      if (m.type === 'to_uzum') sum.to_uzum += m.quantity;
      else if (m.type === 'sold') sum[m.location === 'own' ? 'sold_fbs' : 'sold_fbo'] += m.quantity;
      else if (m.type === 'returned') sum.returned += m.quantity;
    }
    return sum;
  }

  /** Variant va uning kartochkasi harakat uchun ochiqmi. */
  private async loadActiveVariant(repo: Repository, variantId: string): Promise<{ variant: Variant; product: Product }> {
    const variant = await repo.getVariant(variantId);
    const product = variant ? await repo.getProduct(variant.productId) : null;
    if (!variant || !product) {
      throw new AppError(404, 'VARIANT_NOT_FOUND', "Mahsulot topilmadi. Ro'yxatdan qaytadan tanlang.");
    }
    if (product.archived || variant.archived) {
      throw new AppError(409, 'ARCHIVED', 'Bu mahsulot arxivda. Avval uni arxivdan chiqaring.');
    }
    return { variant, product };
  }

  async recordMovement(input: RecordMovementInput): Promise<RecordResult> {
    if (typeof input.variantId !== 'string') throw bad('VARIANT_REQUIRED', 'Mahsulotni tanlang.');
    if (typeof input.type !== 'string' || !MOVEMENT_TYPES.includes(input.type as MovementType)) {
      throw bad('INVALID_TYPE', 'Harakat turini tanlang.');
    }
    const type = input.type as MovementType;
    const variantId = input.variantId;
    const location = allowsLocation(type) ? parseLocation(input.location) : null;
    if (needsLocation(type) && !location) throw AppError.rule({ code: 'LOCATION_REQUIRED' });
    const note = optionalText(input.note, MAX_NOTE, 'Izoh');
    const date = input.date === undefined || input.date === null || input.date === '' ? todayIso(this.now()) : input.date;
    if (!isIsoDate(date)) throw bad('INVALID_DATE', "Sanani to'g'ri tanlang.");

    const result = await this.write('variant', [variantId], async (tx) => {
      await this.loadActiveVariant(tx, variantId);
      const before = computeStock(await tx.listMovements({ variantIds: [variantId] }));

      let draft: Omit<NewMovement, 'variantId' | 'note' | 'date'>;
      if (type === 'adjustment') {
        const adj = adjustmentFromCount(before, location!, input.counted as number);
        if (!adj.ok) throw AppError.rule(adj.error);
        draft = { type, quantity: adj.quantity, direction: adj.direction, location, countedQuantity: input.counted as number };
      } else {
        if (!isValidQuantity(input.quantity)) throw AppError.rule({ code: 'INVALID_QUANTITY' });
        draft = { type, quantity: input.quantity, direction: null, location, countedQuantity: null };
      }

      const preview = previewMovement(before, draft);
      if (!preview.ok) throw AppError.rule(preview.error);

      const movement = await tx.insertMovement({ ...draft, variantId, note, date });
      return { movement, before, after: preview.after };
    });
    await this.emitStockChanged([variantId]);
    return result;
  }

  /**
   * Bir nechta variant uchun bitta turdagi harakat — bitta saqlashda (masalan, "Mahsulot keldi": Qora M 10, Qora L 15).
   * Hammasi yoziladi yoki birortasi ham yozilmaydi. Bo'sh qatorlar va sanab tuzatishda o'zgarmaganlari o'tkaziladi.
   */
  async recordBatch(input: BatchInput): Promise<BatchResult> {
    // "Ko'chirish" — olib tashlangan bir nechta ombor funksiyasidan qolgan tur: eski yozuvlar tarixda ko'rinadi, yangisi yozilmaydi.
    if (typeof input.type !== 'string' || !MOVEMENT_TYPES.includes(input.type as MovementType) || input.type === 'transfer') {
      throw bad('INVALID_TYPE', 'Harakat turini tanlang.');
    }
    const type = input.type as MovementType;
    const channel = type === 'sold' && input.channel != null ? (input.channel as SaleChannel) : null;
    if (channel !== null && !SALE_CHANNELS.includes(channel)) throw bad('INVALID_CHANNEL', 'Qayerda sotganingizni tanlang.');
    // Uzumdan tashqari sotuv doim o'z omboridan.
    const location = channel !== null ? 'own' : allowsLocation(type) ? parseLocation(input.location) : null;
    if (needsLocation(type) && !location) throw AppError.rule({ code: 'LOCATION_REQUIRED' });
    const note = optionalText(input.note, MAX_NOTE, 'Izoh');
    const date = input.date === undefined || input.date === null || input.date === '' ? todayIso(this.now()) : input.date;
    if (!isIsoDate(date)) throw bad('INVALID_DATE', "Sanani to'g'ri tanlang.");
    if (channel !== null && date > todayIso(this.now())) throw bad('INVALID_DATE', "Sotilgan kun bugundan keyin bo'lmaydi.");
    if (!Array.isArray(input.items)) throw bad('ITEMS_REQUIRED', 'Kamida bitta mahsulot sonini kiriting.');

    const rows = (input.items as { variantId?: unknown; quantity?: unknown; counted?: unknown; cost?: unknown; price?: unknown }[])
      .filter((r) => r && typeof r.variantId === 'string')
      .filter((r) => (type === 'adjustment' ? r.counted : r.quantity) !== undefined && (type === 'adjustment' ? r.counted : r.quantity) !== null);
    if (rows.length > MAX_VARIANTS) throw bad('TOO_MANY_ITEMS', `Bir martada ${MAX_VARIANTS} tadan ko'p qator kiritib bo'lmaydi.`);

    const result = await this.write('variant', rows.map((r) => r.variantId as string), async (tx) => {
      const out: BatchResult = { movements: [], changes: [] };
      for (const row of rows) {
        const variantId = row.variantId as string;
        const { variant, product } = await this.loadActiveVariant(tx, variantId);
        const name = describeVariant(product.name, variant);
        const before = computeStock(await tx.listMovements({ variantIds: [variantId] }));
        const cost = type === 'received' ? parsePrice(row.cost, `${name}: tannarx`) : null;
        const price = channel === null ? null : parsePrice(row.price, `${name}: narxi`);
        if (channel !== null && !price) throw bad('INVALID_PRICE', `${name}: necha pulga sotganingizni yozing.`);

        let draft: Omit<NewMovement, 'variantId' | 'note' | 'date'>;
        if (type === 'adjustment') {
          const adj = adjustmentFromCount(before, location!, row.counted as number);
          if (!adj.ok) {
            if (adj.error.code === 'NO_CHANGE') continue; // sanaganda o'sha son chiqdi — yozish shart emas
            throw new AppError(409, adj.error.code, `${name}: ${formatRuleError(adj.error)}`);
          }
          draft = { type, quantity: adj.quantity, direction: adj.direction, location, countedQuantity: row.counted as number };
        } else {
          if (!isValidQuantity(row.quantity)) throw new AppError(409, 'INVALID_QUANTITY', `${name}: ${formatRuleError({ code: 'INVALID_QUANTITY' })}`);
          draft = { type, quantity: row.quantity, direction: null, location, countedQuantity: null, channel, price };
        }
        const preview = previewMovement(before, draft);
        if (!preview.ok) throw new AppError(409, preview.error.code, `${name}: ${formatRuleError(preview.error)}`);
        const movement = await tx.insertMovement({ ...draft, variantId, note, date });
        if (cost !== null && cost !== variant.costPrice) {
          await tx.updateVariant(variantId, { costPrice: cost });
          await this.keepCosts(tx, [{ variant, cost }]);
        }
        out.movements.push(movement);
        out.changes.push({ variantId, before, after: preview.after });
      }
      if (out.movements.length === 0) {
        throw new AppError(
          400,
          'NOTHING_TO_SAVE',
          type === 'adjustment' ? "Sanagan sonlaringiz hisob bilan bir xil — tuzatish shart emas." : 'Kamida bitta mahsulot sonini kiriting.',
        );
      }
      return out;
    });
    await this.emitStockChanged(result.changes.map((c) => c.variantId));
    return result;
  }

  /** Bir nechta yozuvni birdan bekor qilish (masalan, "Mahsulot keldi"ni bekor qilish tugmasi). Hammasi yoki hech biri. */
  async voidBatch(ids: unknown): Promise<{ voided: number }> {
    if (!Array.isArray(ids) || ids.length === 0 || ids.some((x) => typeof x !== 'string')) {
      throw bad('INVALID_INPUT', "Bekor qilinadigan yozuvlar tanlanmagan.");
    }
    const variantIds = await this.write('movement', ids as string[], async (tx) => {
      const touched: string[] = [];
      for (const id of ids as string[]) {
        const movement = await tx.getMovement(id);
        if (!movement) throw new AppError(404, 'MOVEMENT_NOT_FOUND', "Yozuv topilmadi. Sahifani yangilab ko'ring.");
        if (movement.voidedAt !== null) continue;
        const check = checkVoid(computeStock(await tx.listMovements({ variantIds: [movement.variantId] })), movement);
        if (!check.ok) {
          const { variant, product } = await this.describeById(tx, movement.variantId);
          throw new AppError(409, check.error.code, `${describeVariant(product, variant)}: ${formatRuleError(check.error)}`);
        }
        await tx.voidMovement(id, new Date().toISOString());
        touched.push(movement.variantId);
      }
      return touched;
    });
    await this.emitStockChanged(variantIds);
    return { voided: variantIds.length };
  }

  private async describeById(tx: Repository, variantId: string): Promise<{ variant: Variant; product: string }> {
    const variant = (await tx.getVariant(variantId))!;
    const product = await tx.getProduct(variant.productId);
    return { variant, product: product?.name ?? '' };
  }

  /**
   * Tekshirib yozadi, lekin xato tashlamaydi — Uzumdan kelgan avtomatik harakatlar uchun.
   * Chaqiruvchi tranzaksiya ichida bo'lishi kerak.
   */
  async tryInsert(
    tx: Repository,
    input: Omit<NewMovement, 'direction' | 'countedQuantity' | 'location'> & { location?: Location | null },
  ): Promise<TryInsertResult> {
    const before = computeStock(await tx.listMovements({ variantIds: [input.variantId] }));
    const draft = normalizeDraft({ type: input.type, quantity: input.quantity, location: input.location ?? null, direction: null });
    const preview = previewMovement(before, draft);
    if (!preview.ok) return { ok: false, error: preview.error, before };
    const movement = await tx.insertMovement({ ...input, ...draft, countedQuantity: null });
    return { ok: true, movement, after: preview.after };
  }

  async voidMovement(id: string): Promise<RecordResult> {
    const result = await this.write('movement', [id], async (tx) => {
      const movement = await tx.getMovement(id);
      if (!movement) throw new AppError(404, 'MOVEMENT_NOT_FOUND', "Yozuv topilmadi. Sahifani yangilab ko'ring.");
      const before = computeStock(await tx.listMovements({ variantIds: [movement.variantId] }));
      const check = checkVoid(before, movement);
      if (!check.ok) throw AppError.rule(check.error);
      const voided = await tx.voidMovement(id, new Date().toISOString());

      // Uzumdan kelgan harakatni sotuvchi bekor qilsa — keyingi yangilashda qayta yozilmasin.
      if (movement.source === 'uzum') {
        const events = await tx.listUzumEvents({ variantId: movement.variantId });
        const event = events.find((e) => e.movementId === id);
        if (event) {
          const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = event;
          await tx.saveUzumEvent({ ...rest, status: 'ignored', reason: "Siz qo'lda bekor qildingiz" });
        }
      }
      return { movement: voided!, before, after: check.after };
    });
    await this.emitStockChanged([result.movement.variantId]);
    return result;
  }
}
