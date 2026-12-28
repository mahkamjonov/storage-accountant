// Aksiyalar: tugagan aksiyadagi tovarlarni keyingisiga Sellerbox boti o'tkazadi (timeslot_bot/monitor/promos.py).
// Avtomatik o'tkazganda narx o'zgarmaydi: har bir SKU oldingi aksiyadagi narxi bilan o'tadi. Qo'shish, narx va olib tashlash — faqat egasi tugma bossa.
import { onSale, promoCost, uzumThumbUrl, variantLabel, type Promo, type PromoItem, type PromoLimits, type PromoLogEntry, type PromoProduct, type PromoSale, type PromoSku, type PromosOverview, type UzumSku } from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { parseCharacteristics } from '../integrations/uzum/mapping.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import { eachLimit } from '../concurrent.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError, type InventoryService } from './inventory.ts';
import type { Actor } from './supply.ts';

interface BotShopPromos {
  connected: boolean;
  problem?: 'forbidden' | 'unavailable' | null;
  enabled?: boolean;
  forbidden?: boolean;
  checked?: number | null;
  sales?: Promo[];
  products?: (Omit<PromoProduct, 'image' | 'saleId' | 'tried'> & { sale_id?: number; tried?: number | null })[];
  limits?: PromoLimits;
  log?: (Omit<PromoLogEntry, 'productId'> & { product_id: number | null })[];
}

interface BotSku {
  id: number;
  price: number | null;
  sale_price?: number | null;
  max: number | null;
  min?: number | null;
  kept?: number | null;
}

interface BotSale {
  sale: Promo & { min_price: number; max_products: number | null; editable: boolean };
  products: { id: number; title: string; skus: BotSku[] }[];
  more: boolean;
}

/** Tovarning Uzumdagi qoldig'i va har SKU'ning xarajati (domain/promos.ts, promoCost). */
interface GuardRow {
  id: number;
  stock: number;
  skus: { sku: number; keep: number; fixed: number }[];
}

const MAX_SKUS = 100;
/** Bitta so'rovda shuncha SKU: botning so'rov hajmi cheklangan. */
const GUARD_SKUS = 1200;
const GUARD_PRODUCTS = 400;
const MAX_LIMIT = 1_000_000_000;
/** Tannarx va qoldiq botga shuncha vaqtda bir yuboriladi (bot qoldiqqa 12 soat ishonadi). */
const GUARD_MS = 3 * 3_600_000;
const NO_LIMITS: PromoLimits = { profit: null, stock: null };
/** Avtomatik o'tish yoqilgan do'konlari bor foydalanuvchi: oxirgi yuborilgan payt (ms). */
const guardKey = (userId: string) => `promoGuards:${userId}`;
const MAX_SEARCH = 100;

const bad = (message: string) => new AppError(400, 'INVALID', message);

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'not_connected':
      return new AppError(409, 'PROMOS_ACCESS', "Sellerbox bu do'konda hali xodim emas.");
    case 'forbidden':
      return new AppError(409, 'PROMOS_ROLE', "Uzum ruxsat bermadi. Kabinetda Sellerbox xodimining rolini «Menejer»ga o'zgartiring.");
    case 'refused':
      return new AppError(409, 'PROMOS_REFUSED', `Uzum qabul qilmadi: ${err.detail ?? "sababini aytmadi"}`);
    case 'sale_closed':
      return new AppError(409, 'PROMOS_CLOSED', "Uzum hozir bu aksiyani o'zgartirishga ruxsat bermayapti. Birozdan keyin urinib ko'ring.");
    case 'sale_full':
      return new AppError(409, 'PROMOS_FULL', "Bu aksiyada do'koningiz uchun joy qolmagan. Avval bitta tovarni olib tashlang.");
    case 'skus_changed':
    case 'not_found':
      return new AppError(409, 'PROMOS_STALE', "Uzumda bu tovar yoki aksiya o'zgargan. Sahifani yangilang.");
    case 'bad_price':
      return new AppError(409, 'PROMOS_PRICE', "Narx Uzum ruxsat bergan chegaradan chiqib ketdi. Oynani yopib, qaytadan oching.");
    case 'busy':
      return new AppError(503, 'PROMOS_BUSY', "Uzum hozir band. Bir daqiqadan keyin urinib ko'ring.");
    case 'plan_needed':
      return new AppError(409, 'TARIFF_NEEDED', "Avtomatik qo'shish hozirgi obunangizda yopiq.");
    case 'bad_request':
      return bad("So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return new AppError(503, 'PROMOS_DOWN', "Uzum bilan aloqa yo'q. Birozdan keyin urinib ko'ring.");
  }
}

