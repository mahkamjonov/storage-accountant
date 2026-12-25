// Aksiyalar: tugagan aksiyadagi tovarlarni keyingisiga Slotbox boti o'tkazadi (timeslot_bot/monitor/promos.py).
// Narx o'zgarmaydi: har bir SKU oldingi aksiyadagi narxi bilan o'tadi.
import { uzumThumbUrl, type Promo, type PromoMove, type PromoProduct, type PromosOverview } from '../../domain/index.ts';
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
  checked?: number | null;
  sales?: Promo[];
  products?: Omit<PromoProduct, 'image'>[];
  moves?: (Omit<PromoMove, 'productId'> & { product_id: number })[];
}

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
          products: (s?.products ?? []).map((p) => ({ ...p, image: image.get(p.id) ?? null })),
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
