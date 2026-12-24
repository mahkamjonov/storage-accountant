// Aksiyalar: tugagan aksiyadagi tovarlarni keyingisiga Slotbox boti o'tkazadi (timeslot_bot/monitor/promos.py).
// Sayt sozlamani ko'rsatadi va o'zgartiradi, tannarxni yuboradi: bot undan past narxga qo'ymaydi.
import type { Promo, PromoMove, PromoProduct, PromosOverview } from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';
import type { Actor } from './supply.ts';

interface BotShopPromos {
  connected: boolean;
  problem?: 'forbidden' | 'unavailable' | null;
  enabled?: boolean;
  forbidden?: boolean;
  max_discount?: number;
  checked?: number | null;
  sales?: Promo[];
  products?: Omit<PromoProduct, 'image'>[];
  moves?: (Omit<PromoMove, 'productId'> & { product_id: number })[];
}

/** Avtomatik o'tkazish yoqilgan do'konlar: tannarx faqat shular uchun yuboriladi. */
const settingKey = (userId: string) => `user.promos.${userId}`;
const bad = (message: string) => new AppError(400, 'INVALID', message);

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'not_connected':
      return new AppError(409, 'PROMOS_ACCESS', "Slotbox bu do'konda hali xodim emas.");
    case 'forbidden':
      return new AppError(409, 'PROMOS_ROLE', "Uzum ruxsat bermadi. Kabinetda Slotbox xodimining rolini «Menejer»ga o'zgartiring.");
    case 'bad_request':
      return bad("So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return new AppError(503, 'PROMOS_DOWN', "Uzum bilan aloqa yo'q. Birozdan keyin urinib ko'ring.");
  }
}

export class PromosService {
  constructor(
    private readonly repo: Pick<Repository, 'listUzumSkus' | 'listVariants' | 'getSetting' | 'setSetting'>,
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
    const image = new Map(skus.map((s) => [s.productId, s.image]));
    return {
      phone: r.phone,
      shops: [...shops].map(([shopId, id]) => {
        const s = r.shops[String(id)];
        return {
          shopId,
          connected: s?.connected ?? false,
          problem: s?.forbidden ? 'forbidden' : (s?.problem ?? null),
          enabled: s?.enabled ?? false,
          maxDiscount: s?.max_discount ?? 10,
          checked: s?.checked ?? null,
          sales: [...(s?.sales ?? [])].sort((a, b) => a.start - b.start),
          products: (s?.products ?? []).map((p) => ({ ...p, image: image.get(p.id) ?? null })),
          moves: (s?.moves ?? []).map(({ product_id, ...m }) => ({ ...m, productId: product_id })),
        };
      }),
    };
  }

  async save(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<void> {
    const id = await this.shop(actor, shopId);
    const { on, maxDiscount } = input;
    if (on !== undefined && typeof on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    if (maxDiscount !== undefined && (typeof maxDiscount !== 'number' || !Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > 90)) throw bad('Chegirma 1 dan 90 foizgacha bo\'lsin.');
    if (on === undefined && maxDiscount === undefined) throw bad("Noto'g'ri qiymat.");
    // Avval tannarx: bot birinchi tekshiruvdayoq undan past narxga qo'ymasin.
    if (on) await this.sendCosts(actor, shopId, id);
    await this.ask(actor, 'promo_save', { shop_id: id, ...(on === undefined ? {} : { on }), ...(maxDiscount === undefined ? {} : { max_discount: maxDiscount }) });
    if (on !== undefined) {
      const enabled = new Set(await this.enabled(actor.id));
      if (on) enabled.add(shopId);
      else enabled.delete(shopId);
      await this.repo.setSetting(settingKey(actor.id), enabled.size ? JSON.stringify([...enabled]) : null);
    }
  }

  async setProduct(actor: Actor, shopId: string, productId: number, on: unknown): Promise<void> {
    if (typeof on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    await this.ask(actor, 'promo_product', { shop_id: await this.shop(actor, shopId), product_id: productId, on });
  }

  /** Uzum yangilanganda chaqiriladi: o'zgargan tannarx botga ham yetib borsin. Xatosi yangilashni to'xtatmaydi. */
  async refreshCosts(userId: string, load: () => Promise<Actor>): Promise<void> {
    try {
      const enabled = await this.enabled(userId);
      if (!enabled.length) return;
      const actor = await load();
      const shops = await this.owned(actor);
      await Promise.all(enabled.flatMap((shopId) => (shops.has(shopId) ? [this.sendCosts(actor, shopId, shops.get(shopId)!)] : [])));
    } catch (err) {
      console.error(`Tannarx botga yuborilmadi: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async sendCosts(actor: Actor, shopId: string, uzumShopId: number): Promise<void> {
    const [variants, skus] = await Promise.all([this.repo.listVariants({ shopId, includeArchived: true }), this.repo.listUzumSkus({ uzumShopIds: [uzumShopId] })]);
    const costs = new Map<number, number>();
    for (const s of skus) if (s.purchasePrice) costs.set(s.skuId, s.purchasePrice);
    for (const v of variants) if (v.uzumSkuId !== null && v.costPrice) costs.set(v.uzumSkuId, v.costPrice);
    await this.ask(actor, 'promo_costs', { shop_id: uzumShopId, costs: [...costs].map(([sku, cost]) => [sku, Math.ceil(cost)]) });
  }

  private async enabled(userId: string): Promise<string[]> {
    const raw = await this.repo.getSetting(settingKey(userId));
    return raw ? (JSON.parse(raw) as string[]) : [];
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
