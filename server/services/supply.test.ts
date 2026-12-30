import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { signBody } from '../auth/telegramLogin.ts';
import { cleanBotUrl, HttpSlotboxBot, SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { UzumApiError, type RawInvoiceProduct } from '../integrations/uzum/client.ts';
import { UzumSyncService } from '../integrations/uzum/sync.ts';
import { transitBySku } from '../integrations/uzum/transit.ts';
import type { Repository } from '../storage/repository.ts';
import { adapters, expectAppError, makeUser, testBox } from '../testing.ts';
import { InventoryService } from './inventory.ts';
import { SupplyService, type Actor } from './supply.ts';

const SLOT: [number, number] = [1_800_000_000_000, 1_800_003_600_000];

class FakeBot implements SlotboxBot {
  calls: { action: string; telegramId: number; body: any }[] = [];
  fail: SlotboxBotError | null = null;
  invoice = { id: 900, shop_id: 7, number: '110000000900', status: 'CREATED', units: 5, stock: { id: 34, title: 'FM', address: 'Sergeli' }, slot: null as [number, number] | null, has_time: false, updates_left: null, search: null };
  async call<T>(action: string, telegramId: number, body: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ action, telegramId, body });
    if (this.fail) throw this.fail;
    if (action === 'access') return { shops: { 7: { connected: true, free: false, short: 5_000 } }, phone: '+998', price: 25_000, balance: 20_000, search_hours: 12 } as T;
    if (action === 'balance') return { balance: 20_000 } as T;
    if (action === 'slots') return { stock: this.invoice.stock, slots: [SLOT] } as T;
    if (action === 'invoices') return { invoices: [this.invoice, { ...this.invoice, id: 901 }, { ...this.invoice, id: 5, shop_id: 999 }] } as T;
    if (action === 'searches') return { active: [{ id: 900, shop_id: 7, checked: 5 }, { id: 5, shop_id: 999, checked: null }], found: [{ id: 901, shop_id: 7, at: 9, from: SLOT[0] }] } as T;
    if (action === 'act') return { pdf: 'JVBERi0=' } as T;
    if (action === 'cancel') return {} as T;
    if (body.time_from) this.invoice = { ...this.invoice, slot: SLOT, has_time: true };
    return { invoice: this.invoice } as T;
  }
}

class FakeActions {
  sent: any[] = [];
  printed: any[] = [];
  error: UzumApiError | null = null;
  async labelTypes() {
    return [{ id: 1, title: '43x25', printType: 'ThermalPrinter', length: 43, width: 25 }];
  }
  async printLabels(shopId: number, data: any[]) {
    this.printed.push({ shopId, data });
    return new Uint8Array([37, 80, 68, 70]);
  }
  async sendPrices(shopId: number, productId: number, skuList: any[]) {
    if (this.error) throw this.error;
    this.sent.push({ shopId, productId, skuList });
  }
  async invoiceProducts(): Promise<RawInvoiceProduct[]> {
    return [{ id: 70, skuForInvoiceDtoList: [{ id: 102, quantityToStock: 4 }] }];
  }
}