/** Uzumning "mos" soniga aksiyadagilar ham kiradi (7 tasi qo'shilgan bo'lsa ham 7 deydi): sotuvchiga faqat qo'shsa bo'ladiganlari kerak. */
const addable = (s: { involved: number; suitable: number }) => Math.max(0, s.suitable - s.involved);

export class PromosService {
  constructor(
    private readonly repo: Pick<Repository, 'listUzumSkus' | 'getSetting' | 'setSetting' | 'getUser' | 'listShops'>,
    private readonly uzum: Pick<UzumSyncService, 'ownedShopIds'>,
    private readonly bot: SlotboxBot | null,
    private readonly inventory: Pick<InventoryService, 'listProducts' | 'getTaxRate'>,
  ) {}

  async overview(actor: Actor, fresh = false): Promise<PromosOverview> {
    const shops = await this.owned(actor);
    if (!shops.size) return { shops: [], phone: null };
    const [r, skus] = await Promise.all([
      this.ask<{ shops: Record<string, BotShopPromos>; phone: string | null }>(actor, 'promos', { owned: [...shops.values()], fresh }),
      this.repo.listUzumSkus({ uzumShopIds: [...shops.values()] }),
    ]);
    const image = new Map(skus.map((s) => [s.productId, uzumThumbUrl(s.image)]));
    const title = new Map(skus.map((s) => [s.productId, s.productTitle]));
    if (Object.values(r.shops).some((s) => s.enabled) && (await this.repo.getSetting(guardKey(actor.id))) === null) await this.repo.setSetting(guardKey(actor.id), '0');
    return {
      phone: r.phone,
      shops: [...shops].map(([shopId, id]) => {
        const s = r.shops[String(id)];
        return {
          shopId,
          connected: s?.connected ?? false,
          problem: s?.forbidden ? 'forbidden' : (s?.problem ?? null),
          enabled: s?.enabled ?? false,
          checked: s?.checked ?? null,
          sales: (s?.sales ?? []).map((x) => ({ ...x, suitable: addable(x), image: cover(x.image), series: x.series ?? null })).sort((a, b) => a.start - b.start),
          products: (s?.products ?? []).map((p) => ({ id: p.id, title: p.title, image: image.get(p.id) ?? null, auto: p.auto, state: p.state, reason: p.reason, detail: p.detail, sale: p.sale, finish: p.finish, saleId: p.sale_id ?? null, tried: p.tried ?? null })),
          limits: s?.limits ?? NO_LIMITS,
          log: (s?.log ?? []).map(({ product_id, ...e }) => ({ ...e, title: e.title || (product_id === null ? '' : (title.get(product_id) ?? '')), productId: product_id })),
        };
      }),
    };
  }

