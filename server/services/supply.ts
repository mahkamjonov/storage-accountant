// Saytning o'zidan Uzumga ta'minlash: nakladnoy yaratish, vaqtini tanlash, taymslot qidirish, dalolatnoma, QR nakleyka va narx.
// Nakladnoy va vaqt — Sellerbox boti orqali (Uzumning rasmiy API'sida yo'q), nakleyka va narx — sotuvchining o'z API kaliti bilan.
import {
  MAX_LABELS,
  MAX_SUPPLY_SKUS,
  SUPPLY_STEPS,
  type LabelType,
  type Shop,
  type Supply,
  type ShopAccess,
  type SupplyAccess,
  type SupplyLine,
  type SupplySearch,
  type SupplySearches,
  type SupplySlot,
  type SupplyStep,
  type SupplyStock,
} from '../../domain/index.ts';
import type { SecretBox } from '../auth/secretBox.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { UzumApiError, type RawInvoiceProduct, type UzumActions } from '../integrations/uzum/client.ts';
import { invoiceSkuQuantities } from '../integrations/uzum/mapping.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import { readOpenInvoices } from '../integrations/uzum/transit.ts';
import { lockOf, type Repository, type StoredUzumKey } from '../storage/repository.ts';
import { AppError } from './inventory.ts';

const MAX_QTY = 999_999;
const MIN_PRICE = 1_000;
const MAX_PRICE = 1_000_000_000;
/** Shuncha nakladnoyning tarkibi va belgilari eslab qolinadi. */
const REMEMBERED = 60;

const settingKey = (userId: string) => `user.supply.${userId}`;

/** Saytda yaratilgan nakladnoy: tarkibi (skuId → son) va bajarilgan qadamlar. */
type Notes = Record<string, { skus?: Record<string, number>; done?: SupplyStep[] }>;

interface BotInvoice {
  id: number;
  shop_id: number;
  number: string;
  status: string;
  units: number | null;
  stock: SupplyStock | null;
  slot: SupplySlot | null;
  has_time: boolean;
  updates_left: number | null;
  search: SupplySearch | null;
}

type Actions = UzumActions & { invoiceProducts(shopId: number, invoiceId: number): Promise<RawInvoiceProduct[]> };

/** Kim ishlayapti: Telegram ID va o'z do'konlari (UserInventory tekshirgan). */
export interface Actor {
  id: string;
  telegramId: number;
  shops: Shop[];
}

const bad = (code: string, message: string) => new AppError(400, code, message);

