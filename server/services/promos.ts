// Aksiyalar: tugagan aksiyadagi tovarlarni keyingisiga Slotbox boti o'tkazadi (timeslot_bot/monitor/promos.py).
// Avtomatik o'tkazganda narx o'zgarmaydi: har bir SKU oldingi aksiyadagi narxi bilan o'tadi. Qo'shish, narx va olib tashlash — faqat egasi tugma bossa.
import { uzumThumbUrl, variantLabel, type Promo, type PromoItem, type PromoMove, type PromoProduct, type PromoSale, type PromoSku, type PromosOverview, type UzumSku } from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { parseCharacteristics } from '../integrations/uzum/mapping.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';
import type { Actor } from './supply.ts';

interface BotShopPromos {
  connected: boolean;
  problem?: 'forbidden' | 'unavailable' | null;
  enabled?: boolean;
  forbidden?: boolean;
  checked?: number | null;
  sales?: Promo[];
  products?: (Omit<PromoProduct, 'image' | 'saleId' | 'tried'> & { sale_id?: number; tried?: number | null })[];
  moves?: (Omit<PromoMove, 'productId'> & { product_id: number })[];
}

interface BotSku {
  id: number;
  price: number | null;
  sale_price?: number | null;
  max: number | null;
  kept?: number | null;
}

interface BotSale {
  sale: Promo & { min_price: number; max_products: number | null; editable: boolean };
  products: { id: number; title: string; skus: BotSku[] }[];
  more: boolean;
}

const MAX_SKUS = 100;
const MAX_SEARCH = 100;

const bad = (message: string) => new AppError(400, 'INVALID', message);

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'not_connected':
      return new AppError(409, 'PROMOS_ACCESS', "Slotbox bu do'konda hali xodim emas.");
    case 'forbidden':
      return new AppError(409, 'PROMOS_ROLE', "Uzum ruxsat bermadi. Kabinetda Slotbox xodimining rolini «Menejer»ga o'zgartiring.");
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
    case 'bad_request':
      return bad("So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return new AppError(503, 'PROMOS_DOWN', "Uzum bilan aloqa yo'q. Birozdan keyin urinib ko'ring.");
  }
}

export class PromosService {
  constructor(
    private readonly repo: Pick<Repository, 'listUzumSkus'>,
    private readonly uzum: Pick<UzumSyncService, 'ownedShopIds'>,
    private readonly bot: SlotboxBot | null,
  ) {}

  async overview(actor: Actor, fresh = false): Promise<PromosOverview> {
    const shops = await this.owned(actor);
    if (!shops.size) return { shops: [], phone: null };
    const [r, skus] = await Promise.all([
      this.ask<{ shops: Record<string, BotShopPromos>; phone: string | null }>(actor, 'promos', { owned: [...shops.values()], fresh }),
      this.repo.listUzumSkus({ uzumShopIds: [...shops.values()] }),
    ]);
    const image = new Map(skus.map((s) => [s.productId, uzumThumbUrl(s.image)]));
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
          sales: [...(s?.sales ?? [])].sort((a, b) => a.start - b.start),
          products: (s?.products ?? []).map((p) => ({ id: p.id, title: p.title, image: image.get(p.id) ?? null, auto: p.auto, state: p.state, reason: p.reason, detail: p.detail, sale: p.sale, finish: p.finish, saleId: p.sale_id ?? null, tried: p.tried ?? null })),
          moves: (s?.moves ?? []).map(({ product_id, ...m }) => ({ ...m, productId: product_id })),
        };
      }),
    };
  }

  async save(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<void> {
    const id = await this.shop(actor, shopId);
    if (typeof input.on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    await this.ask(actor, 'promo_save', { shop_id: id, on: input.on });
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
    const { min_price, max_products, editable, ...sale } = r.sale;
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

function sku(s: BotSku, known: Map<number, UzumSku>): PromoSku {
  const own = known.get(s.id);
  const name = own ? variantLabel(parseCharacteristics(own.characteristics)) : '';
  return { id: s.id, name: name || (own?.skuTitle ?? ''), image: uzumThumbUrl(own?.image), price: s.price, salePrice: s.sale_price ?? null, max: s.max, kept: s.kept ?? null };
}