describe.each(adapters)('SupplyService (%s)', (_name, make) => {
  let open: Repository | null = null;
  afterEach(async () => {
    await open?.close?.();
    open = null;
  });

  async function setup() {
    const repo = (open = await make());
    const inventory = new InventoryService(repo);
    const box = testBox();
    const uzum = new UzumSyncService(repo, inventory, { apiFor: () => ({ shops: async () => [{ id: 7, name: 'Mira' }] }) as never, box });
    const user = await makeUser(repo, 5001);
    const { shops } = await uzum.connect(user.id, 'kalit');
    const shop = shops[0]!;
    const sku = (skuId: number, price: number) => ({ skuId, shopId: 7, productId: 70, productTitle: 'Futbolka', skuTitle: `F-${skuId}`, article: null, sellerSkuCode: null, barcode: String(skuId), characteristics: null, image: null, quantityActive: 1, price, purchasePrice: skuId === 101 ? 30_000 : null, commission: 10, archived: false, updatedAt: new Date().toISOString() });
    await repo.replaceUzumSkus([7], [sku(101, 90_000), sku(102, 95_000)]);
    const { product } = { product: await inventory.createProduct(shop.id, { name: 'Futbolka', lowStockThreshold: 0, variants: [{ code: 'F-101', attributes: [{ name: 'Rang', value: 'Qora' }], initialOwn: 10 }, { code: 'F-102', attributes: [{ name: 'Rang', value: 'Oq' }] }] }) };
    const [a, b] = product.variants;
    await repo.updateVariant(a!.id, { uzumSkuId: 101 });
    await repo.updateVariant(b!.id, { uzumSkuId: 102 });
    const bot = new FakeBot();
    const actions = new FakeActions();
    const service = new SupplyService(repo, uzum, bot, () => actions, box, 'bot');
    const actor: Actor = { id: user.id, telegramId: user.telegramId, shops: await repo.listShops({ userId: user.id }) };
    const input = { requestId: 'request-1', stockId: 34, lines: [{ variantId: a!.id, quantity: 5 }] };
    return { repo, inventory, uzum, bot, actions, service, actor, shop, a: a!, b: b!, input };
  }

  it("Do'kon ulash: kalit ochadigan do'konlar ID'si va holati bilan; begona do'kon botga so'ralmaydi", async () => {
    const t = await setup();
    const r = await t.service.accessAll(t.actor, true);
    expect(r).toEqual({ phone: '+998', shops: [{ shopId: t.actor.shops.find((s) => s.uzumShopId === 7)!.id, uzumShopId: 7, name: 'Mira', connected: true }] });
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'access', body: { owned: [7], fresh: true } });
    // Kaliti bor odamdan birinchi kirishdagi kalit so'ralmaydi, yo'q odamdan so'raladi.
    expect(await t.uzum.needsKey(t.actor.id)).toBe(false);
    expect(await t.uzum.needsKey((await makeUser(t.repo, 5002)).id)).toBe(true);
  });

  it("ruxsat va narxni botdan oladi, faqat o'z kaliti ochadigan do'konga kafil bo'ladi", async () => {
    const t = await setup();
    expect(await t.service.access(t.actor, t.shop.id)).toEqual({ connected: true, free: false, package: false, slots: 0, short: 5_000, phone: '+998', price: 25_000, balance: 20_000, searchHours: 12, topUpUrl: 'https://t.me/bot?start=balans' });
    expect(t.bot.calls[0]).toMatchObject({ action: 'access', telegramId: 5001, body: { owned: [7] } });

    const key = (await t.repo.getUzumKey(t.actor.id))!;
    await t.repo.setUzumKeyInvalid(key.id, new Date().toISOString());
    await expectAppError(t.service.access(t.actor, t.shop.id), 'UZUM_NOT_CONNECTED');
    // Ro'yxat bo'sh ko'rinmaydi: nakladnoylar turibdi, faqat kalit eskirgan.
    await expectAppError(t.service.list(t.actor), 'UZUM_NOT_CONNECTED');
    expect(await t.service.list({ ...t.actor, shops: [] })).toEqual([]);
    expect(t.bot.calls).toHaveLength(1);
  });

  it("balans botdan, to'ldirish havolasi bilan; Uzum kaliti kerak emas", async () => {
    const t = await setup();
    expect(await t.service.balance({ ...t.actor, shops: [] })).toEqual({ balance: 20_000, topUpUrl: 'https://t.me/bot?start=balans' });
    expect(t.bot.calls).toEqual([{ action: 'balance', telegramId: 5001, body: {} }]);
  });

  it("faol va topilgan qidiruvlar: faqat o'z do'konlariniki, kaliti yo'q odamga so'rov ketmaydi", async () => {
    const t = await setup();
    expect(await t.service.searches(t.actor)).toEqual({ active: [{ id: 900, shopId: t.shop.id, checked: 5 }], found: [{ id: 901, shopId: t.shop.id, at: 9, from: SLOT[0] }] });
    expect(t.bot.calls).toEqual([{ action: 'searches', telegramId: 5001, body: { owned: [7] } }]);
    expect(await t.service.searches({ ...t.actor, shops: [] })).toEqual({ active: [], found: [] });
    expect(t.bot.calls).toHaveLength(1);
  });

  it("nakladnoy yaratadi, omborimdan ayiradi va yo'lda deb yozadi; bekor qilinsa qaytaradi", async () => {
    const t = await setup();
    const s = await t.service.create(t.actor, t.shop.id, { ...t.input, timeFrom: SLOT[0] });
    expect(s).toMatchObject({ id: 900, shopId: t.shop.id, slot: SLOT, lines: [{ variantId: t.a.id, quantity: 5 }], done: [] });
    expect(t.bot.calls.at(-1)!.body).toEqual({ shop_id: 7, request_id: 'request-1', stock_id: 34, items: [{ sku: 101, price: 30_000, quantity: 5 }], time_from: SLOT[0] });

    const variant = async () => (await t.inventory.listProducts(t.shop.id))[0]!.variants.find((v) => v.id === t.a.id)!;
    expect(await variant()).toMatchObject({ incoming: 5, stock: { own: 5, uzum: 5 } });
    // Takror yozilmaydi: yangilash ham shu hujjatni ko'radi.
    await t.uzum.recordInvoice({ id: 900, uzumShopId: 7, number: '110000000900', cancelled: false }, [{ skuId: 101, quantity: 5 }]);
    expect((await variant()).stock.own).toBe(5);

    await t.service.cancel(t.actor, t.shop.id, 900);
    expect(await variant()).toMatchObject({ incoming: 0, stock: { own: 10, uzum: 0 } });
    expect((await transitBySku(t.repo, [7])).size).toBe(0);
  });

  it("tannarxsiz, begona va noto'g'ri tovar bilan botga murojaat qilmaydi", async () => {
    const t = await setup();
    const make1 = (lines: unknown) => t.service.create(t.actor, t.shop.id, { ...t.input, lines });
    await expectAppError(make1([{ variantId: t.b.id, quantity: 1 }]), 'COST_REQUIRED');
    await expectAppError(make1([{ variantId: 'yoq', quantity: 1 }]), 'VARIANT_NOT_FOUND');
    await expectAppError(make1([{ variantId: t.a.id, quantity: 0 }]), 'INVALID_QUANTITY');
    await expectAppError(make1([{ variantId: t.a.id, quantity: 1 }, { variantId: t.a.id, quantity: 1 }]), 'INVALID');
    await expectAppError(make1([]), 'ITEMS_REQUIRED');
    await expectAppError(make1(Array.from({ length: 101 }, () => ({ variantId: t.a.id, quantity: 1 }))), 'TOO_MANY_ITEMS');
    await expectAppError(t.service.create(t.actor, t.shop.id, { ...t.input, requestId: 'x' }), 'INVALID');
    await expectAppError(t.service.create(t.actor, 'begona', t.input), 'SHOP_NOT_FOUND');
    expect(t.bot.calls).toEqual([]);
    await t.repo.updateVariant(t.b.id, { costPrice: 20_000 });
    expect((await make1([{ variantId: t.b.id, quantity: 1 }])).lines).toEqual([{ variantId: t.b.id, quantity: 1 }]);
  });

  it("bot xatosini oddiy gapga aylantiradi va hisobni o'zgartirmaydi", async () => {
    const t = await setup();
    const codes = { slot_taken: 'SLOT_TAKEN', short: 'SHORT', not_connected: 'SUPPLY_ACCESS', forbidden: 'SUPPLY_ROLE', unclear: 'UNCLEAR', settling: 'SUPPLY_WAIT', timeout: 'SUPPLY_WAIT', offline: 'SUPPLY_DOWN', nimadir: 'SUPPLY_DOWN' };
    for (const [code, expected] of Object.entries(codes)) {
      t.bot.fail = new SlotboxBotError(code);
      await expectAppError(t.service.create(t.actor, t.shop.id, t.input), expected);
    }
    t.bot.fail = new SlotboxBotError('refused', 'SKU tayyor emas');
    expect((await expectAppError(t.service.create(t.actor, t.shop.id, t.input), 'UZUM_REFUSED')).message).toContain('SKU tayyor emas');
    expect((await transitBySku(t.repo, [7])).size).toBe(0);
  });

  it("ro'yxat faqat o'z do'konlariniki; tarkibi noma'lum bo'lsa Uzumdan o'qiydi; belgilar saqlanadi", async () => {
    const t = await setup();
    await t.service.create(t.actor, t.shop.id, t.input);
    expect(await t.service.setDone(t.actor, 900, ['act', 'qr', 'boshqa'])).toEqual({ done: ['qr', 'act'] });
    const list = await t.service.list(t.actor);
    expect(list.map((s) => [s.id, s.lines?.length ?? null, s.done.length])).toEqual([[900, 1, 2], [901, null, 0]]);
    t.bot.invoice = { ...t.bot.invoice, id: 901 };
    expect((await t.service.one(t.actor, t.shop.id, 901)).lines).toEqual([{ variantId: t.b.id, quantity: 4 }]);
  });

  it('vaqt, qidiruv va dalolatnoma botga boradi', async () => {
    const t = await setup();
    expect((await t.service.slots(t.actor, t.shop.id, { lines: t.input.lines })).slots).toEqual([SLOT]);
    expect(t.bot.calls.at(-1)!.body).toEqual({ shop_id: 7, items: [{ sku: 101, price: 30_000, quantity: 5 }] });
    await t.service.slots(t.actor, t.shop.id, { invoiceId: 900 });
    expect((await t.service.setTime(t.actor, t.shop.id, 900, SLOT[0])).hasTime).toBe(true);
    await t.service.search(t.actor, t.shop.id, 900, ['2027-01-10']);
    await t.service.stopSearch(t.actor, t.shop.id, 900);
    expect(await t.service.act(t.actor, t.shop.id, 900)).toEqual({ pdf: 'JVBERi0=' });
    expect(t.bot.calls.slice(1).map((c) => c.action)).toEqual(['slots', 'set_time', 'search', 'stop_search', 'act']);
  });

  it("nakleykani 100 tadan bo'lib oladi", async () => {
    const t = await setup();
    expect((await t.service.labelTypes(t.actor))[0]).toMatchObject({ id: 1, thermal: true, length: 43 });
    const lines = [{ variantId: t.a.id, quantity: 230 }, { variantId: t.b.id, quantity: 4 }];
    expect(await t.service.labels(t.actor, t.shop.id, { typeId: 1, lines })).toEqual({ pdf: 'JVBERg==', parts: 3 });
    await t.service.labels(t.actor, t.shop.id, { typeId: 1, lines, part: 2 });
    expect(t.actions.printed.map((p) => p.data.map((d: any) => [d.skuId, d.amount]))).toEqual([[[101, 100], [102, 4]], [[101, 30]]]);
    await expectAppError(t.service.labels(t.actor, t.shop.id, { typeId: 1, lines, part: 3 }), 'INVALID');
  });

  it("narxni Uzumga yuboradi va saytda darrov ko'rsatadi; Uzum rad etsa eskisi qoladi", async () => {
    const t = await setup();
    const price = async () => (await t.inventory.listProducts(t.shop.id))[0]!.variants.map((v) => v.pricing.price);
    await t.service.setPrices(t.actor, [{ variantId: t.a.id, price: 80_000, strikeFrom: 90_000 }, { variantId: t.b.id, price: 80_000 }]);
    expect(t.actions.sent).toEqual([{ shopId: 7, productId: 70, skuList: [{ skuId: 101, fullPrice: 90_000, sellPrice: 80_000 }, { skuId: 102, fullPrice: 80_000, sellPrice: 80_000 }] }]);
    expect(await price()).toEqual([80_000, 80_000]);
    t.actions.error = new UzumApiError(400, 'SKU aksiyada');
    expect((await expectAppError(t.service.setPrices(t.actor, [{ variantId: t.a.id, price: 70_000 }]), 'UZUM_REFUSED')).message).toBe('SKU aksiyada');
    expect(await price()).toEqual([80_000, 80_000]);
    t.actions.error = null;
    for (const p of [0, 999, 1.5, '80000', null]) await expectAppError(t.service.setPrices(t.actor, [{ variantId: t.a.id, price: p }]), 'INVALID_PRICE');
    await expectAppError(t.service.setPrices(t.actor, [{ variantId: t.a.id, price: 80_000, strikeFrom: 70_000 }]), 'INVALID_PRICE');
    await expectAppError(t.service.setPrices({ ...t.actor, shops: [] }, [{ variantId: t.a.id, price: 80_000 }]), 'VARIANT_NOT_FOUND');
    expect(t.actions.sent).toHaveLength(1);
  });

  it("bot serveri ulanmagan bo'lsa, ochiq aytadi", async () => {
    const t = await setup();
    const off = new SupplyService(t.repo, t.uzum, null, () => t.actions, testBox());
    expect(off.available).toBe(false);
    expect(await off.list(t.actor)).toEqual([]);
    await expectAppError(off.create(t.actor, t.shop.id, t.input), 'SUPPLY_DOWN');
  });
});