/** Botning rad sababi — sotuvchi tushunadigan gap. */
function botError(err: SlotboxBotError): AppError {
  const e = (status: AppError['status'], code: string, message: string) => new AppError(status, code, message);
  switch (err.code) {
    case 'not_connected':
      return e(409, 'SUPPLY_ACCESS', "Sellerbox bu do'konda hali xodim emas.");
    case 'forbidden':
      return e(409, 'SUPPLY_ROLE', "Uzum ruxsat bermadi. Kabinetda Sellerbox xodimining rolini «Tovarlarni tayyorlash markazi xodimi»ga o'zgartiring.");
    case 'slot_taken':
      return e(409, 'SLOT_TAKEN', 'Bu vaqtni hozirgina boshqa sotuvchi band qildi. Boshqasini tanlang.');
    case 'no_stock':
      return e(409, 'NO_STOCK', "Uzum bu tovarlar uchun ombor taklif qilmadi. Ularni kabinetda tekshirib ko'ring.");
    case 'refused':
      return e(409, 'UZUM_REFUSED', `Uzum qabul qilmadi: ${err.detail ?? "sababini aytmadi"}`);
    case 'short':
      return e(409, 'SHORT', "Balansingiz yetmaydi. Telegram botimizda to'ldiring.");
    case 'watched_by_other':
      return e(409, 'WATCHED', 'Bu nakladnoyga taymslotni boshqa odam qidiryapti.');
    case 'too_many_days':
      return e(409, 'TOO_MANY_DAYS', `Ko'pi bilan ${Number(err.extra.limit) || 60} ta kun tanlang.`);
    case 'has_time':
      return e(409, 'HAS_TIME', "Bu nakladnoyning vaqti bor. Uni bo'sh vaqtga o'zgartirishingiz mumkin.");
    case 'too_late':
      return e(409, 'TOO_LATE', "Olib borishga oz qoldi: boshqa vaqt qidirishga ulgurmaymiz. Ochiq vaqtlardan tanlang.");
    case 'closed':
    case 'not_found':
      return e(409, 'CLOSED', "Bu nakladnoyni endi o'zgartirib bo'lmaydi: Uzum uni qabul qilgan yoki u bekor qilingan.");
    case 'unclear':
      return e(502, 'UNCLEAR', "Uzum javob bermadi: nakladnoy yaratilgan-yaratilmagani noma'lum. Yana yaratishdan oldin ro'yxatni tekshiring.");
    // SUPPLY_WAIT: sayt o'sha so'rovni o'zi takrorlaydi, bot unga ikkinchi nakladnoy yaratmaydi.
    case 'settling':
      return e(503, 'SUPPLY_WAIT', "Nakladnoy yaratildi, lekin Uzum uni hali ko'rsatmayapti. Bir daqiqadan keyin nakladnoylar ro'yxatida chiqadi, qayta yaratmang.");
    case 'busy':
      return e(503, 'BUSY', "Uzum hozir band. Bir daqiqadan keyin qayta urinib ko'ring.");
    case 'timeout':
      return e(503, 'SUPPLY_WAIT', "Uzum sekin javob beryapti. Birozdan keyin qayta urinib ko'ring.");
    case 'bad_request':
      return e(400, 'INVALID', "So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return e(503, 'SUPPLY_DOWN', "Uzum bilan aloqa yo'q. Birozdan keyin urinib ko'ring yoki Excel faylni oling.");
  }
}

function uzumError(err: UzumApiError): AppError {
  return new AppError(err.status >= 400 && err.status < 500 && err.status !== 429 ? 409 : 503, 'UZUM_REFUSED', err.message);
}

/** Botda to'g'ri balansni to'ldirish oynasini ochadigan havola (bot `/start balans`ni shunday tushunadi). */
export const topUpUrl = (botUsername: string | null) => botUsername && `https://t.me/${botUsername}?start=balans`;

export class SupplyService {
  constructor(
    private readonly repo: Repository,
    private readonly uzum: Pick<UzumSyncService, 'recordInvoice' | 'ownedShopIds'>,
    private readonly bot: SlotboxBot | null,
    private readonly actionsFor: ((apiKey: string) => Actions) | null,
    private readonly box: SecretBox,
    private readonly botUsername: string | null = null,
  ) {}

  /** Nakladnoyni saytda yaratsa bo'ladimi (bot serveri ulangan). Bo'lmasa, Excel fayl qoladi. */
  get available(): boolean {
    return this.bot !== null;
  }

  // ---------- Ruxsat va narx ----------

  async access(actor: Actor, shopId: string, fresh = false): Promise<SupplyAccess> {
    const { uzumShopId } = await this.shop(actor, shopId);
    const r = await this.ask<{
      shops: Record<string, { connected: boolean; free?: boolean; short?: number; package?: boolean }>;
      phone: string | null;
      price: number;
      balance: number;
      slots?: number;
      search_hours: number;
    }>(actor, 'access', { owned: [uzumShopId], fresh });
    const s = r.shops[String(uzumShopId)];
    return { connected: s?.connected ?? false, free: s?.free ?? false, package: s?.package ?? false, slots: r.slots ?? 0, short: s?.short ?? 0, phone: r.phone, price: r.price, balance: r.balance, searchHours: r.search_hours, topUpUrl: topUpUrl(this.botUsername) };
  }

  /** Hamma do'kon birdan ("Do'kon ulash"). Kalit ochmaydigan do'kon ro'yxatga kirmaydi. */
  async accessAll(actor: Actor, fresh = false): Promise<ShopAccess> {
    const owned = await this.owned(actor);
    if (!owned.length) await this.key(actor.id);
    const r = await this.ask<{ shops: Record<string, { connected: boolean }>; phone: string | null }>(actor, 'access', { owned, fresh });
    return {
      phone: r.phone,
      shops: actor.shops.flatMap((s) => (s.uzumShopId !== null && owned.includes(s.uzumShopId) ? [{ shopId: s.id, uzumShopId: s.uzumShopId, name: s.name, connected: r.shops[String(s.uzumShopId)]?.connected ?? false }] : [])),
    };
  }

  /** Sellerbox balansi: botdagi bilan bitta, saytda faqat ko'rinadi. */
  async balance(actor: Actor): Promise<{ balance: number; topUpUrl: string | null }> {
    const { balance } = await this.ask<{ balance: number }>(actor, 'balance', {});
    return { balance, topUpUrl: topUpUrl(this.botUsername) };
  }

  // ---------- Nakladnoylar ----------

  async list(actor: Actor): Promise<Supply[]> {
    if (!this.bot) return [];
    const owned = await this.owned(actor);
    if (!owned.length) {
      // Kalit eskirgan yoki olib tashlangan: bo'sh ro'yxat "nakladnoylaringiz yo'q" degani bo'lardi, sababi aytiladi.
      const linked = actor.shops.find((s) => s.uzumShopId !== null);
      if (linked) await this.shop(actor, linked.id);
      return [];
    }
    const { invoices } = await this.ask<{ invoices: BotInvoice[] }>(actor, 'invoices', { owned });
    return this.toSupplies(actor, invoices);
  }

  /** Menyudagi son va "oxirgi tekshiruv" uchun: tez-tez so'raladi, shuning uchun Uzumga bormaydi. */
  async searches(actor: Actor): Promise<SupplySearches> {
    const owned = this.bot ? await this.owned(actor) : [];
    if (!owned.length) return { active: [], found: [] };
    type Row = { id: number; shop_id: number };
    const r = await this.ask<{ active: (Row & { checked: number | null })[]; found: (Row & { at: number; from: number })[] }>(actor, 'searches', { owned });
    const shops = new Map(actor.shops.map((s) => [s.uzumShopId, s.id]));
    const mine = <T extends Row, U>(rows: T[], rest: (x: T) => U) => rows.flatMap((x) => (shops.has(x.shop_id) ? [{ id: x.id, shopId: shops.get(x.shop_id)!, ...rest(x) }] : []));
    return { active: mine(r.active, (x) => ({ checked: x.checked })), found: mine(r.found, (x) => ({ at: x.at, from: x.from })) };
  }

  async one(actor: Actor, shopId: string, invoiceId: number): Promise<Supply> {
    const { uzumShopId } = await this.shop(actor, shopId);
    const { invoice } = await this.ask<{ invoice: BotInvoice }>(actor, 'invoice', { shop_id: uzumShopId, invoice_id: invoiceId });
    const [supply] = await this.toSupplies(actor, [invoice]);
    if (supply!.lines) return supply!;
    // Kabinetda yaratilgan va hali o'qilmagan nakladnoy: tarkibi Uzumdan. Olib bo'lmasa, qolgani baribir ko'rinadi.
    const skus = await (await this.actions(actor.id)).invoiceProducts(uzumShopId, invoiceId).then(invoiceSkuQuantities, () => null);
    return { ...supply!, lines: skus && (await this.toLines(actor, shopId, skus)) };
  }

  /** Bo'sh vaqtlar: yangi nakladnoy uchun (`lines`) yoki borining vaqtini o'zgartirish uchun (`invoiceId`). */
  async slots(actor: Actor, shopId: string, q: { lines?: unknown; invoiceId?: unknown }): Promise<{ stock: SupplyStock | null; slots: SupplySlot[] }> {
    const { uzumShopId } = await this.shop(actor, shopId);
    if (q.invoiceId !== undefined) return this.ask(actor, 'slots', { shop_id: uzumShopId, invoice_id: idOf(q.invoiceId) });
    // Uzum bo'sh vaqtni ham nakladnoyning to'liq qatorlari bo'yicha beradi: narx va sonsiz so'rovni rad etadi.
    return this.ask(actor, 'slots', { shop_id: uzumShopId, items: await this.items(shopId, q.lines) });
  }

  /**
   * Yangi nakladnoy: vaqti bilan (`timeFrom`), taymslot qidirish bilan (`days`) yoki vaqtsiz. `requestId` — takror yuborilsa
   * ham bitta nakladnoy (bot eslab qoladi).
   */
  async create(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<Supply> {
    const { uzumShopId } = await this.shop(actor, shopId);
    if (typeof input.requestId !== 'string' || !/^[\w-]{8,64}$/.test(input.requestId)) throw bad('INVALID', "So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    const items = await this.items(shopId, input.lines);
    const { invoice } = await this.ask<{ invoice: BotInvoice }>(actor, 'create', {
      shop_id: uzumShopId,
      request_id: input.requestId,
      stock_id: idOf(input.stockId),
      items,
      ...(input.timeFrom != null ? { time_from: input.timeFrom } : {}),
      ...(input.days != null ? { days: input.days } : {}),
    });
    const skus = Object.fromEntries(items.map((i) => [String(i.sku), i.quantity]));
    await this.note(actor.id, invoice.id, (n) => ({ ...n, skus }));
    // Nakladnoy Uzumda bor: hisobga yozish xato bersa ham (keyingi yangilashda yoziladi) sotuvchiga "yaratilmadi" deyilmaydi.
    await this.record(invoice, uzumShopId, skus, false);
    return (await this.toSupplies(actor, [invoice]))[0]!;
  }

  /** Nakladnoy qatorlari Uzum kutgan ko'rinishda; tannarxi yo'q SKU bo'lsa — rad etiladi. */
  private async items(shopId: string, lines: unknown): Promise<{ sku: number; price: number; quantity: number }[]> {
    const goods = await this.goods(shopId, lines);
    const noCost = goods.filter((g) => !g.cost);
    if (noCost.length) throw bad('COST_REQUIRED', `Uzum tannarxsiz tovarni qabul qilmaydi: ${noCost.slice(0, 3).map((g) => g.name).join(', ')}.`);
    return goods.map((g) => ({ sku: g.skuId, price: g.cost!, quantity: g.quantity }));
  }

  setTime(actor: Actor, shopId: string, invoiceId: number, timeFrom: unknown): Promise<Supply> {
    return this.change(actor, shopId, invoiceId, 'set_time', { time_from: timeFrom });
  }

  search(actor: Actor, shopId: string, invoiceId: number, days: unknown): Promise<Supply> {
    return this.change(actor, shopId, invoiceId, 'search', { days });
  }

  stopSearch(actor: Actor, shopId: string, invoiceId: number): Promise<Supply> {
    return this.change(actor, shopId, invoiceId, 'stop_search', {});
  }

  async cancel(actor: Actor, shopId: string, invoiceId: number): Promise<void> {
    const { uzumShopId } = await this.shop(actor, shopId);
    await this.ask(actor, 'cancel', { shop_id: uzumShopId, invoice_id: invoiceId });
    const skus = (await this.notes(actor.id))[String(invoiceId)]?.skus ?? (await readOpenInvoices(this.repo, [uzumShopId]))[String(invoiceId)] ?? {};
    await this.record({ id: invoiceId, number: '' }, uzumShopId, skus, true);
  }

  /** Yuborish dalolatnomasi, PDF (base64). */
  async act(actor: Actor, shopId: string, invoiceId: number): Promise<{ pdf: string }> {
    const { uzumShopId } = await this.shop(actor, shopId);
    const { pdf } = await this.ask<{ pdf: string }>(actor, 'act', { shop_id: uzumShopId, invoice_id: invoiceId });
    return { pdf };
  }

  async setDone(actor: Actor, invoiceId: number, done: unknown): Promise<{ done: SupplyStep[] }> {
    if (!Array.isArray(done)) throw bad('INVALID', "Noto'g'ri qiymat.");
    const steps = SUPPLY_STEPS.filter((s) => done.includes(s));
    await this.note(actor.id, invoiceId, (n) => ({ ...n, done: steps }));
    return { done: steps };
  }

  // ---------- QR nakleyka va narx (sotuvchining API kaliti bilan) ----------

  async labelTypes(actor: Actor): Promise<LabelType[]> {
    const types = await this.official(actor.id, (api) => api.labelTypes());
    return types.map((t) => ({ id: t.id, title: t.title?.trim() || `${t.length} × ${t.width}`, length: t.length ?? 0, width: t.width ?? 0, thermal: /thermal/i.test(t.printType ?? '') }));
  }

  /** Nakleykalar bo'lagi: Uzum bir so'rovda 100 ta SKU va har biridan 100 tadan ko'p bermaydi. `parts` — jami nechta bo'lak. */
  async labels(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<{ pdf: string; parts: number }> {
    const { uzumShopId } = await this.shop(actor, shopId);
    const typeId = idOf(input.typeId);
    const goods = await this.goods(shopId, input.lines);
    const parts: { skuId: number; amount: number; barcodeTypeId: number }[][] = [];
    for (let from = 0; goods.some((g) => g.quantity > from) && from < MAX_QTY; from += MAX_LABELS) {
      parts.push(goods.filter((g) => g.quantity > from).map((g) => ({ skuId: g.skuId, amount: Math.min(MAX_LABELS, g.quantity - from), barcodeTypeId: typeId })));
    }
    const part = parts[Number(input.part ?? 0)];
    if (!part) throw bad('INVALID', "Nakleyka sonini tekshiring.");
    const pdf = await this.official(actor.id, (api) => api.printLabels(uzumShopId, part));
    return { pdf: Buffer.from(pdf).toString('base64'), parts: parts.length };
  }

  /** Bitta kartochka SKU'larining Uzumdagi narxi. `strikeFrom` — xaridorga chizilgan eski narx. */
  async setPrices(actor: Actor, items: unknown): Promise<{ updated: number }> {
    const rows = (Array.isArray(items) ? items : []) as { variantId?: unknown; price?: unknown; strikeFrom?: unknown }[];
    if (!rows.length || rows.length > 500) throw bad('ITEMS_REQUIRED', "O'zgaradigan narx yo'q.");
    const mine = new Map(actor.shops.map((s) => [s.id, s]));
    const variants = await Promise.all(rows.map((r) => (typeof r?.variantId === 'string' ? this.repo.getVariant(r.variantId) : null)));
    const products = new Map(await Promise.all([...new Set(variants.flatMap((v) => (v ? [v.productId] : [])))].map(async (id) => [id, await this.repo.getProduct(id)] as const)));
    if (variants.some((v) => !v || !mine.has(products.get(v.productId)?.shopId ?? ''))) throw new AppError(404, 'VARIANT_NOT_FOUND', 'SKU topilmadi.');
    if (products.size > 1) throw bad('ONE_PRODUCT', 'Bir martada bitta mahsulot narxi o\'zgaradi.');
    const { uzumShopId } = await this.shop(actor, [...products.values()][0]!.shopId);
    const known = await this.repo.listUzumSkus({ uzumShopIds: [uzumShopId] });
    const next = new Map<number, number>();
    const skuList = rows.map((r, i) => {
      const sku = known.find((k) => k.skuId === variants[i]!.uzumSkuId);
      if (!sku) throw new AppError(409, 'NOT_ON_UZUM', "Bu SKU Uzumga ulanmagan.");
      const price = priceOf(r.price);
      const fullPrice = r.strikeFrom == null ? price : priceOf(r.strikeFrom);
      if (fullPrice < price) throw bad('INVALID_PRICE', 'Chizilgan narx yangi narxdan katta bo\'lishi kerak.');
      next.set(sku.skuId, price);
      return { sku, body: { skuId: sku.skuId, fullPrice, sellPrice: price } };
    });
    if (new Set(skuList.map((s) => s.sku.productId)).size > 1) throw bad('ONE_PRODUCT', 'Bir martada bitta mahsulot narxi o\'zgaradi.');
    await this.official(actor.id, (api) => api.sendPrices(uzumShopId, skuList[0]!.sku.productId, skuList.map((s) => s.body)));
    // Keyingi yangilashgacha ham sahifada yangi narx tursin.
    await this.repo.setUzumPrices([...next].map(([skuId, price]) => ({ skuId, price })));
    return { updated: skuList.length };
  }

  // ---------- Ichki ----------

  private async ask<T>(actor: Actor, action: string, body: Record<string, unknown>): Promise<T> {
    if (!this.bot) throw botError(new SlotboxBotError('offline'));
    try {
      return await this.bot.call<T>(action, actor.telegramId, body);
    } catch (err) {
      throw err instanceof SlotboxBotError ? botError(err) : err;
    }
  }

  private async change(actor: Actor, shopId: string, invoiceId: number, action: string, body: Record<string, unknown>): Promise<Supply> {
    const { uzumShopId } = await this.shop(actor, shopId);
    const { invoice } = await this.ask<{ invoice: BotInvoice }>(actor, action, { shop_id: uzumShopId, invoice_id: invoiceId, ...body });
    return (await this.toSupplies(actor, [invoice]))[0]!;
  }

  /** Bot faqat shu do'konlarga kafillik bilan qo'shadi: do'konni foydalanuvchining o'z, ishlayotgan API kaliti ochishi shart. */
  private async owned(actor: Actor): Promise<number[]> {
    const ids = new Set(await this.uzum.ownedShopIds(actor.id));
    return actor.shops.flatMap((s) => (s.uzumShopId !== null && ids.has(s.uzumShopId) ? [s.uzumShopId] : []));
  }

  private async shop(actor: Actor, shopId: string): Promise<{ uzumShopId: number }> {
    const shop = actor.shops.find((s) => s.id === shopId);
    if (!shop) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi.");
    if (shop.uzumShopId === null || !(await this.uzum.ownedShopIds(actor.id)).includes(shop.uzumShopId)) {
      throw new AppError(409, 'UZUM_NOT_CONNECTED', "Bu do'kon Uzum API kalitingizga ulanmagan. Kalitni Profilda kiriting.");
    }
    return { uzumShopId: shop.uzumShopId };
  }

  private async key(userId: string): Promise<StoredUzumKey> {
    const key = await this.repo.getUzumKey(userId);
    if (!key || key.invalidAt) throw new AppError(409, 'UZUM_NOT_CONNECTED', 'Uzum API kaliti ulanmagan yoki eskirgan. Uni Profilda kiriting.');
    return key;
  }

  private async actions(userId: string): Promise<Actions> {
    if (!this.actionsFor) throw new AppError(503, 'UZUM_NOT_CONFIGURED', 'Uzum integratsiyasi serverda sozlanmagan.');
    const key = await this.key(userId);
    return this.actionsFor(this.box.open(key.secret, key.userId));
  }

  private async official<T>(userId: string, run: (api: Actions) => Promise<T>): Promise<T> {
    const api = await this.actions(userId);
    try {
      return await run(api);
    } catch (err) {
      throw err instanceof UzumApiError ? uzumError(err) : err;
    }
  }

  /** So'ralgan SKU'lar: shu do'konniki ekani, Uzumga ulangani va soni tekshiriladi. Tannarx — ilovadagi, bo'lmasa kabinetdagi. */
  private async goods(shopId: string, input: unknown) {
    const rows = (Array.isArray(input) ? input : []) as { variantId?: unknown; quantity?: unknown }[];
    if (!rows.length) throw bad('ITEMS_REQUIRED', "Tovar tanlanmagan.");
    if (rows.length > MAX_SUPPLY_SKUS) throw bad('TOO_MANY_ITEMS', `Bitta nakladnoyga ko'pi bilan ${MAX_SUPPLY_SKUS} ta SKU kiradi.`);
    const [variants, products] = await Promise.all([this.repo.listVariants({ shopId, includeArchived: true }), this.repo.listProducts({ shopId, includeArchived: true })]);
    const byId = new Map(variants.map((v) => [v.id, v]));
    const names = new Map(products.map((p) => [p.id, p.name]));
    const shop = await this.repo.getShop(shopId);
    const skus = new Map((await this.repo.listUzumSkus({ uzumShopIds: [shop!.uzumShopId!] })).map((s) => [s.skuId, s]));
    const seen = new Set<string>();
    return rows.map((r) => {
      const v = typeof r?.variantId === 'string' ? byId.get(r.variantId) : undefined;
      if (!v) throw new AppError(404, 'VARIANT_NOT_FOUND', 'SKU topilmadi.');
      const name = v.code ?? names.get(v.productId) ?? 'SKU';
      if (v.uzumSkuId === null) throw bad('NOT_ON_UZUM', `${name} Uzumga ulanmagan.`);
      if (seen.has(v.id)) throw bad('INVALID', `${name} ikki marta yozilgan.`);
      seen.add(v.id);
      const q = r.quantity;
      if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > MAX_QTY) throw bad('INVALID_QUANTITY', `${name}: sonini tekshiring.`);
      return { variantId: v.id, skuId: v.uzumSkuId, quantity: q, name, cost: v.costPrice || skus.get(v.uzumSkuId)?.purchasePrice || 0 };
    });
  }

  private async record(invoice: { id: number; number: string }, uzumShopId: number, skus: Record<string, number>, cancelled: boolean): Promise<void> {
    try {
      await this.uzum.recordInvoice({ id: invoice.id, uzumShopId, number: invoice.number, cancelled }, Object.entries(skus).map(([skuId, quantity]) => ({ skuId: Number(skuId), quantity })));
    } catch (err) {
      console.error(`Nakladnoy ${invoice.id} hisobga yozilmadi (keyingi yangilashda yoziladi): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async toSupplies(actor: Actor, invoices: BotInvoice[]): Promise<Supply[]> {
    const [notes, open] = await Promise.all([this.notes(actor.id), readOpenInvoices(this.repo, actor.shops.flatMap((s) => s.uzumShopId ?? []))]);
    const shops = new Map(actor.shops.map((s) => [s.uzumShopId, s.id]));
    const result: Supply[] = [];
    for (const i of invoices) {
      const shopId = shops.get(i.shop_id);
      if (!shopId) continue;
      const note = notes[String(i.id)];
      const skus = note?.skus ?? open[String(i.id)];
      result.push({
        id: i.id,
        shopId,
        number: i.number,
        status: i.status,
        units: i.units,
        stock: i.stock,
        slot: i.slot,
        hasTime: i.has_time,
        updatesLeft: i.updates_left,
        search: i.search,
        lines: skus ? await this.toLines(actor, shopId, skus) : null,
        done: note?.done ?? [],
      });
    }
    return result;
  }

  private variantsOf = new WeakMap<Actor, Map<string, Promise<Map<number, string>>>>();

  private async toLines(actor: Actor, shopId: string, skus: Record<string, number>): Promise<SupplyLine[]> {
    let cache = this.variantsOf.get(actor);
    if (!cache) this.variantsOf.set(actor, (cache = new Map()));
    let ids = cache.get(shopId);
    if (!ids) {
      ids = this.repo.listVariants({ shopId, includeArchived: true }).then((list) => new Map(list.flatMap((v) => (v.uzumSkuId === null ? [] : [[v.uzumSkuId, v.id] as const]))));
      cache.set(shopId, ids);
    }
    const known = await ids;
    return Object.entries(skus).flatMap(([skuId, quantity]) => {
      const variantId = known.get(Number(skuId));
      return variantId ? [{ variantId, quantity: Number(quantity) }] : [];
    });
  }

  private async notes(userId: string, repo: Pick<Repository, 'getSetting'> = this.repo): Promise<Notes> {
    try {
      const parsed: unknown = JSON.parse((await repo.getSetting(settingKey(userId))) ?? '{}');
      return parsed && typeof parsed === 'object' ? (parsed as Notes) : {};
    } catch {
      return {};
    }
  }

  private async note(userId: string, invoiceId: number, change: (n: Notes[string]) => Notes[string]): Promise<void> {
    await this.repo.transaction(async (tx) => {
      const all = await this.notes(userId, tx);
      all[String(invoiceId)] = change(all[String(invoiceId)] ?? {});
      const kept = Object.entries(all).sort(([a], [b]) => Number(b) - Number(a)).slice(0, REMEMBERED);
      await tx.setSetting(settingKey(userId), JSON.stringify(Object.fromEntries(kept)));
    }, lockOf.user(userId));
  }
}

function idOf(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0) throw bad('INVALID', "So'rov noto'g'ri yuborildi. Sahifani yangilang.");
  return n;
}

function priceOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_PRICE || value > MAX_PRICE) throw bad('INVALID_PRICE', "Narx kamida 1 000 so'm bo'lsin.");
  return value;
}

