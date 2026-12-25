import { describe, expect, it } from 'vitest';
import { TelegramError, type TelegramSender } from '../integrations/telegram/bot.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { expectAppError, makeUser } from '../testing.ts';
import { InventoryService } from './inventory.ts';
import { formatDigest, NotificationService } from './notifications.ts';

class FakeBot implements TelegramSender {
  sent: { chatId: number; html: string }[] = [];
  fail: Error | null = null;
  async sendMessage(chatId: number, html: string): Promise<void> {
    if (this.fail) throw this.fail;
    this.sent.push({ chatId, html });
  }
}

// 2026-12-19, Toshkent vaqti bilan soat 10:00 (UTC 05:00).
let clock = new Date('2026-12-19T05:00:00Z');
const now = () => clock;

async function setup() {
  const repo = new MemoryRepository();
  const inventory = new InventoryService(repo, now);
  const bot = new FakeBot();
  const service = new NotificationService(repo, inventory, bot, { appUrl: 'https://slotbox.example', now });
  const user = await makeUser(repo, 555);
  const shop = await repo.createShop({ name: 'Do\'kon <1>' });
  await repo.addShopMember({ shopId: shop.id, userId: user.id, source: 'owner' });

  const record = (variantId: string, type: string, quantity: number, date: string) =>
    inventory.recordMovement({ variantId, type, quantity, date });

  // Tez tugaydigan: Uzumda 6 ta, kuniga 1 ta sotiladi → 6 kun.
  const fast = (await inventory.createProduct(shop.id, { name: 'Parda', variants: [{ code: 'P-1' }] })).variants[0]!.id;
  await record(fast, 'received', 36, '2026-11-01');
  await record(fast, 'to_uzum', 36, '2026-11-01');
  await record(fast, 'sold', 30, '2026-12-10');
  // Tugagan, sotilayotgan edi.
  const gone = (await inventory.createProduct(shop.id, { name: 'Tyul', variants: [{ code: 'T-1' }] })).variants[0]!.id;
  await record(gone, 'received', 10, '2026-11-01');
  await record(gone, 'to_uzum', 10, '2026-11-01');
  await record(gone, 'sold', 10, '2026-12-05');
  // Uzumda tugayapti, omborimda bor → jo'natish kerak.
  const ship = (await inventory.createProduct(shop.id, { name: 'Gilam', variants: [{ code: 'G-1' }] })).variants[0]!.id;
  await record(ship, 'received', 100, '2026-11-01');
  await record(ship, 'to_uzum', 33, '2026-11-01');
  await record(ship, 'sold', 30, '2026-12-01');
  // Sotilmaydigan nol SKU — hisobotga tushmaydi.
  await inventory.createProduct(shop.id, { name: 'Eski', variants: [{ code: 'E-1' }] });

  await repo.saveUzumKey(user.id, 'shifr');
  return { repo, bot, service, user };
}