describe('HttpSlotboxBot', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());
  const serve = async (answer: (raw: string, signature: string) => unknown) => {
    const server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const a = answer(raw, String(req.headers['x-slotbox-signature']));
        if (a !== undefined) res.setHeader('content-type', 'application/json').end(JSON.stringify(a));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => {
      server.closeAllConnections();
      server.close();
    };
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  it("so'rovni imzolaydi va javobni qaytaradi", async () => {
    const url = await serve((raw, signature) => {
      const body = JSON.parse(raw);
      return { ok: true, signed: signature === signBody('sir', raw), body, fresh: Math.abs(body.ts - Date.now() / 1000) < 5 };
    });
    expect(await new HttpSlotboxBot(url, 'sir', 1000).call('act', 42, { shop_id: 7 })).toMatchObject({ signed: true, fresh: true, body: { action: 'act', telegram_id: 42, shop_id: 7 } });
  });

  it('rad, kutish va uzilishni ajratadi', async () => {
    const refused = new HttpSlotboxBot(await serve(() => ({ ok: false, error: 'short', short: 5 })), 'sir', 1000);
    await expect(refused.call('search', 1)).rejects.toMatchObject({ code: 'short', extra: { short: 5 } });
    close!();
    const slow = new HttpSlotboxBot(await serve(() => undefined), 'sir', 60);
    await expect(slow.call('create', 1)).rejects.toMatchObject({ code: 'timeout' });
    await expect(new HttpSlotboxBot('http://127.0.0.1:1', 'sir', 1000).call('create', 1)).rejects.toMatchObject({ code: 'offline' });
  });

  it('faqat https manzilni oladi', () => {
    expect(cleanBotUrl('https://1-2-3-4.sslip.io/')).toBe('https://1-2-3-4.sslip.io');
    expect(cleanBotUrl('http://localhost:8090')).toBe('http://localhost:8090');
    expect(cleanBotUrl('http://1-2-3-4.sslip.io')).toBeNull();
    expect(cleanBotUrl('salom')).toBeNull();
    expect(cleanBotUrl('')).toBeNull();
  });
});