  async save(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<void> {
    const id = await this.shop(actor, shopId);
    if (typeof input.on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    if (input.on) {
      // Yoqilgan zahoti bot tekshiradi: chegaralar ishlashi uchun tannarx va qoldiq oldin borsin.
      await this.sendGuards(actor, [shopId]);
      await this.repo.setSetting(guardKey(actor.id), '0');
    }
    await this.ask(actor, 'promo_save', { shop_id: id, on: input.on });
  }

  async setLimits(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<void> {
    const id = await this.shop(actor, shopId);
    const read = (v: unknown) => {
      if (v === null) return null;
      if (!Number.isSafeInteger(v) || (v as number) < 0 || (v as number) > MAX_LIMIT) throw bad("Noto'g'ri qiymat.");
      return v as number;
    };
    const limits: PromoLimits = { profit: read(input.profit), stock: read(input.stock) };
    await this.sendGuards(actor, [shopId]);
    await this.ask(actor, 'promo_limits', { shop_id: id, ...limits });
  }

  /** Uzumdan yangilangan sotuvchilarning tannarxi va qoldig'i botga boradi. Avtomatik o'tish yoqilmaganlar o'tkazib yuboriladi. */
  async refreshGuards(userIds: string[], opts: { budgetMs?: number; concurrency?: number; now?: number } = {}): Promise<number> {
    if (!this.bot) return 0;
    const now = opts.now ?? Date.now();
    const started = Date.now();
    let sent = 0;
    await eachLimit([...new Set(userIds)], opts.concurrency ?? 1, async (userId) => {
      try {
        const last = await this.repo.getSetting(guardKey(userId));
        if (last === null || now - Number(last) < GUARD_MS) return;
        const [user, shops] = await Promise.all([this.repo.getUser(userId), this.repo.listShops({ userId })]);
        if (!user) return;
        await this.sendGuards({ id: user.id, telegramId: user.telegramId, shops }, shops.map((s) => s.id));
        await this.repo.setSetting(guardKey(userId), String(now));
        sent += 1;
      } catch (err) {
        console.error(`Aksiya chegaralari (${userId.slice(0, 8)}):`, err instanceof Error ? err.message : err);
      }
    }, () => opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs);
    return sent;
  }

  private async sendGuards(actor: Actor, shopIds: string[]): Promise<void> {
    const [owned, tax] = await Promise.all([this.owned(actor), this.inventory.getTaxRate(actor.id)]);
    for (const shopId of shopIds) {
      const id = owned.get(shopId);
      if (id === undefined) continue;
      const [products, uzumSkus] = await Promise.all([this.inventory.listProducts(shopId), this.repo.listUzumSkus({ uzumShopIds: [id] })]);
      const variants = new Map(products.flatMap((p) => p.variants).flatMap((v) => (v.uzumSkuId === null ? [] : [[v.uzumSkuId, v] as const])));
      const rows = new Map<number, GuardRow>();
      for (const s of uzumSkus) {
        if (s.archived) continue;
        const row = rows.get(s.productId) ?? { id: s.productId, stock: 0, skus: [] };
        rows.set(s.productId, row);
        // Ilovadagi variantga bog'lanmagan SKU ham sotuvda: qoldig'i Uzumning o'zidan.
        const v = variants.get(s.skuId);
        row.stock += v ? onSale(v) : s.quantityActive;
        const cost = v && promoCost(v.pricing, tax);
        if (cost && row.skus.length < MAX_SKUS) row.skus.push({ sku: s.skuId, ...cost });
      }
      let part: GuardRow[] = [];
      let size = 0;
      const flush = async () => {
        if (!part.length) return;
        try {
          await this.bot!.call('promo_guards', actor.telegramId, { shop_id: id, products: part });
        } catch (err) {
          // Sellerbox xodim bo'lmagan do'kon — odatiy hol. Boshqa xatoda bot eski sonlar bilan ishlayveradi.
          if (!(err instanceof SlotboxBotError)) throw err;
          if (err.code !== 'not_connected') console.error(`Aksiya chegaralari yuborilmadi: ${err.code}`);
          part = [];
          throw err;
        }
        part = [];
        size = 0;
      };
      try {
        for (const row of rows.values()) {
          if (part.length >= GUARD_PRODUCTS || size + row.skus.length > GUARD_SKUS) await flush();
          part.push(row);
          size += row.skus.length;
        }
        await flush();
      } catch (err) {
        if (!(err instanceof SlotboxBotError)) throw err;
      }
    }
  }

  async setProduct(actor: Actor, shopId: string, productId: number, on: unknown): Promise<void> {
    if (typeof on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    await this.ask(actor, 'promo_product', { shop_id: await this.shop(actor, shopId), product_id: productId, on });
  }

  /** Aksiyadagi tovarlar yoki (`suitable`) qo'shsa bo'ladiganlarining bir sahifasi. */
  async sale(actor: Actor, shopId: string, saleId: number, opts: { suitable?: boolean; page?: number; search?: string } = {}): Promise<PromoSale> {
    const id = await this.shop(actor, shopId);
    const page = Number.isInteger(opts.page) && opts.page! >= 0 ? opts.page! : 0;
    const [r, skus] = await Promise.all([
      this.ask<BotSale>(actor, 'promo_sale', { shop_id: id, sale_id: saleId, suitable: opts.suitable === true, page, search: (opts.search ?? '').trim().slice(0, MAX_SEARCH) }),
      this.repo.listUzumSkus({ uzumShopIds: [id] }),
    ]);
    const known = new Map(skus.map((s) => [s.skuId, s]));
    const image = new Map(skus.map((s) => [s.productId, uzumThumbUrl(s.image)]));
    const { min_price, max_products, editable, ...sale } = { ...r.sale, suitable: addable(r.sale), image: cover(r.sale.image), series: null };
    return {
      ...sale,
      minPrice: min_price,
      maxProducts: max_products,
      editable,
      products: r.products.map((p): PromoItem => ({ id: p.id, title: p.title, image: image.get(p.id) ?? null, skus: p.skus.map((s) => sku(s, known)) })),
      more: r.more,
    };
  }

  /** Qo'shiladigan tovarning SKU'lari: hozirgi narxi va ruxsat etilgan eng yuqorisi. */
  async skus(actor: Actor, shopId: string, saleId: number, productId: number): Promise<PromoSku[]> {
    const id = await this.shop(actor, shopId);
    const [r, skus] = await Promise.all([
      this.ask<{ skus: BotSku[] }>(actor, 'promo_skus', { shop_id: id, sale_id: saleId, product_id: productId }),
      this.repo.listUzumSkus({ uzumShopIds: [id] }),
    ]);
    const known = new Map(skus.map((s) => [s.skuId, s]));
    return r.skus.map((s) => sku(s, known));
  }

  /** Aksiyaga qo'shish yoki (`change`) undagi narxni o'zgartirish. Narx chegarasini bot Uzumdan qayta tekshiradi. */
  async put(actor: Actor, shopId: string, saleId: number, productId: number, input: Record<string, unknown>): Promise<void> {
    const rows = input.prices;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_SKUS) throw bad("Noto'g'ri qiymat.");
    const prices = rows.map((x: unknown) => {
      const { skuId, price } = (x ?? {}) as Record<string, unknown>;
      if (!Number.isSafeInteger(skuId) || !Number.isSafeInteger(price) || (skuId as number) <= 0 || (price as number) <= 0) throw bad("Noto'g'ri qiymat.");
      return { sku: skuId, price };
    });
    const title = typeof input.title === 'string' ? input.title.slice(0, 255) : '';
    await this.write(actor, 'promo_put', { shop_id: await this.shop(actor, shopId), sale_id: saleId, product_id: productId, prices, title, change: input.change === true });
  }

  async remove(actor: Actor, shopId: string, saleId: number, productId: number): Promise<void> {
    await this.write(actor, 'promo_out', { shop_id: await this.shop(actor, shopId), sale_id: saleId, product_id: productId });
  }

  /** Javob kelmasa ham Uzumda bajarilgan bo'lishi mumkin: shuni ochiq aytamiz. */
  private async write(actor: Actor, action: string, body: Record<string, unknown>): Promise<void> {
    if (!this.bot) throw new AppError(503, 'PROMOS_OFF', 'Aksiyalar serverda sozlanmagan.');
    try {
      await this.bot.call(action, actor.telegramId, body);
    } catch (err) {
      if (!(err instanceof SlotboxBotError)) throw err;
      if (err.code === 'timeout' || err.code === 'unavailable') throw new AppError(503, 'PROMOS_UNSURE', "Uzumdan javob kelmadi, lekin o'zgarish saqlangan bo'lishi mumkin. Sahifani yangilab, tekshiring.");
      throw botError(err);
    }
  }

  private async owned(actor: Actor): Promise<Map<string, number>> {
    const ids = new Set(await this.uzum.ownedShopIds(actor.id));
    return new Map(actor.shops.flatMap((s) => (s.uzumShopId !== null && ids.has(s.uzumShopId) ? [[s.id, s.uzumShopId] as const] : [])));
  }

  private async shop(actor: Actor, shopId: string): Promise<number> {
    const id = (await this.owned(actor)).get(shopId);
    if (id === undefined) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi.");
    return id;
  }

  private async ask<T>(actor: Actor, action: string, body: Record<string, unknown>): Promise<T> {
    if (!this.bot) throw new AppError(503, 'PROMOS_OFF', 'Aksiyalar serverda sozlanmagan.');
    try {
      return await this.bot.call<T>(action, actor.telegramId, body);
    } catch (err) {
      throw err instanceof SlotboxBotError ? botError(err) : err;
    }
  }
}

/** Muqova: 282×170 da chiziladi, faqat https. */
const cover = (raw: string | null | undefined): string | null => (raw && /^https:\/\/images\.uzum\.uz\/[A-Za-z0-9_-]+\/?$/.test(raw) ? `${raw.replace(/\/$/, '')}/original.jpg` : raw && /^https:\/\//.test(raw) ? raw : null);

function sku(s: BotSku, known: Map<number, UzumSku>): PromoSku {
  const own = known.get(s.id);
  const name = own ? variantLabel(parseCharacteristics(own.characteristics)) : '';
  return { id: s.id, name: name || (own?.skuTitle ?? ''), image: uzumThumbUrl(own?.image), price: s.price, salePrice: s.sale_price ?? null, max: s.max, min: s.min ?? null, kept: s.kept ?? null };
}
