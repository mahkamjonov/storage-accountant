import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, planNeed, readSupplyLink } from '../../domain/index.ts';
import { TelegramError, type LinkButton, type TelegramSender } from '../integrations/telegram/bot.ts';
import { invoiceChange, noteInvoice } from '../integrations/uzum/invoiceNews.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { makeUser } from '../testing.ts';
import { AlertService } from './alerts.ts';
import { InventoryService } from './inventory.ts';
import { NotificationService } from './notifications.ts';

class FakeBot implements TelegramSender {
  sent: { chatId: number; html: string; button: LinkButton | null }[] = [];
  fail: Error | null = null;
  async sendMessage(chatId: number, html: string, button?: LinkButton | null): Promise<void> {
    if (this.fail) throw this.fail;
    this.sent.push({ chatId, html, button: button ?? null });
  }
}

const DAY = new Date('2026-12-19T05:00:00Z'); // Toshkent 10:00

async function setup() {
  let clock = DAY;
  const now = () => clock;
  const repo = new MemoryRepository();
  const inventory = new InventoryService(repo, now);
  const bot = new FakeBot();
  const user = await makeUser(repo, 555);
  const shop = await repo.createShop({ name: "Do'kon <1>" });
  await repo.updateShop(shop.id, { uzumShopId: 7 });
  await repo.addShopMember({ shopId: shop.id, userId: user.id, source: 'owner' });
  const alerts = new AlertService(repo, inventory, bot, { appUrl: 'https://slotbox.example', now, goodsMs: 0 });
  const add = async (code: string, sent: number, sold: number) => {
    const id = (await inventory.createProduct(shop.id, { name: code, variants: [{ code }] })).variants[0]!.id;
    await inventory.recordMovement({ variantId: id, type: 'received', quantity: sent, date: '2026-11-01' });
    await inventory.recordMovement({ variantId: id, type: 'to_uzum', quantity: sent, date: '2026-11-01' });
    if (sold) await inventory.recordMovement({ variantId: id, type: 'sold', quantity: sold, date: '2026-12-10' });
    return id;
  };
  const low = await add('Parda', 33, 30); // 3 ta qoldi, kuniga 1 ta → 3 kun, 35 − 3 = 32 kerak
  await add('Gilam', 100, 30); // 70 kun
  const check = async () => {
    const before = bot.sent.length;
    await alerts.run([user.id]);
    return bot.sent.slice(before);
  };
  return { repo, inventory, bot, user, shop, low, add, check, alerts, now, at: (iso: string) => (clock = new Date(iso)) };
}

const sku = (skuId: number, title: string, price: number) => ({ skuId, shopId: 7, productId: 70, productTitle: title, skuTitle: title, article: null, sellerSkuCode: null, barcode: '1', characteristics: null, image: null, quantityActive: 70, price, purchasePrice: null, commission: 10, archived: false, updatedAt: DAY.toISOString() });

