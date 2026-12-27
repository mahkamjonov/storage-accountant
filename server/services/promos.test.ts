import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { UzumSyncService } from '../integrations/uzum/sync.ts';
import type { Repository } from '../storage/repository.ts';
import { adapters, makeUser, testBox } from '../testing.ts';
import { InventoryService } from './inventory.ts';
import { PromosService } from './promos.ts';

const HOUR = 3_600_000;

class FakeBot implements SlotboxBot {
  calls: { action: string; body: any }[] = [];
  enabled = false;
  fail: SlotboxBotError | null = null;
  shop: Record<string, unknown> = {};
  async call<T>(action: string, _telegramId: number, body: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ action, body });
    if (this.fail) throw this.fail;
    if (action === 'promos') return { phone: null, shops: { 7: { connected: true, enabled: this.enabled, sales: [], products: [], ...this.shop } } } as T;
    return {} as T;
  }
}

describe.each(adapters)('Aksiya chegaralari (%s)', (_name, make) => {
  let open: Repository | null = null;
  afterEach(async () => {
    await open?.close?.();
    open = null;
  });

  async function setup() {
    const repo = (open = await make());
    const inventory = new InventoryService(repo);
    const uzum = new UzumSyncService(repo, inventory, { apiFor: () => ({ shops: async () => [{ id: 7, name: 'Mira' }] }) as never, box: testBox() });
    const user = await makeUser(repo, 5001);
    const { shops } = await uzum.connect(user.id, 'kalit');
    const shop = shops[0]!;
    const sku = (skuId: number, productId: number, quantityActive: number) => ({ skuId, shopId: 7, productId, productTitle: `T${productId}`, skuTitle: `S-${skuId}`, article: null, sellerSkuCode: null, barcode: String(skuId), characteristics: null, image: null, quantityActive, price: 100_000, purchasePrice: 40_000, commission: 10, archived: false, updatedAt: new Date().toISOString() });
    await repo.replaceUzumSkus([7], [sku(101, 70, 3), sku(102, 71, 0), sku(103, 71, 4)]);
    const product = await inventory.createProduct(shop.id, { name: 'T70', lowStockThreshold: 0, variants: [{ code: 'S-101', attributes: [{ name: 'Rang', value: 'Oq' }] }] });
    await repo.updateVariant(product.variants[0]!.id, { uzumSkuId: 101 });
    const bot = new FakeBot();
    const service = new PromosService(repo, uzum, bot, inventory);
    const guards = () => bot.calls.filter((c) => c.action === 'promo_guards');
    return { repo, bot, service, user, shop, guards, actor: { id: user.id, telegramId: user.telegramId, shops } };
  }

  it("yoqishdan oldin qoldiq va xarajat boradi; bog'lanmagan SKU qoldig'i ham sanaladi", async () => {
    const t = await setup();
    await t.service.save(t.actor, t.shop.id, { on: true });
    expect(t.bot.calls.map((c) => c.action)).toEqual(['promo_guards', 'promo_save']);
    const rows = t.guards()[0]!.body.products;
    expect(rows).toHaveLength(2);
    expect(rows.find((r: any) => r.id === 71)).toEqual({ id: 71, stock: 4, skus: [] });
    expect(rows.find((r: any) => r.id === 70).skus.every((s: any) => s.sku === 101 && s.keep === 0.9 && s.fixed >= 40_000)).toBe(true);
    expect(t.bot.calls[1]!.body).toEqual({ shop_id: 7, on: true });
  });

  it("avtomatik yuborish: faqat yoqqanlarga, 3 soatda bir marta", async () => {
    const t = await setup();
    const now = Date.now();
    expect(await t.service.refreshGuards([t.user.id], { now })).toBe(0);
    await t.service.save(t.actor, t.shop.id, { on: true });
    expect(await t.service.refreshGuards([t.user.id], { now })).toBe(1);
    expect(await t.service.refreshGuards([t.user.id], { now: now + HOUR })).toBe(0);
    expect(await t.service.refreshGuards([t.user.id], { now: now + 4 * HOUR })).toBe(1);
    expect(t.guards()).toHaveLength(3);
  });

  it('chegara tekshiriladi; null — chegara yo‘q', async () => {
    const t = await setup();
    for (const wrong of [{}, { profit: -1, stock: 1 }, { profit: '5', stock: 1 }, { profit: 1.5, stock: 1 }, { profit: 0 }]) await expect(t.service.setLimits(t.actor, t.shop.id, wrong)).rejects.toMatchObject({ status: 400 });
    expect(t.bot.calls).toEqual([]);
    await t.service.setLimits(t.actor, t.shop.id, { profit: 5000, stock: null });
    expect(t.bot.calls.at(-1)).toEqual({ action: 'promo_limits', body: { shop_id: 7, profit: 5000, stock: null } });
  });

  it("botning eski nusxasi ham ishlaydi, muqova faqat https", async () => {
    const t = await setup();
    expect((await t.service.overview(t.actor, true)).shops[0]).toMatchObject({ limits: { profit: null, stock: null }, log: [] });
    const sale = { id: 1, title: 'Haftalik', start: 1, finish: 2, involved: 0, suitable: 0, series: 'haftalik' };
    t.bot.shop = { sales: [{ ...sale, image: 'https://images.uzum.uz/abc' }, { ...sale, id: 2, start: 3, image: 'javascript:x' }, { ...sale, id: 3, start: 4 }], limits: { profit: 0, stock: 1 }, log: [{ id: 'm1', kind: 'joined', product_id: 70, title: '', sale: 'Haftalik', price: 5, reason: null, detail: null, at: 1 }] };
    const s = (await t.service.overview(t.actor, true)).shops[0]!;
    expect(s.sales.map((x) => x.image)).toEqual(['https://images.uzum.uz/abc/original.jpg', null, null]);
    expect(s.log).toEqual([{ id: 'm1', kind: 'joined', productId: 70, title: 'T70', sale: 'Haftalik', price: 5, reason: null, detail: null, at: 1 }]);
  });

  it("qo'shish mumkin: Uzum soniga kirgan aksiyadagilar ayiriladi", async () => {
    const t = await setup();
    const sale = { id: 1, title: 'Haftalik', start: 1, finish: 2, series: null, image: null };
    t.bot.shop = { sales: [{ ...sale, involved: 7, suitable: 7 }, { ...sale, id: 2, start: 2, involved: 3, suitable: 10 }, { ...sale, id: 3, start: 3, involved: 2, suitable: 0 }] };
    expect((await t.service.overview(t.actor, true)).shops[0]!.sales.map((x) => x.suitable)).toEqual([0, 7, 0]);
  });

  it("bot ishlamasa ham yangilash to'xtamaydi", async () => {
    const t = await setup();
    await t.service.save(t.actor, t.shop.id, { on: true });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.bot.fail = new SlotboxBotError('unavailable');
    await expect(t.service.refreshGuards([t.user.id], { now: Date.now() })).resolves.toBeTypeOf('number');
    quiet.mockRestore();
  });
});