describe('NotificationService', () => {
  it("hisobot: tugagan, jo'natish kerak va tez tugaydiganlar; HTML xavfsiz", async () => {
    clock = new Date('2026-12-19T05:00:00Z');
    const { bot, service, user } = await setup();
    await service.save(user.id, { hour: 9, days: 14 });
    await service.sendNow(user.id);
    expect(bot.sent).toHaveLength(1);
    const { chatId, html } = bot.sent[0]!;
    expect(chatId).toBe(555);
    expect(html).toContain('Tugadi (sotilayotgan edi) — 1 ta SKU');
    expect(html).toContain('Tyul');
    expect(html).toContain("Uzumga jo'nating — 1 ta SKU");
    expect(html).toContain('Gilam');
    expect(html).toContain('14 kun ichida tugaydi — 1 ta SKU');
    expect(html).toContain('Parda');
    expect(html).not.toContain('Eski');
    expect(html).toContain('https://slotbox.example/mahsulotlar');
    expect(html).not.toMatch(/<1>/);
  });

  it('kechagi sotuv va foyda, zararga sotilayotgan SKU, yangi yo\'qolganlar bir marta', async () => {
    clock = new Date('2026-12-19T05:00:00Z');
    const { repo, bot, service, user } = await setup();
    const [shop] = await repo.listShops({ userId: user.id });
    await repo.updateShop(shop!.id, { uzumShopId: 7 });
    const [v] = (await repo.listVariants({ shopId: shop!.id })).filter((x) => x.code === 'P-1');
    await repo.updateVariant(v!.id, { uzumSkuId: 101, costPrice: 70_000 });
    const sku = { skuId: 101, shopId: 7, productId: 70, productTitle: 'Parda', skuTitle: 'P-1', article: null, sellerSkuCode: null, barcode: '1', characteristics: null, image: null, quantityActive: 6, price: 75_000, purchasePrice: null, commission: 10, archived: false, updatedAt: clock.toISOString() };
    await repo.replaceUzumSkus([7], [sku]);
    await repo.saveUzumEvent({ externalRef: 'order:1', uzumShopId: 7, kind: 'sold', uzumSkuId: 101, skuTitle: 'P-1', sellerSkuCode: null, productTitle: 'Parda', quantity: 2, date: '2026-12-18', label: '1', status: 'applied', reason: null, variantId: v!.id, movementId: null, location: 'uzum', sale: { net: 2, issued: 2, returned: 0, revenue: 200_000, payout: 170_000, commission: 20_000, logistics: 10_000 } } as never);
    await service.sendNow(user.id);
    const html = bot.sent[0]!.html;
    expect(html).toContain("Kecha 2 dona sotildi, 200 000 so'm");
    expect(html).toContain("Foyda: 30 000 so'm");
    expect(html).toContain('Zararga sotilyapti — 1 ta SKU');
    expect(html).toContain("75 000 so'mga sotilyapti, har sotuvda 7 500 so'm yo'qotasiz");
    expect(html).not.toContain('topilmadi');

    // Yangi yo'qolgan dona bir marta aytiladi.
    const row = { skuId: 101, scheme: 'fbo', accepted: 10, sold: 2, way: 0, returned: 0, defected: 0, active: 3, mixed: 0, price: null, commission: null, since: [], purchasePrice: null };
    await repo.setSetting('uzum.lost.7', JSON.stringify({ v: 2, at: clock.toISOString(), skus: [row], short: [] }));
    await service.sendNow(user.id);
    await service.sendNow(user.id);
    expect(bot.sent[1]!.html).toContain('Uzumda 5 dona topilmadi');
    expect(bot.sent[2]!.html).not.toContain('topilmadi');

    // Uzum 3 donasini topdi, keyin yana 1 tasi yo'qoldi: eslab qolingan son kamaymasa, bu aytilmay qolardi.
    const active = (n: number) => repo.setSetting('uzum.lost.7', JSON.stringify({ v: 2, at: clock.toISOString(), skus: [{ ...row, active: n }], short: [] }));
    await active(6);
    await service.sendNow(user.id);
    expect(bot.sent[3]!.html).not.toContain('topilmadi');
    await active(5);
    await service.sendNow(user.id);
    expect(bot.sent[4]!.html).toContain('Uzumda yana 1 dona topilmadi');
  });

  it('rejali: belgilangan soatdan keyin kuniga bir marta', async () => {
    clock = new Date('2026-12-19T02:00:00Z'); // Toshkent 07:00
    const { bot, service, user } = await setup();
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });

    clock = new Date('2026-12-19T04:05:00Z'); // 09:05
    expect(await service.runDue()).toEqual({ checked: 1, sent: 1 });
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });
    expect(bot.sent).toHaveLength(1);

    clock = new Date('2026-12-20T06:00:00Z'); // ertasi kuni 11:00 — o'tkazib yuborilgan soat ham hisob
    expect((await service.runDue()).sent).toBe(1);
  });

  it("yoqilmagan bo'lsa ham o'zi keladi; Uzumi ulanmaganga va kechasi kelmaydi", async () => {
    clock = new Date('2026-12-19T18:30:00Z'); // 23:30
    const { repo, bot, service, user } = await setup();
    await makeUser(repo, 777); // kaliti yo'q
    await repo.setSetting(`notify:${user.id}`, JSON.stringify({ enabled: false, hour: 9, days: 14 })); // eski "o'chiq" yozuvi
    expect((await service.runDue()).sent).toBe(0);
    clock = new Date('2026-12-20T04:30:00Z');
    expect(await service.runDue()).toEqual({ checked: 1, sent: 1 });
    expect(bot.sent.map((m) => m.chatId)).toEqual([555]);
  });

  it('vaqtincha xato: keyingi soatda yana uriniladi; bloklangan botga qayta urinilmaydi', async () => {
    clock = new Date('2026-12-19T04:05:00Z');
    const { bot, service, user } = await setup();
    bot.fail = new TelegramError('offline', false);
    expect(await service.runDue()).toEqual({ checked: 1, sent: 0 });
    expect((await service.status(user.id)).lastError).not.toBeNull();
    bot.fail = null;
    expect(await service.runDue()).toEqual({ checked: 1, sent: 1 });
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });
    expect((await service.status(user.id)).lastError).toBeNull();

    clock = new Date('2026-12-20T04:05:00Z');
    bot.fail = new TelegramError('blocked', true);
    expect((await service.runDue()).checked).toBe(1);
    expect((await service.runDue()).checked).toBe(0);
    // Doim xato bersa ham cheksiz urinilmaydi
    clock = new Date('2026-12-21T04:05:00Z');
    bot.fail = new Error('tarmoq');
    let tries = 0;
    for (let i = 0; i < 10; i++) tries += (await service.runDue()).checked;
    expect(tries).toBe(4);
  });

  it("ikki ishchi birga ishlasa ham bitta xabar boradi; yuborish paytida o'zgartirilgan soat saqlanadi", async () => {
    clock = new Date('2026-12-19T04:05:00Z');
    const { bot, service, user } = await setup();
    const send = bot.sendMessage.bind(bot);
    bot.sendMessage = async (chatId, html) => {
      await service.save(user.id, { hour: 12 });
      await send(chatId, html);
    };
    await Promise.all([service.runDue({ concurrency: 4 }), service.runDue({ concurrency: 4 })]);
    expect(bot.sent).toHaveLength(1);
    expect((await service.status(user.id)).hour).toBe(12);
  });

  it('juda uzun hisobot: qatorlar kamayadi, teglar butun qoladi', () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ shop: "Do'kon & <b>".repeat(8), name: `Kostyum <${i}> `.repeat(6), detail: 'Uzumda 3 ta (~2 kun), omborimda 40 ta' }));
    const text = formatDigest({ out: lines, soon: lines, restock: lines, loss: lines }, { days: 14, appUrl: 'https://slotbox.example', multiShop: true });
    expect(text.length).toBeLessThanOrEqual(3900);
    for (const tag of ['b', 'i', 'a']) expect(text.match(new RegExp(`<${tag}[ >]`, 'g'))?.length).toBe(text.match(new RegExp(`</${tag}>`, 'g'))?.length);
    expect(text).toContain('…va yana');
    expect(text.endsWith('</a>')).toBe(true);
  });

  it("summasi noma'lum sotuv 0 so'm deb aytilmaydi, ayirilmagan narsa ochiq yoziladi", () => {
    const empty = { out: [], soon: [], restock: [], loss: [] };
    const profit = { units: 2, revenue: 200, cost: 100, fees: 40, split: null, expenses: null, tax: 0, net: 60, noCostSkus: 0, noCostUnits: 0, uzumCostUnits: 0 };
    const text = (day: Partial<Parameters<typeof formatDigest>[1]['day'] & object>) => formatDigest(empty, { days: 14, appUrl: null, multiShop: false, day: { units: 5, pricedUnits: 2, revenue: 200, profit, taxed: false, ...day } });
    expect(text({})).toContain('Kecha 5 dona sotildi, 200');
    expect(text({})).toContain("3 dona summasi hali noma'lum");
    expect(text({})).toContain('Soliq hali ayirilmagan');
    expect(text({})).toContain('Saqlash haqi va reklama hali ayirilmagan');
    const none = text({ pricedUnits: 0, revenue: 0, profit: { ...profit, units: 0, net: 0 } });
    expect(none).toContain('Kecha 5 dona sotildi</b>');
    expect(none).not.toMatch(/ 0 so'm|Foyda/);
    expect(text({ pricedUnits: 5, taxed: true, profit: { ...profit, expenses: { storage: 0, ads: 0, withdrawal: 0, other: 0, shared: 0 } } })).not.toMatch(/ayirilmagan|noma'lum/);
  });

  it("to'lovdan bir kun oldin: ertaga tushadigan pul; boshqa kuni va jadval noma'lum bo'lsa aytilmaydi", async () => {
    const { repo, bot, service, user } = await setup();
    const shop = await repo.createShop({ name: 'Uzumdagi', uzumShopId: 7 });
    await repo.addShopMember({ shopId: shop.id, userId: user.id, source: 'owner' });
    const sold = (externalRef: string, payout: number, issuedOn: string) =>
      repo.saveUzumEvent({
        externalRef, uzumShopId: 7, date: issuedOn, kind: 'sold', location: null, uzumSkuId: null, skuTitle: null, sellerSkuCode: null, productTitle: null, quantity: 1, label: 'Buyurtma', status: 'unmatched', reason: null, variantId: null, movementId: null,
        sale: { net: 1, issued: 1, returned: 0, revenue: payout, payout, commission: null, logistics: null, causes: null, issuedOn },
      });
    // Haftalik jadval: 11–17-dekabrda olinganlarning puli 28-dekabrda (dushanba), 1% yechish haqi bilan.
    await sold('a', 5_000_000, '2026-12-12');
    await sold('b', 757_600, '2026-12-17');
    await sold('c', 900_000, '2026-12-18');
    const report = async (at: string) => {
      clock = new Date(at);
      await service.sendNow(user.id);
      return bot.sent.at(-1)!.html;
    };
    expect(await report('2026-12-27T05:00:00Z')).not.toContain('Ertaga');
    await repo.setSetting(`user.${user.id}.payoutSchedule`, 'week');
    expect(await report('2026-12-27T05:00:00Z')).toContain("<b>Ertaga Uzumdan taxminan 5,7 mln so'm tushadi</b>");
    expect(await report('2026-12-26T05:00:00Z')).not.toContain('Ertaga');
    expect(await report('2026-12-28T05:00:00Z')).not.toContain('Ertaga');
    expect(await report('2027-01-06T05:00:00Z')).toContain("taxminan 891 ming so'm tushadi");
    await service.save(user.id, { lang: 'ru' });
    expect(await report('2026-12-27T05:00:00Z')).toContain('Завтра от Uzum придёт примерно 5,7 млн сум');
  });

  it("noto'g'ri qiymatlar rad etiladi", async () => {
    const { service, user } = await setup();
    await expectAppError(service.save(user.id, { hour: 3 }), 'INVALID_HOUR');
    await expectAppError(service.save(user.id, { days: 5 }), 'INVALID_DAYS');
    await expectAppError(service.save(user.id, { lang: 'en' }), 'INVALID');
  });

  it('bot bloklangan bo\'lsa — tushunarli xato saqlanadi', async () => {
    clock = new Date('2026-12-19T05:00:00Z');
    const { bot, service, user } = await setup();
    bot.fail = new TelegramError('Forbidden: bot was blocked by the user', true);
    await expectAppError(service.sendNow(user.id), 'TELEGRAM_FAILED');
    expect((await service.status(user.id)).lastError).toContain('Start');
  });
});