describe('Tezkor xabarlar', () => {
  it("tovar tugayapti: tayyor son va o'sha tovarni ochadigan tugma, bir marta; to'ldirilib yana tugasa — yana", async () => {
    const { bot, inventory, low, check, repo, user, add } = await setup();
    const [m] = await check();
    expect(bot.sent).toHaveLength(1);
    expect(m!.chatId).toBe(555);
    expect(m!.html).toContain('<b>1 ta tovar tugayapti</b>');
    expect(m!.html).toContain("3 ta qoldi, 3 kunga yetadi. <b>32 ta jo'nating</b>");
    expect(m!.html).not.toContain('Gilam');
    expect(m!.button!.text).toBe('Nakladnoy yaratish: 32 dona');

    // Tugma ochadigan sahifa o'sha SKU'ni, o'sha muddat bilan topadi — son xabardagi bilan bir xil.
    const url = new URL(m!.button!.url);
    expect(url.pathname).toBe('/taminot');
    const pick = readSupplyLink(url.searchParams)!;
    const variants = (await inventory.listProducts((await repo.listShops({ userId: user.id }))[0]!.id)).flatMap((p) => p.variants);
    const picked = variants.filter((v) => pick.has(v.id));
    expect(picked.map((v) => v.id)).toEqual([low]);
    expect(planNeed(picked[0]!, pick.settings!).suggested).toBe(32);

    expect(await check()).toEqual([]);
    // Yangi tugagani o'zi aytiladi, eskisi takrorlanmaydi.
    await add('Tyul', 10, 10);
    const [next] = await check();
    expect(next!.html).toContain('Tyul');
    expect(next!.html).toContain('Uzumda tugagan');
    expect(next!.html).not.toContain('Parda');

    await inventory.recordMovement({ variantId: low, type: 'received', quantity: 60, date: '2026-12-11' });
    await inventory.recordMovement({ variantId: low, type: 'to_uzum', quantity: 60, date: '2026-12-11' });
    expect(await check()).toEqual([]);
    await inventory.recordMovement({ variantId: low, type: 'sold', quantity: 60, date: '2026-12-15' });
    expect((await check())[0]!.html).toContain('Parda');
  });

  it("Ta'minlashlarda tanlangan muddat va til xabarda ham ishlaydi", async () => {
    const { bot, repo, inventory, user, check } = await setup();
    const settings = new NotificationService(repo, inventory, bot);
    await settings.save(user.id, { lang: 'ru', cover: 14, lead: 3 });
    await expect(settings.save(user.id, { cover: 15, lead: 3 })).rejects.toThrow();
    const [m] = await check();
    expect(m!.html).toContain('Отправьте 16 шт.'); // 14 + 5 kun = 19, − 3; saqlangan eski yo'l kuni (3) hisobga olinmaydi
    expect(m!.button!.url).toContain('kun=14&yol=5');
  });

  it("zararga sotilyapti: bir marta, narx tuzalib yana tushsa — yana", async () => {
    const { repo, shop, check } = await setup();
    const v = (await repo.listVariants({ shopId: shop.id })).find((x) => x.code === 'Gilam')!;
    await repo.updateVariant(v.id, { uzumSkuId: 101, costPrice: 70_000 });
    const price = (p: number) => repo.replaceUzumSkus([7], [sku(101, 'Gilam', p)]);
    await price(100_000);
    expect((await check()).map((m) => m.html).join()).not.toContain('zararga');
    await price(75_000);
    const [m] = await check();
    expect(m!.html).toContain('Sotuvdagi 1 ta tovar zararga sotilyapti');
    expect(m!.html).toContain("75 000 so'mga sotilyapti, har sotuvda 2 500 so'm yo'qotasiz.");
    expect(m!.button!.url).toBe('https://slotbox.example/narx?guruh=zarar');
    expect(await check()).toEqual([]);
    await price(100_000);
    expect(await check()).toEqual([]);
    await price(75_000);
    expect(await check()).toHaveLength(1);
  });

  it("nakladnoy: birinchi marta eskilari aytilmaydi, keyin har o'zgarish bir marta", async () => {
    const { repo, shop, check } = await setup();
    const news = { id: 5, number: '1005', stage: 'open' as const, text: "Yo'lda", units: 40, accepted: null };
    await noteInvoice(repo, 7, news, 1);
    await check(); // tugayotgan tovar; nakladnoy eslab qolindi
    expect(await check()).toEqual([]);

    await noteInvoice(repo, 7, { ...news, stage: 'accepted', text: null, accepted: 38 }, 1); // soat orqada bo'lsa ham o'qiladi
    await noteInvoice(repo, 7, { ...news, stage: 'accepted', text: null, accepted: 38 }, 2); // ikkinchi kalit — takror
    const got = await check();
    expect(got).toHaveLength(1);
    expect(got[0]!.html).toBe('<b>Nakladnoy № 1005</b>\nUzum 40 donadan 38 tasini qabul qildi');
    expect(got[0]!.button).toBeNull();
    expect(await check()).toEqual([]);

    await noteInvoice(repo, 7, { ...news, id: 6, number: '1006', text: 'Qabul <boshlandi>' }, 3);
    const [open] = await check();
    expect(open!.html).toContain('Qabul &lt;boshlandi&gt;, 40 dona');
    expect(open!.button!.url).toBe(`https://slotbox.example/taminot/${shop.id}/6`);

    await noteInvoice(repo, 7, { ...news, id: 6, number: '1006', stage: 'cancelled', text: null }, 4);
    await noteInvoice(repo, 7, { ...news, id: 7, number: '1007', stage: 'rejected', text: null }, 5);
    const [both] = await check();
    expect(both!.html).toContain("2 ta nakladnoy holati o'zgardi");
  });

  it('kechasi kelmaydi, xato bo\'lsa yo\'qolmaydi, bloklangan botga qayta-qayta urinilmaydi', async () => {
    const { bot, check, at, alerts, user } = await setup();
    at('2026-12-19T18:30:00Z'); // 23:30
    expect(await check()).toEqual([]);
    at('2026-12-20T03:30:00Z'); // 08:30
    bot.fail = new TelegramError('offline', false);
    expect(await check()).toEqual([]);
    bot.fail = new TelegramError('blocked', true);
    expect(await check()).toEqual([]);
    bot.fail = null;
    expect(await check()).toEqual([]);
    at('2026-12-20T10:00:00Z');
    // Ikki ishchi birga ishlasa ham bitta xabar
    await Promise.all([alerts.run([user.id]), alerts.run([user.id])]);
    expect(bot.sent).toHaveLength(1);
  });

  it("tovarlar soatiga bir marta, nakladnoylar har yangilashda tekshiriladi", async () => {
    const { repo, inventory, bot, user, now, at, add } = await setup();
    const alerts = new AlertService(repo, inventory, bot, { now });
    await alerts.run([user.id]);
    await add('Tyul', 10, 10);
    await noteInvoice(repo, 7, { id: 5, number: '1005', stage: 'accepted', text: null, units: 4, accepted: 4 }, 1);
    at('2026-12-19T05:20:00Z');
    await alerts.run([user.id]);
    expect(bot.sent.slice(1).map((m) => m.html)).toEqual([expect.stringContaining('Uzum qabul qildi, 4 dona')]);
    at('2026-12-19T06:00:00Z');
    await alerts.run([user.id]);
    expect(bot.sent).toHaveLength(3);
    expect(bot.sent[2]).toMatchObject({ html: expect.stringContaining('Tyul'), button: null });
  });

  it("holat o'zgarishi: faqat sotuvchiga ma'nosi borlari", () => {
    const inv = (value: string, more = {}) => ({ id: 1, invoiceNumber: 11, invoiceStatus: { value, text: `t-${value}` }, totalToStock: 5, ...more });
    expect(invoiceChange(undefined, inv('CREATED'))).toBeNull(); // yangi nakladnoy
    expect(invoiceChange('v2|CREATED||5|1:5', inv('CREATED', { totalToStock: 6 }))).toBeNull(); // soni o'zgardi
    expect(invoiceChange('v2|CREATED||5|', inv('IN_PROGRESS'))).toMatchObject({ stage: 'open', text: 't-IN_PROGRESS' });
    expect(invoiceChange('v2|CREATED||5|', inv('ACCEPTED'))).toMatchObject({ stage: 'accepted', text: null, units: 5, accepted: null });
    expect(invoiceChange('v2|CREATED||5|', inv('CREATED', { dateAccepted: '2026-12-19' }))).toMatchObject({ stage: 'accepted' });
    expect(invoiceChange('v2|ACCEPTED|2026-12-19|5|', inv('COMPLETED', { dateAccepted: '2026-12-19' }))).toBeNull();
    expect(invoiceChange('v2|CREATED||5|', inv('CANCELED'))).toMatchObject({ stage: 'cancelled' });
  });

  it('havola buzilgan bo\'lsa — oddiy sahifa', () => {
    expect(readSupplyLink(new URLSearchParams(''))).toBeNull();
    expect(readSupplyLink(new URLSearchParams('tovar=a.b'))).toBeNull();
    expect(readSupplyLink(new URLSearchParams('tovar=12345678&kun=999&yol=5'))!.settings).toBeNull();
    expect(DEFAULT_PLAN).toEqual({ cover: 30, lead: 5 });
  });
});
