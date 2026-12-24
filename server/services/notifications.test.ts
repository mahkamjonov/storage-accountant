import { describe, expect, it } from 'vitest';
import { TelegramError, type TelegramSender } from '../integrations/telegram/bot.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { expectAppError, makeUser } from '../testing.ts';
import { InventoryService } from './inventory.ts';
import { NotificationService } from './notifications.ts';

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

  return { repo, bot, service, user };
}

describe('NotificationService', () => {
  it("hisobot: tugagan, jo'natish kerak va tez tugaydiganlar; HTML xavfsiz", async () => {
    clock = new Date('2026-12-19T05:00:00Z');
    const { bot, service, user } = await setup();
    await service.save(user.id, { enabled: true, hour: 9, days: 14 });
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
  });

  it('rejali: belgilangan soatdan keyin kuniga bir marta', async () => {
    clock = new Date('2026-12-19T02:00:00Z'); // Toshkent 07:00
    const { bot, service, user } = await setup();
    await service.save(user.id, { enabled: true, hour: 9 });
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });

    clock = new Date('2026-12-19T04:05:00Z'); // 09:05
    expect(await service.runDue()).toEqual({ checked: 1, sent: 1 });
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });
    expect(bot.sent).toHaveLength(1);

    clock = new Date('2026-12-20T06:00:00Z'); // ertasi kuni 11:00 — o'tkazib yuborilgan soat ham hisob
    expect((await service.runDue()).sent).toBe(1);
  });

  it("soat o'tgandan keyin yoqilsa — bugun emas, ertadan", async () => {
    clock = new Date('2026-12-19T10:00:00Z'); // 15:00
    const { bot, service, user } = await setup();
    await service.save(user.id, { enabled: true, hour: 9 });
    expect((await service.runDue()).sent).toBe(0);
    clock = new Date('2026-12-20T04:30:00Z');
    expect((await service.runDue()).sent).toBe(1);
    expect(bot.sent).toHaveLength(1);
  });

  it("o'chirilsa — yuborilmaydi; noto'g'ri qiymatlar rad etiladi", async () => {
    clock = new Date('2026-12-19T02:00:00Z');
    const { service, user } = await setup();
    await service.save(user.id, { enabled: true });
    await service.save(user.id, { enabled: false });
    clock = new Date('2026-12-19T06:00:00Z');
    expect(await service.runDue()).toEqual({ checked: 0, sent: 0 });
    await expectAppError(service.save(user.id, { hour: 3 }), 'INVALID_HOUR');
    await expectAppError(service.save(user.id, { days: 5 }), 'INVALID_DAYS');
  });

  it('bot bloklangan bo\'lsa — tushunarli xato saqlanadi', async () => {
    clock = new Date('2026-12-19T05:00:00Z');
    const { bot, service, user } = await setup();
    bot.fail = new TelegramError('Forbidden: bot was blocked by the user', true);
    await expectAppError(service.sendNow(user.id), 'TELEGRAM_FAILED');
    expect((await service.status(user.id)).lastError).toContain('Start');
  });
});
