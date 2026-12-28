// Sharhlarga avtojavob. Hammasi Telegram botimizda: sozlamalar, oylik to'lov va javob yozish. Sayt faqat ko'rsatadi va o'zgartiradi,
// shuning uchun botda va saytda sozlama doim bitta.
import { MAX_REPLY, RATINGS, uzumThumbUrl, type Rating, type RatingReply, type RecentReview, type ReviewsOverview, type WaitingReview } from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';
import { topUpUrl, type Actor } from './supply.ts';

interface BotShopReviews {
  connected: boolean;
  enabled?: boolean;
  forbidden?: boolean;
  paid_until?: number | null;
  package?: boolean;
  replied?: number;
  ratings?: Record<string, RatingReply>;
}

const bad = (message: string) => new AppError(400, 'INVALID', message);

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'not_connected':
      return new AppError(409, 'REVIEWS_ACCESS', "Sellerbox bu do'konda hali xodim emas.");
    case 'forbidden':
      return new AppError(409, 'REVIEWS_ROLE', "Uzum ruxsat bermadi. Kabinetda Sellerbox xodimining rolini «Menejer»ga o'zgartiring.");
    case 'short':
      return new AppError(409, 'SHORT', "Balansingiz yetmaydi. Telegram botimizda to'ldiring.");
    case 'price_changed':
      return new AppError(409, 'PRICE_CHANGED', "Narx yoki to'lov holati o'zgardi. Sahifani yangilab, qayta urinib ko'ring.");
    case 'wrong_language':
      return bad(err.extra.lang === 'ru' ? 'Ruscha javobni rus tilida, kirill harflarida yozing.' : "O'zbekcha javobni o'zbek tilida yozing.");
    case 'stale':
      return new AppError(409, 'REVIEWS_STALE', "Ro'yxat eskirgan. Sahifani yangilang.");
    case 'answered':
      return new AppError(409, 'REVIEW_ANSWERED', 'Bu sharhga javob yozilgan.');
    case 'refused':
      return new AppError(409, 'UZUM_REFUSED', `Uzum qabul qilmadi${err.detail ? `: ${err.detail}` : '. Matnni o\'zgartirib ko\'ring.'}`);
    case 'bad_request':
      // Eski bot bu so'rovni tanimaydi yoki so'rov noto'g'ri.
      return bad("So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return new AppError(503, 'REVIEWS_DOWN', "Uzum bilan aloqa yo'q. Birozdan keyin urinib ko'ring.");
  }
}

export class ReviewsService {
  constructor(
    private readonly repo: Pick<Repository, 'listUzumSkus'>,
    private readonly uzum: Pick<UzumSyncService, 'ownedShopIds'>,
    private readonly bot: SlotboxBot | null,
    private readonly botUsername: string | null = null,
  ) {}

  async overview(actor: Actor, fresh = false): Promise<ReviewsOverview> {
    const shops = await this.owned(actor);
    const base = { topUpUrl: topUpUrl(this.botUsername) };
    if (!shops.size) return { ...base, shops: [], phone: null, price: 0, balance: 0, every: 60 };
    const r = await this.ask<{ shops: Record<string, BotShopReviews>; phone: string | null; price: number; balance: number; every: number }>(actor, 'reviews', { owned: [...shops.values()], fresh });
    return {
      ...base,
      phone: r.phone,
      price: r.price,
      balance: r.balance,
      every: r.every,
      shops: [...shops].map(([shopId, id]) => {
        const s = r.shops[String(id)];
        return {
          shopId,
          connected: s?.connected ?? false,
          enabled: s?.enabled ?? false,
          forbidden: s?.forbidden ?? false,
          paidUntil: s?.paid_until ?? null,
          package: s?.package ?? false,
          replied: s?.replied ?? 0,
          ratings: (s?.ratings as Record<Rating, RatingReply> | undefined) ?? null,
        };
      }),
    };
  }

  /** `price` — odam rozi bo'lgan summa: bot boshqa summa chiqarsa, hech narsa yechmaydi. */
  async toggle(actor: Actor, input: Record<string, unknown>): Promise<void> {
    if (typeof input.on !== 'boolean') throw bad("Noto'g'ri qiymat.");
    const price = typeof input.price === 'number' ? input.price : 0;
    await this.ask(actor, 'reviews_switch', { shop_ids: await this.ids(actor, input.shopIds), on: input.on, price });
  }

  /** Bitta baho uchun javob: yoqish/o'chirish va matnlar (null — tayyor matn). */
  async save(actor: Actor, input: Record<string, unknown>): Promise<void> {
    if (!RATINGS.includes(input.rating as Rating)) throw bad("Bahoni tanlang.");
    const text = (lang: 'uz' | 'ru') => {
      const v = input[lang];
      if (v === undefined) return {};
      if (v === null) return { [lang]: null };
      if (typeof v !== 'string' || !v.trim()) throw bad('Javob matnini yozing.');
      if (v.trim().length > MAX_REPLY) throw bad(`Javob ${MAX_REPLY} belgidan oshmasin.`);
      return { [lang]: v.trim() };
    };
    const body = { ...text('uz'), ...text('ru'), ...(typeof input.enabled === 'boolean' ? { enabled: input.enabled } : {}) };
    await this.ask(actor, 'reviews_save', { shop_ids: await this.ids(actor, input.shopIds), rating: input.rating, ...body });
  }

  async waiting(actor: Actor, shopId: string): Promise<{ reviews: WaitingReview[]; more: boolean }> {
    const [id] = await this.ids(actor, [shopId]);
    const images = this.repo.listUzumSkus({ uzumShopIds: [id!] });
    const r = await this.ask<{ reviews: { id: number; rating: Rating; text: string; created: number | null; product_id: number | null; product: string | null }[]; more: boolean }>(actor, 'reviews_waiting', { shop_id: id });
    const image = new Map((await images).map((s) => [s.productId, uzumThumbUrl(s.image)]));
    return { reviews: r.reviews.map(({ product_id, ...x }) => ({ ...x, image: (product_id !== null && image.get(product_id)) || null })), more: r.more };
  }

  /** Oxirgi sharhlar (javob yozilgani ham): xulosani sahifa o'zi chiqaradi. */
  async recent(actor: Actor, shopId: string): Promise<{ reviews: RecentReview[]; more: boolean }> {
    const [id] = await this.ids(actor, [shopId]);
    const images = this.repo.listUzumSkus({ uzumShopIds: [id!] });
    const r = await this.ask<{ reviews: (Omit<RecentReview, 'productId' | 'image'> & { product_id: number | null })[]; more: boolean }>(actor, 'reviews_recent', { shop_id: id });
    const image = new Map((await images).map((s) => [s.productId, uzumThumbUrl(s.image)]));
    return { reviews: r.reviews.map(({ product_id, ...x }) => ({ ...x, productId: product_id, image: (product_id !== null && image.get(product_id)) || null })), more: r.more };
  }

  async reply(actor: Actor, shopId: string, input: Record<string, unknown>): Promise<void> {
    const [id] = await this.ids(actor, [shopId]);
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text || text.length > 2 * MAX_REPLY) throw bad(text ? 'Javob juda uzun.' : 'Javob matnini yozing.');
    if (typeof input.reviewId !== 'number') throw bad("Sharh topilmadi. Sahifani yangilang.");
    await this.ask(actor, 'review_reply', { shop_id: id, review_id: input.reviewId, text });
  }

  /** Do'kon → Uzum raqami: faqat egasining ishlayotgan API kaliti ochadigan do'konlar. */
  private async owned(actor: Actor): Promise<Map<string, number>> {
    const ids = new Set(await this.uzum.ownedShopIds(actor.id));
    return new Map(actor.shops.flatMap((s) => (s.uzumShopId !== null && ids.has(s.uzumShopId) ? [[s.id, s.uzumShopId] as const] : [])));
  }

  private async ids(actor: Actor, shopIds: unknown): Promise<number[]> {
    const owned = await this.owned(actor);
    const ids = (Array.isArray(shopIds) ? [...new Set(shopIds)] : []).map((id) => owned.get(id as string));
    if (!ids.length || ids.some((id) => id === undefined)) throw new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi.");
    return ids as number[];
  }

  private async ask<T>(actor: Actor, action: string, body: Record<string, unknown>): Promise<T> {
    if (!this.bot) throw new AppError(503, 'REVIEWS_OFF', 'Sharhlarga javob yozish serverda sozlanmagan.');
    try {
      return await this.bot.call<T>(action, actor.telegramId, body);
    } catch (err) {
      throw err instanceof SlotboxBotError ? botError(err) : err;
    }
  }
}
