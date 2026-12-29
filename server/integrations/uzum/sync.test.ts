import { afterEach, describe, expect, it, vi } from 'vitest';
import { monthPeriod } from '../../../domain/index.ts';
import { adapters, expectAppError, makeUser, testBox } from '../../testing.ts';
import { InventoryService } from '../../services/inventory.ts';
import type { Repository } from '../../storage/repository.ts';
import { readInvoiceNews } from './invoiceNews.ts';
import { UzumApiError, type RawExpense, type RawFbsOrder, type RawInvoice, type RawOrderItem, type RawProductCard, type RawReturn, type RawShop, type UzumApi } from './client.ts';
import { fbsOrderEvents, invoiceEvents, mapCatalog, orderEvent, parseCharacteristics, parseUzumDate, returnEvents } from './mapping.ts';
import { readClaims, readLost } from './lost.ts';
import { lostReport, noteLostFile, setLostClaims, setLostPrices } from '../../services/lost.ts';
import { UzumSyncService } from './sync.ts';

/** Xotiradagi soxta Uzum: testda hujjatlarni qo'shib, sinxronlashni tekshiramiz. */
class FakeUzum implements UzumApi {
  cards: RawProductCard[] = [];
  invoices: RawInvoice[] = [];
  returns: RawReturn[] = [];
  orders: RawOrderItem[] = [];
  fbs: RawFbsOrder[] = [];
  calls = 0;
  shopList: RawShop[] = [{ id: 7, name: "Do'kon" }];
  /** Uzum kalitni rad etadi (401). */
  rejectKey = false;

  async shops() {
    if (this.rejectKey) throw new UzumApiError(401, 'Uzum API kaliti qabul qilinmadi.');
    return this.shopList;
  }
  async productsPage(_shopId: number, page: number, size: number) {
    this.calls++;
    return { productList: this.cards.slice(page * size, (page + 1) * size), totalProductsAmount: this.cards.length };
  }
  async invoicesPage(page: number, size: number) {
    this.calls++;
    return this.invoices.slice(page * size, (page + 1) * size);
  }
  async invoiceProducts() {
    return [];
  }
  returnsPageCalls: number[] = [];
  async returnsPage(page: number, size: number) {
    this.returnsPageCalls.push(page);
    return this.returns.slice(page * size, (page + 1) * size);
  }
  async fbsOrdersPage(q: { status: string; page: number; size: number }) {
    return this.fbs.filter((o) => o.status === q.status).slice(q.page * q.size, (q.page + 1) * q.size);
  }
  expenses: RawExpense[] = [];
  expenseCalls: { page: number; dateFrom: number }[] = [];
  noExpenseAccess = false;
  async expensesPage(q: { dateFrom: number; dateTo: number; page: number; size: number }) {
    if (this.noExpenseAccess) throw new UzumApiError(403, 'ruxsat yo\'q');
    this.expenseCalls.push({ page: q.page, dateFrom: q.dateFrom });
    return this.expenses.filter((e) => Number(e.dateCreated) >= q.dateFrom && Number(e.dateCreated) <= q.dateTo).slice(q.page * q.size, (q.page + 1) * q.size);
  }
  async ordersPage(q: { page: number; size: number; dateFrom: number; dateTo: number }) {
    const list = this.orders.filter((o) => typeof o.date !== 'number' || (o.date >= q.dateFrom && o.date <= q.dateTo));
    return { orderItems: list.slice(q.page * q.size, (q.page + 1) * q.size), totalElements: list.length };
  }
}

const NOW = new Date('2026-10-01T12:00:00');


function card(productId: number, title: string, skus: { skuId: number; code: string; chars?: string; qty?: number }[]): RawProductCard {
  return {
    productId,
    title,
    skuList: skus.map((s) => ({
      skuId: s.skuId,
      skuTitle: s.code,
      sellerItemCode: s.code,
      article: s.code,
      characteristics: s.chars ?? null,
      quantityActive: s.qty ?? 0,
    })),
  };
}

function invoice(id: number, lines: { skuId: number; qty: number }[], status = 'CREATED', date = '2026-10-01T09:00:00'): RawInvoice {
  return {
    id,
    invoiceNumber: 1000 + id,
    dateCreated: date,
    invoiceStatus: { value: status },
    totalToStock: lines.reduce((n, l) => n + l.qty, 0),
    shopId: 7,
    productForInvoiceDto: [
      { id: 1, productTitle: 'Hoodie', skuForInvoiceDtoList: lines.map((l) => ({ id: l.skuId, skuTitle: `SKU${l.skuId}`, quantityToStock: l.qty })) },
    ],
  };
}

describe('Uzum hujjatlarini o\'qish (sof funksiyalar)', () => {
  it('sanalar turli formatda keladi', () => {
    expect(parseUzumDate('2026-09-27T10:15:00')).toBe('2026-09-27');
    expect(parseUzumDate('27.09.2026 10:15')).toBe('2026-09-27');
    expect(parseUzumDate(new Date('2026-09-27T10:15:00').getTime())).toBe('2026-09-27');
    expect(parseUzumDate(null)).toBeNull();
  });

  it('katalogda to\'liq kod skuFullTitle\'dan olinadi (skuTitle — faqat qisqa qismi)', () => {
    const [sku] = mapCatalog([
      { productId: 1, title: 'Sport kostyum', skuList: [{ skuId: 5, skuTitle: 'БЕЖЕВ-L', skuFullTitle: 'DINAMUZ-JORDAN-БЕЖЕВ-L', characteristics: 'L, Sargʻish' }] },
    ]);
    expect(sku!.skuTitle).toBe('DINAMUZ-JORDAN-БЕЖЕВ-L');
  });

  it('xususiyatlar matnidan ajratiladi', () => {
    expect(parseCharacteristics('Цвет: Бежевый, Размер одежды: L')).toEqual([
      { name: 'Цвет', value: 'Бежевый' },
      { name: 'Размер одежды', value: 'L' },
    ]);
    // Haqiqiy Uzum javobi: faqat qiymatlar, nomsiz
    expect(parseCharacteristics('L, Sargʻish')).toEqual([
      { name: 'Rang', value: 'Sargʻish' },
      { name: "O'lcham", value: 'L' },
    ]);
    expect(parseCharacteristics('Yashil, 0,5l').map((a) => a.value)).toEqual(['Yashil', '0,5l']);
    expect(parseCharacteristics('100, Oq,42').map((a) => a.value)).toEqual(['Oq', '100', '42']);
    expect(parseCharacteristics('Yashil, 0.5l')).toEqual([
      { name: 'Rang', value: 'Yashil' },
      { name: 'Hajm', value: '0.5l' },
    ]);
    expect(parseCharacteristics('Oq, 100')).toEqual([
      { name: 'Rang', value: 'Oq' },
      { name: "O'lcham", value: '100' },
    ]);
  });

  it('nakladnoy har bir SKU uchun alohida hodisa beradi, bekor qilingani belgilanadi', () => {
    const events = invoiceEvents(invoice(1, [{ skuId: 11, qty: 30 }, { skuId: 12, qty: 5 }], 'CANCELED'), invoice(1, [{ skuId: 11, qty: 30 }, { skuId: 12, qty: 5 }]).productForInvoiceDto!);
    expect(events.map((e) => [e.externalRef, e.quantity, e.cancelled])).toEqual([
      ['invoice:1:sku:11', 30, true],
      ['invoice:1:sku:12', 5, true],
    ]);
  });

  it('sotuvdan bekor qilingan va qaytgan sonlar ayiriladi', () => {
    // `amount` qaytganlarsiz keladi: 2 tasi qolgan, 1 tasi qaytgan — sotilgani 2, xaridor olgani 3.
    expect(orderEvent({ id: 1, amount: 2, amountReturns: 1, dateIssued: NOW.getTime(), sellPrice: 100, sellerProfit: 150, status: 'TO_WITHDRAW', date: NOW.getTime() })).toMatchObject({
      quantity: 2,
      cancelled: false,
      sale: { issued: 3, returned: 1, revenue: 200, payout: 150 },
    });
    // Olib, keyin qaytargan — qaytarish; olishdan oldin bekor qilgan — qaytarish emas.
    expect(orderEvent({ id: 1, amount: 0, amountReturns: 1, dateIssued: NOW.getTime(), status: 'CANCELED', date: NOW.getTime() })).toMatchObject({ cancelled: true, sale: { issued: 1, returned: 1 } });
    expect(orderEvent({ id: 1, amount: 0, amountReturns: 1, dateIssued: null, status: 'CANCELED', date: NOW.getTime() })).toMatchObject({ cancelled: true, sale: { issued: 0, returned: 0 } });
    expect(orderEvent({ id: 2, amount: 1, status: 'CANCELED', date: NOW.getTime() }).cancelled).toBe(true);
  });

  it('qaytarish faqat yakunlanganda hisoblanadi, FBS o\'tkaziladi', () => {
    expect(returnEvents({ id: 1, status: 'CREATED', returnItems: [{ id: 1, skuId: 11, amount: 2 }] })).toBeNull();
    expect(returnEvents({ id: 1, status: 'COMPLETED', type: 'RETURN', returnItems: [{ id: 1, skuId: 11, amount: 2 }] })).toHaveLength(1);
    expect(returnEvents({ id: 1, status: 'COMPLETED', type: 'FBS', returnItems: [{ id: 1, skuId: 11, amount: 2 }] })).toEqual([]);
  });
});

describe.each(adapters)('Uzum sinxronlash (%s)', (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  async function setup() {
    repo = await makeRepo();
    const inventory = new InventoryService(repo, () => NOW);
    const fake = new FakeUzum();
    const uzum = new UzumSyncService(repo, inventory, { apiFor: () => fake, box: testBox(), now: () => NOW });
    // Ilovadagi do'kon Uzumdagi 7-do'kon bilan bog'langan.
    const shop = await repo.createShop({ name: "Do'kon", uzumShopId: 7 });
    const user = await makeUser(repo, 1001);
    // Sotuvchining kartochkasi: Hoodie, 2 variant, artikullar Uzumdagi bilan bir xil.
    const hoodie = await inventory.createProduct(shop.id, {
      name: 'Hoodie',
      variants: [
        { attributes: [{ name: 'Rang', value: 'Qora' }], code: 'HOODIE-QORA', initialOwn: 100 },
        { attributes: [{ name: 'Rang', value: 'Oq' }], code: 'hoodie-oq', initialOwn: 10 },
      ],
    });
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA' }, { skuId: 12, code: 'HOODIE-OQ' }])];
    const [qora, oq] = hoodie.variants;
    const stock = async () => {
      const p = await inventory.getProduct(hoodie.id);
      return Object.fromEntries(p.variants.map((v) => [v.code, v.stock]));
    };
    // Sotuvchi Profilda o'z Uzum kalitini ulaydi.
    await uzum.connect(user.id, 'test-uzum-key');
    const sync = (opts?: { budgetMs?: number }) => uzum.sync(user.id, opts);
    return { inventory, uzum, fake, shop, user, sync, qora: qora!, oq: oq!, stock };
  }

  it('Uzumda nakladnoy yaratilsa, omborimdan avtomatik ayiriladi (artikul bo\'yicha tanib olinadi)', async () => {
    const { uzum, fake, stock, inventory, qora, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }, { skuId: 12, qty: 4 }])];

    const report = await sync();
    expect(report.linked).toBe(2);
    expect(report.changes.applied).toBe(2);
    expect(await stock()).toEqual({
      'HOODIE-QORA': { own: 70, uzum: 30, total: 100 },
      'hoodie-oq': { own: 6, uzum: 4, total: 10 },
    });

    const [m] = await inventory.listMovements({ variantId: qora.id, types: ['to_uzum'] });
    expect(m).toMatchObject({ source: 'uzum', sourceLabel: 'Nakladnoy №1001', quantity: 30 });
  });

  it('qayta yangilashda ikki marta yozilmaydi', async () => {
    const { uzum, fake, stock, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await sync();
    const second = await sync();
    expect(second.changes.applied).toBe(0);
    expect((await stock())['HOODIE-QORA']!.own).toBe(70);
  });

  it('Uzumda nakladnoy bekor qilinsa, yozuv ham bekor qilinadi (tarixda qoladi)', async () => {
    const { uzum, fake, stock, inventory, qora, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await sync();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }], 'CANCELED')];
    const r = await sync();
    expect(r.changes.cancelled).toBe(1);
    expect((await stock())['HOODIE-QORA']!.own).toBe(100);
    const history = await inventory.listMovements({ variantId: qora.id, types: ['to_uzum'] });
    expect(history).toHaveLength(1);
    expect(history[0]!.voidedAt).not.toBeNull();
  });

  it('Uzumda son o\'zgarsa, eski yozuv bekor qilinib yangisi yoziladi', async () => {
    const { uzum, fake, stock, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await sync();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 25 }])];
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 75, uzum: 25, total: 100 });
  });

  it('omborda yetarli bo\'lmasa — qoldiq manfiy bo\'lmaydi, hodisa kutadi va qoldiq to\'g\'rilangach o\'zi yoziladi', async () => {
    const { uzum, fake, stock, inventory, oq, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 12, qty: 15 }])]; // omborda 10 ta
    const r = await sync();
    expect(r.changes.pending).toBe(1);
    expect((await stock())['hoodie-oq']!.own).toBe(10);
    const [pending] = await uzum.listEvents(shop, ['pending']);
    expect(pending!.reason).toContain("omboringizda 10 ta");

    // Sotuvchi "Mahsulot keldi" kiritadi → kutilayotgan jo'natma darhol yoziladi.
    await inventory.recordMovement({ variantId: oq.id, type: 'received', quantity: 5 });
    expect((await stock())['hoodie-oq']).toEqual({ own: 0, uzum: 15, total: 15 });
    expect(await uzum.listEvents(shop, ['pending'])).toHaveLength(0);
  });

  it("ilovada yo'q Uzum SKU'si avtomatik qo'shiladi va uning hujjatlari yoziladi", async () => {
    const { uzum, fake, inventory, shop, sync, user } = await setup();
    // Uzumda yangi kartochka paydo bo'ldi, ilovada esa yo'q
    fake.cards.push(card(700, 'Kepka', [{ skuId: 31, code: 'KEPKA-QORA', chars: 'Qora', qty: 5 }]));
    await sync(); // birinchi yangilash: import (Uzumda 5 ta)
    fake.invoices = [invoice(2, [{ skuId: 31, qty: 3 }])];
    const kepka = (await inventory.listProducts(shop.id)).find((p) => p.uzumProductId === 700)!;
    await inventory.recordMovement({ variantId: kepka.variants[0]!.id, type: 'received', quantity: 10 });
    await sync(); // nakladnoy: omborimdan 3 ta Uzumga
    const after = await inventory.getProduct(kepka.id);
    expect(after.stock).toEqual({ own: 7, uzum: 8, total: 15 });
    expect(await uzum.listEvents(shop, ['unmatched'])).toHaveLength(0);
  });

  it('sotuv va yakunlangan qaytarish yoziladi', async () => {
    const { uzum, fake, stock, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    fake.orders = [{ id: 900, orderId: 77, shopId: 7, amount: 3, status: 'TO_WITHDRAW', sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', date: NOW.getTime() }];
    fake.returns = [{ id: 5, status: 'COMPLETED', type: 'RETURN', completedDate: '2026-10-01T11:00:00', returnItems: [{ id: 1, skuId: 11, amount: 2 }] }];
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 72, uzum: 25, total: 97 });
  });

  it("oylik hisobot: sotuv, summa, qaytarish; bekor qilingan — qaytarish emas; ikkinchi yangilash o'zgartirmaydi", async () => {
    const { fake, inventory, shop, sync, uzum, user } = await setup();
    await uzum.setSyncFrom(user.id, '2026-06-01');
    const at = (d: string) => new Date(`${d}T10:00:00`).getTime();
    const o = (id: number, p: Partial<RawOrderItem>): RawOrderItem => ({ id, orderId: id, shopId: 7, sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', status: 'TO_WITHDRAW', sellPrice: 100_000, date: at('2026-09-10'), ...p });
    fake.orders = [
      o(1, { amount: 2, sellerProfit: 150_000, dateIssued: at('2026-09-12') }),
      o(2, { amount: 1, amountReturns: 1, sellerProfit: 75_000, dateIssued: at('2026-09-12') }), // 2 tadan 1 tasi qaytgan
      o(3, { amount: 0, amountReturns: 1, status: 'CANCELED', dateIssued: at('2026-09-13') }), // olib, qaytargan
      o(4, { amount: 0, amountReturns: 5, status: 'CANCELED', dateIssued: null }), // olishdan oldin bekor qilgan
      o(5, { amount: 1, status: 'PROCESSING', sellerProfit: 70_000, dateIssued: null }), // yo'lda
    ];
    for (let i = 0; i < 2; i++) {
      await sync();
      const r = await inventory.salesReport([shop.id], monthPeriod('2026-09'));
      expect(r).toMatchObject({ units: 4, revenue: 400_000, payout: 295_000, pricedUnits: 4, issued: 5, returned: 2, missing: 0 });
      expect(r.skus.find((s) => s.code === 'HOODIE-QORA')).toMatchObject({ units: 4, returned: 2, name: 'Hoodie' });
    }
  });

  it("qoldiq yetmagani uchun kutayotgan sotuv ham sotuv tarixida va hisobotda bor — bir martadan", async () => {
    const { fake, inventory, shop, sync, uzum } = await setup();
    // Uzumda 0 ta ko'rinadi, lekin 2 ta sotilgan
    fake.orders = [{ id: 1, orderId: 1, shopId: 7, amount: 2, status: 'TO_WITHDRAW', sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', date: NOW.getTime() }];
    const sold = async () => {
      const v = (await inventory.listProducts(shop.id)).flatMap((p) => p.variants).find((x) => x.code === 'HOODIE-QORA')!;
      return [v.forecast.sold, (await inventory.salesReport([shop.id], monthPeriod('2026-10'))).units];
    };
    await sync();
    expect(await uzum.listEvents(shop, ['pending'])).toHaveLength(1);
    expect(await sold()).toEqual([2, 2]);
    // Tovar yetib borgach yoziladi — ikki marta sanalmaydi
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await sync();
    expect(await uzum.listEvents(shop, ['pending'])).toHaveLength(0);
    expect(await sold()).toEqual([2, 2]);
  });

  it("45 kundan eski sotuvlarga hisobot ma'lumoti bir marta to'ldiriladi, qoldiq o'zgarmaydi", async () => {
    const { fake, inventory, shop, sync, uzum, user, stock } = await setup();
    await uzum.setSyncFrom(user.id, '2026-06-01');
    const base = { kind: 'sold' as const, uzumShopId: 7, location: null, uzumSkuId: 11, skuTitle: 'HOODIE-QORA', sellerSkuCode: 'HOODIE-QORA', productTitle: 'Hoodie', label: 'Buyurtma', reason: null, variantId: null, movementId: null, sale: null };
    // 120 ta eski sotuv — 3 sahifa; hammasi ilgari yozilgan, hisobot ma'lumotisiz.
    fake.orders = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, orderId: i + 1, shopId: 7, sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', amount: 1, amountReturns: i === 0 ? 1 : 0, status: 'TO_WITHDRAW', sellPrice: 1000, sellerProfit: 800, date: new Date('2026-07-10T10:00:00').getTime(), dateIssued: 1 }));
    for (let i = 1; i <= 120; i++) await repo.saveUzumEvent({ ...base, externalRef: `order:${i}:HOODIE-QORA`, quantity: 1, date: '2026-07-10', status: 'applied' });
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-07')))).toMatchObject({ units: 120, pricedUnits: 0, missing: 120 });
    const before = await stock();
    await sync();
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-07')))).toMatchObject({ units: 120, revenue: 120_000, payout: 96_000, issued: 121, returned: 1, missing: 0 });
    expect(await stock()).toEqual(before);
    fake.orders = []; // to'ldirib bo'lingan — qayta so'ralmaydi
    await sync();
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-07'))).revenue).toBe(120_000);
  });

  describe("ulanishdan oldingi sotuvlar", () => {
    const at = (d: string) => new Date(`${d}T10:00:00`).getTime();
    const order = (id: number, date: string, p: Partial<RawOrderItem> = {}): RawOrderItem => ({ id, orderId: id, shopId: 7, sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', amount: 1, status: 'TO_WITHDRAW', sellPrice: 1000, commission: 150, logisticDeliveryFee: 50, sellerProfit: 800, date: at(date), dateIssued: at(date), ...p });
    /** Yangidan eskiga, Uzumdagidek. */
    const newest = (list: RawOrderItem[]) => [...list].sort((a, b) => Number(b.date) - Number(a.date) || b.orderId! - a.orderId!);

    it("yangi ulangan do'konda oldingi oy va yillar hisobotda chiqadi, qoldiq o'zgarmaydi", async () => {
      const { fake, inventory, shop, sync, uzum, user, stock } = await setup();
      fake.orders = newest([
        ...Array.from({ length: 230 }, (_, i) => order(i + 1, i % 2 ? '2026-07-10' : '2025-12-20')),
        order(500, '2026-09-20', { amount: 2 }),
        order(501, '2026-08-05', { amount: 0, amountReturns: 1 }),
        order(502, '2026-08-06', { skuTitle: "O'CHIRILGAN", sellerSkuCode: "O'CHIRILGAN", productTitle: 'Eski tovar' }),
      ]);
      const before = await stock();
      const moves = (await inventory.listMovements({})).length;
      // Hisobotlar sahifasi: birinchi chaqiruv oddiy yangilashni ham o'tkazadi, keyingilari bittadan sahifa.
      expect((await inventory.salesReport([shop.id], monthPeriod('2026-07')))).toMatchObject({ units: 0, collecting: 'sales' });
      let rounds = 0;
      const seen: number[] = [];
      for (let r = { done: false, percent: 0 }; !r.done && rounds < 40; rounds++) {
        r = await uzum.scanPast(user.id, { budgetMs: 0 });
        seen.push(r.percent);
      }
      expect(rounds).toBeLessThan(40);
      expect(seen).toEqual([...seen].sort((a, b) => a - b));
      const check = async () => {
        expect(await inventory.salesReport([shop.id], monthPeriod('2026-07'))).toMatchObject({ units: 115, revenue: 115_000, payout: 92_000, commission: 17_250, logistics: 5_750, collecting: null, firstDate: '2025-12-20' });
        expect((await inventory.salesReport([shop.id], monthPeriod('2025-12'))).units).toBe(115);
        expect(await inventory.salesReport([shop.id], monthPeriod('2026-08'))).toMatchObject({ units: 1, returned: 1 });
        const all = await inventory.salesReport([shop.id], { from: null, to: '2026-10-01' });
        expect(all).toMatchObject({ units: 233, from: '2025-12-20' });
        expect(all.skus.find((s) => s.units === 1)?.name).toBe('Eski tovar');
        expect(await stock()).toEqual(before);
        expect(await inventory.listMovements({})).toHaveLength(moves);
      };
      await check();
      await sync();
      await sync();
      await check();
      // Prognoz va komissiya ham shu sotuvlardan
      const v = (await inventory.listProducts(shop.id)).flatMap((p) => p.variants).find((x) => x.code === 'HOODIE-QORA')!;
      expect(v.forecast).toMatchObject({ sold: 2, days: 30 });
      expect(v.pricing).toMatchObject({ commission: 15, logistics: 50 });
    });

    it("qaytish sabablari: oldin sababsiz yig'ilgan sotuvlar bir marta qayta o'qiladi, son va qoldiq o'zgarmaydi", async () => {
      const { fake, inventory, shop, sync, stock } = await setup();
      const back = (id: number, date: string, returnCause?: string) => order(id, date, { amount: 0, amountReturns: 1, returnCause });
      fake.orders = newest([order(1, '2026-07-10'), back(2, '2026-07-10', 'Не подошёл размер'), back(3, '2026-07-11', 'Клиент не указал причину'), back(4, '2025-12-20', 'PHOTO_MISMATCH'), back(5, '2026-07-12')]);
      await sync();
      // Eski versiya yozgandek: sabablar yo'q, belgi versiyasiz
      for (const e of await repo.listUzumEvents({})) if (e.sale) await repo.saveUzumEvent({ ...e, sale: { ...e.sale, causes: null } });
      const mark = JSON.parse((await repo.getSetting('uzum.pastSales.7'))!);
      delete mark.v;
      await repo.setSetting('uzum.pastSales.7', JSON.stringify(mark));
      const july = () => inventory.salesReport([shop.id], monthPeriod('2026-07'));
      expect(await july()).toMatchObject({ returned: 3, causes: {}, collecting: null });
      const before = await stock();
      await sync();
      expect(await july()).toMatchObject({ units: 1, returned: 3, causes: { size: 1, none: 2 } });
      expect((await inventory.salesReport([shop.id], monthPeriod('2025-12'))).causes).toEqual({ photo: 1 });
      expect(await stock()).toEqual(before);
      expect(JSON.parse((await repo.getSetting('uzum.pastSales.7'))!).v).toBe(2);
    });

    it("sahifa chegarasida bo'lingan buyurtma to'liq sanaladi", async () => {
      const { fake, inventory, shop, sync } = await setup();
      fake.orders = newest(Array.from({ length: 150 }, (_, i) => order(i + 1, '2026-07-10')));
      // 100-qator va 101-qator — bitta buyurtma, bitta SKU
      fake.orders[99] = { ...fake.orders[99]!, orderId: 9999, amount: 2 };
      fake.orders[100] = { ...fake.orders[100]!, orderId: 9999, amount: 3 };
      await sync();
      expect((await inventory.salesReport([shop.id], monthPeriod('2026-07'))).units).toBe(153);
    });

    it("ulanishdan keyin qaytgan eski buyurtma yangilanadi; ulanishdan keyingi sotuv ikki marta sanalmaydi", async () => {
      const { fake, inventory, shop, sync, uzum, user, stock } = await setup();
      await inventory.recordMovement({ variantId: (await inventory.listProducts(shop.id))[0]!.variants[0]!.id, type: 'to_uzum', quantity: 20 });
      fake.cards[0]!.skuList![0]!.quantityActive = 19; // Uzumda ham shuncha
      fake.orders = [order(2, '2026-10-01'), order(1, '2026-09-28')];
      await sync();
      const units = async (m: string) => (await inventory.salesReport([shop.id], monthPeriod(m))).units;
      expect([await units('2026-09'), await units('2026-10')]).toEqual([1, 1]);
      const before = await stock();
      fake.orders[1] = order(1, '2026-09-28', { amount: 0, amountReturns: 1, returnCause: 'BAD_QUALITY' });
      await repo.setSetting('uzum.pastSales.7', JSON.stringify({ v: 2, until: '2026-10-01', at: '2026-09-29T00:00:00.000Z' })); // bir kundan ko'p o'tdi
      await sync();
      expect([await units('2026-09'), await units('2026-10')]).toEqual([0, 1]);
      expect((await inventory.salesReport([shop.id], monthPeriod('2026-09')))).toMatchObject({ returned: 1, causes: { quality: 1 } });
      expect(await stock()).toEqual(before);
      expect((await uzum.scanPast(user.id)).done).toBe(true);
    });

    it("oldin yozilgan sotuv va uning harakatiga tegmaydi", async () => {
      const { fake, inventory, shop, sync, uzum, user, stock } = await setup();
      await inventory.recordMovement({ variantId: (await inventory.listProducts(shop.id))[0]!.variants[0]!.id, type: 'to_uzum', quantity: 20 });
      fake.cards[0]!.skuList![0]!.quantityActive = 19;
      fake.orders = [order(1, '2026-10-01')];
      await sync();
      expect((await stock())['HOODIE-QORA']!.uzum).toBe(19);
      const before = await stock();
      const applied = await uzum.listEvents(shop, ['applied', 'ignored']);
      expect(applied).toMatchObject([{ status: 'applied' }]);
      // Boshlanish sanasi keyinga surilgan: oraliq shu sotuvni ham qamraydi
      const key = (await repo.getUzumKey(user.id))!;
      await repo.setSetting(`uzum.k.${key.id}.syncFrom`, '2026-10-02');
      await sync();
      expect(await stock()).toEqual(before);
      const after = await uzum.listEvents(shop, ['applied', 'ignored']);
      expect(after.map((e) => [e.externalRef, e.status, e.reason, e.movementId])).toEqual(applied.map((e) => [e.externalRef, e.status, e.reason, e.movementId]));
      expect((await inventory.salesReport([shop.id], monthPeriod('2026-10'))).units).toBe(1);
    });
  });

  it("haqiqiy foyda: komissiya va yetkazish sotuvdan, tarix oldin tugagan bo'lsa ham bir marta to'ldiriladi", async () => {
    const { fake, inventory, shop, sync, uzum, user } = await setup();
    await uzum.setSyncFrom(user.id, '2026-06-01');
    const key = (await repo.getUzumKey(user.id))!;
    await repo.setSetting(`uzum.k.${key.id}.salesHistory`, 'done'); // oldingi versiya belgisi
    const at = (d: string) => new Date(`${d}T10:00:00`).getTime();
    const o = (id: number, date: string, p: Partial<RawOrderItem>): RawOrderItem => ({ id, orderId: id, shopId: 7, sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', status: 'TO_WITHDRAW', sellPrice: 100_000, date: at(date), dateIssued: at(date), ...p });
    fake.orders = [
      o(1, '2026-09-20', { amount: 2, commission: 45_000, logisticDeliveryFee: 14_000, sellerProfit: 141_000 }),
      o(2, '2026-09-21', { amount: 1, commission: 22_500, logisticDeliveryFee: 8_500, sellerProfit: 69_000 }),
      o(3, '2026-07-10', { amount: 1, commission: 20_000, logisticDeliveryFee: 5_000, sellerProfit: 75_000 }),
      o(4, '2026-09-22', { amount: 1, commission: 22_500, logisticDeliveryFee: 9_000, sellerProfit: 60_000 }), // hisob chiqmaydi — bo'linmaydi
    ];
    await repo.saveUzumEvent({ externalRef: 'order:3:HOODIE-QORA', kind: 'sold', uzumShopId: 7, location: null, uzumSkuId: 11, skuTitle: 'HOODIE-QORA', sellerSkuCode: 'HOODIE-QORA', productTitle: 'Hoodie', quantity: 1, date: '2026-07-10', label: 'Buyurtma', status: 'applied', reason: null, variantId: null, movementId: null, sale: { net: 1, issued: 1, returned: 0, revenue: 100_000, payout: 75_000, commission: null, logistics: null } });
    await sync();
    const v = (await inventory.listProducts(shop.id)).flatMap((p) => p.variants).find((x) => x.code === 'HOODIE-QORA')!;
    // 3 dona: 67 500 / 300 000 = 22,5%; yetkazish 22 500 / 3
    expect(v.pricing).toMatchObject({ commission: 22.5, logistics: 7_500, logisticsFrom: 'recent', recent: { units: 4, revenue: 400_000, payout: 270_000, commission: 67_500, logistics: 22_500, unknown: 0 } });
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-07'))).skus.find((s) => s.units > 0)).toMatchObject({ commission: 20_000, logistics: 5_000, unsplit: 0 });
    expect(await inventory.salesReport([shop.id], monthPeriod('2026-09'))).toMatchObject({ revenue: 400_000, payout: 270_000, commission: 67_500, logistics: 22_500, unsplit: 1 });
  });

  it("Uzum xarajatlari: turi bo'yicha, yetkazish ikki marta sanalmaydi, qayta yangilash takrorlamaydi", async () => {
    const { fake, inventory, shop, sync, uzum, user } = await setup();
    const at = new Date('2026-09-15T10:00:00').getTime();
    const x = (id: number, p: Partial<RawExpense>): RawExpense => ({ id, sellerId: 1, shopId: 7, amount: 1, status: 'CONFIRMED', type: 'OUTCOME', source: 'Склад', code: 'С1', name: "Saqlash xizmatlari uchun to'lov", dateCreated: at, dateService: at, ...p });
    fake.noExpenseAccess = true;
    await sync();
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'))).expenses).toBeNull(); // yig'ilmagan — 0 emas
    fake.noExpenseAccess = false;
    await uzum.setSyncFrom(user.id, '2026-09-01');
    fake.expenses = [
      x(1, { paymentPrice: 1000, amount: 3 }),
      x(2, { paymentPrice: 500, type: 'INCOME' }),
      x(3, { source: 'Маркетинг', paymentPrice: 700 }),
      x(4, { source: 'Логистика', code: 'logistics-volume', paymentPrice: 9000 }),
      x(5, { source: 'Логистика', code: 'return-logistics-volume', type: 'INCOME', paymentPrice: 9000 }),
      x(10, { source: 'Логистика', code: 'logistics-medium-01', paymentPrice: 8000 }), // eski kod — o'sha yetkazish
      x(11, { source: 'Логистика', code: 'return-logistics-small-03', type: 'INCOME', paymentPrice: 6000 }),
      x(6, { source: 'Uzum Market', name: 'Har hafta yechib olish xizmati uchun to‘lov', shopId: 0, paymentPrice: 200 }),
      x(12, { source: 'Uzum Market', name: 'Shoshilinch yechib olish xizmati', paymentPrice: 30 }), // haftalik emas
      x(7, { paymentPrice: 400, status: 'CANCELED' }),
      x(8, { name: 'farqlar uchun jarima', paymentPrice: 50 }),
      x(9, { paymentPrice: 999, dateService: new Date('2026-08-30T10:00:00').getTime() }),
      // 5 sahifa — birinchi yig'ish ikki yangilashga bo'linadi
      ...Array.from({ length: 850 }, (_, i) => x(100 + i, { paymentPrice: 1 })),
    ];
    // Vaqt cheklangan: har chaqiruvda bitta sahifa, tugamaguncha "yig'ilmagan".
    await sync({ budgetMs: 0 });
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'))).expenses).toBeNull();
    for (let i = 0; i < 2; i++) {
      await sync();
      expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'))).expenses).toEqual({ storage: 3350, ads: 700, withdrawal: 0, other: 80, shared: 200 });
    }
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'), { wholeAccount: true })).expenses).toEqual({ storage: 3350, ads: 700, withdrawal: 200, other: 80, shared: 0 });
    // Ulanishdan oldingi oylar ham yig'iladi
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-08'))).expenses).toMatchObject({ storage: 999 });
    // Eski qoida bilan ("boshqa" deb) yozilganlar bir marta qayta o'qiladi, shu orada hisobot yo'qolmaydi
    await repo.saveUzumExpenses([{ id: 6, sellerId: 1, uzumShopId: null, date: '2026-09-15', kind: 'other', amount: 200 }]);
    await repo.setSetting('uzum.expenseNames.7', null);
    await sync({ budgetMs: 0 });
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'))).expenses).not.toBeNull();
    for (let i = 0; i < 3; i++) await sync();
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'), { wholeAccount: true })).expenses).toMatchObject({ withdrawal: 200, other: 80 });
    // Oldingi yangilanishgacha nomsiz yozilganlarning nomi ham bir marta qayta o'qib olinadi (belgi '1' edi)
    const names = async () => (await repo.listUzumExpenses({ uzumShopIds: [7], from: '2026-09-01', to: '2026-09-30' })).find((e) => e.id === 1)?.name;
    expect(await names()).toBe("Saqlash xizmatlari uchun to'lov");
    expect(await repo.getSetting('uzum.expenseNames.7')).toBe('2');
    fake.expenses[0] = x(1, { paymentPrice: 1000, amount: 3, name: 'Yangi nom' });
    await repo.setSetting('uzum.expenseNames.7', '1');
    for (let i = 0; i < 3; i++) await sync();
    expect(await names()).toBe('Yangi nom');
    // Keyinroq bekor qilingan xarajat tuzatiladi
    fake.expenses[2] = x(3, { source: 'Маркетинг', paymentPrice: 700, status: 'REFUNDED' });
    await sync();
    expect((await inventory.salesReport([shop.id], monthPeriod('2026-09'))).expenses!.ads).toBe(0);
  });

  it('qo\'lda bekor qilingan avtomatik yozuv qayta yozilmaydi', async () => {
    const { uzum, fake, stock, inventory, qora, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await sync();
    const [m] = await inventory.listMovements({ variantId: qora.id, types: ['to_uzum'] });
    await inventory.voidMovement(m!.id);
    await sync();
    expect((await stock())['HOODIE-QORA']!.own).toBe(100);
    expect(await uzum.listEvents(shop, ['ignored'])).toHaveLength(1);
  });

  it('boshlang\'ich sanadan oldingi hujjatlar hisobga olinmaydi', async () => {
    const { uzum, fake, stock, shop, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }], 'ACCEPTED', '2026-09-20T09:00:00')];
    await sync(); // birinchi ulanish — syncFrom = bugun
    expect((await uzum.status(user.id, shop)).syncFrom).toBe('2026-10-01');
    expect((await stock())['HOODIE-QORA']!.own).toBe(100);
  });

  it("Uzumdan import qilingan SKU: importgacha bo'lgan sotuv va nakladnoylar ikki marta hisoblanmaydi", async () => {
    // Haqiqiy holat: boshlang'ich sana orqaga surilgan, SKU esa bugun Uzumdagi son bilan import qilinadi.
    // Bu son importgacha bo'lgan hamma narsani o'z ichiga oladi — eski hujjatlar uni qayta kamaytirmasligi kerak.
    const { uzum, fake, inventory, shop, sync, user } = await setup();
    await uzum.setSyncFrom(user.id, '2026-09-01');
    fake.cards.push(card(700, 'Ilgak', [{ skuId: 31, code: 'ILGAK-100', qty: 27 }]));
    fake.invoices = [invoice(2, [{ skuId: 31, qty: 30 }], 'ACCEPTED', '2026-09-10T09:00:00')];
    fake.orders = ['2026-09-15', '2026-09-20', '2026-09-25'].map((d, i) => ({
      id: 950 + i, orderId: 80 + i, shopId: 7, amount: 1, status: 'TO_WITHDRAW', sellerSkuCode: 'ILGAK-100', skuTitle: 'ILGAK-100',
      date: new Date(`${d}T10:00:00`).getTime(),
    }));
    await sync();

    const ilgak = () => inventory.listProducts(shop.id).then((ps) => ps.find((p) => p.uzumProductId === 700)!.variants[0]!);
    expect((await ilgak()).stock).toMatchObject({ own: 0, uzum: 27 });
    const ignored = (await uzum.listEvents(shop, ['ignored'])).filter((e) => e.uzumSkuId === 31);
    expect(ignored).toHaveLength(4);
    expect(await uzum.listEvents(shop, ['pending'])).toHaveLength(0);

    // Keyin omborga yangi tovar keldi — eski (importgacha) nakladnoy undan ayirilmaydi.
    const v = await ilgak();
    await inventory.recordBatch({ type: 'received', items: [{ variantId: v.id, quantity: 40 }] });
    await sync();
    expect((await ilgak()).stock).toMatchObject({ own: 40, uzum: 27 });
    // Sotuvlar qoldiqqa ta'sir qilmadi, lekin sotuv tarixida (prognoz uchun) bor.
    expect((await ilgak()).forecast.sold).toBe(3);
  });

  it('Uzumdagi son bilan farq ikki yangilashda saqlansa — tenglashtiriladi (tarixda ko\'rinadi)', async () => {
    const { fake, inventory, qora, shop, sync, stock } = await setup();
    // 30 ta jo'natildi, lekin Uzum 26 tasini sotuvga chiqardi (masalan, 4 tasi brak).
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }], 'ACCEPTED')];
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 26 }, { skuId: 12, code: 'HOODIE-OQ' }])];
    const first = await sync();
    expect(first.reconciled).toBe(0); // bir marta ko'rilgan farq — kechikish bo'lishi mumkin
    expect((await stock())['HOODIE-QORA']).toMatchObject({ own: 70, uzum: 30 });

    const second = await sync();
    expect(second.reconciled).toBe(1);
    expect((await stock())['HOODIE-QORA']).toMatchObject({ own: 70, uzum: 26 });
    const [fix] = await inventory.listMovements({ variantId: qora.id, types: ['adjustment'] }).then((ms) => ms.filter((m) => m.location === 'uzum'));
    expect(fix).toMatchObject({ sourceLabel: 'Uzum bilan tenglashtirish', quantity: 4, direction: 'decrease', countedQuantity: 26 });

    const third = await sync();
    expect(third.reconciled).toBe(0);
    expect((await inventory.listProducts(shop.id))[0]!.variants.find((v) => v.id === qora.id)!.uzumReported).toBe(26);
  });

  it("bir martalik farq (sotuv Uzum hisobotiga kechikib tushgan) tenglashtirilmaydi", async () => {
    const { fake, sync, stock } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }], 'ACCEPTED')];
    // Uzumda 1 ta sotildi, lekin sotuv hali ro'yxatda yo'q
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 29 }, { skuId: 12, code: 'HOODIE-OQ' }])];
    expect((await sync()).reconciled).toBe(0);
    // Keyingi safar sotuv ham keldi — farq o'zi yo'qoldi
    fake.orders = [{ id: 901, orderId: 78, shopId: 7, amount: 1, status: 'TO_WITHDRAW', sellerSkuCode: 'HOODIE-QORA', skuTitle: 'HOODIE-QORA', date: NOW.getTime() }];
    expect((await sync()).reconciled).toBe(0);
    expect((await stock())['HOODIE-QORA']).toMatchObject({ own: 70, uzum: 29 });
  });

  it("nakladnoy yozilgan, lekin Uzumda hali sotuvga chiqmagan son — Yetkazishda", async () => {
    const { uzum, fake, inventory, shop, sync, user } = await setup();
    fake.cards.push(card(800, 'Parda', [{ skuId: 41, code: 'PARDA-1', qty: 2 }]));
    await sync(); // import: Uzumda 2 ta sotuvda
    const parda = () => inventory.listProducts(shop.id).then((ps) => ps.find((p) => p.uzumProductId === 800)!);
    await inventory.recordMovement({ variantId: (await parda()).variants[0]!.id, type: 'received', quantity: 10 });

    fake.invoices = [invoice(5, [{ skuId: 41, qty: 4 }])];
    await sync(); // nakladnoy: omborimdan 4 ta chiqdi, Uzum hali qabul qilmagan
    let v = (await parda()).variants[0]!;
    expect(v.stock).toEqual({ own: 6, uzum: 6, total: 12 });
    expect(v.transit).toBe(4);

    // Uzumdagi sotuvdagi son o'zgarmasa ham, hisob nakladnoy bo'yicha: hali qabul qilinmagan — Yetkazishda
    fake.cards[fake.cards.length - 1]!.skuList![0]!.quantityActive = 0;
    await sync();
    expect((await parda()).variants[0]!.transit).toBe(4);

    fake.invoices = [invoice(5, [{ skuId: 41, qty: 4 }], 'ACCEPTED')]; // Uzum qabul qildi — endi "Uzumda"
    await sync();
    v = (await parda()).variants[0]!;
    expect(v.transit).toBe(0);
    expect((await parda()).transit).toBe(0);
  });

  it("nakladnoy holati o'zgarsa — Telegram xabari uchun yoziladi: yangisi va o'zgarmagani yozilmaydi", async () => {
    const { fake, sync } = await setup();
    const news = async () => (await readInvoiceNews(repo, [7])).get(7)!.map(({ id, number, stage, text, units, accepted }) => [id, number, stage, text, units, accepted]);
    fake.invoices = [invoice(9, [{ skuId: 11, qty: 4 }]), invoice(8, [{ skuId: 12, qty: 3 }])];
    await sync();
    await sync();
    expect(await news()).toEqual([]);
    fake.invoices = [{ ...invoice(9, [{ skuId: 11, qty: 4 }], 'ACCEPTED'), totalAccepted: 3 }, invoice(8, [{ skuId: 12, qty: 3 }])];
    await sync();
    await sync();
    expect(await news()).toEqual([[9, '1009', 'accepted', null, 4, 3]]);
    // Bekor qilingani ro'yxatdan yo'qoladi: ikki marta topilmagach aytiladi
    fake.invoices = fake.invoices.slice(0, 1);
    await sync();
    expect(await news()).toHaveLength(1);
    await sync();
    await sync();
    expect((await news())[1]).toEqual([8, '1008', 'cancelled', null, 3, null]);
    expect(await news()).toHaveLength(2);
  });

  it("omborimda qoldiq yo'q, nakladnoy yaratilgan — to'liq son `incoming`da (reja uni qayta so'ramaydi)", async () => {
    const { fake, inventory, shop, sync } = await setup();
    fake.cards.push(card(810, 'Tokcha', [{ skuId: 45, code: 'TOKCHA-1', qty: 2 }]));
    await sync();
    fake.invoices = [invoice(6, [{ skuId: 45, qty: 30 }])];
    await sync();
    const v = () => inventory.listProducts(shop.id).then((ps) => ps.find((p) => p.uzumProductId === 810)!.variants[0]!);
    expect((await v()).stock.own).toBe(0);
    expect((await v()).incoming).toBe(30);
    expect((await v()).uzumReported).toBe(2);
  });

  it("bekor qilingan nakladnoy Uzum ro'yxatidan yo'qolsa — ikkinchi o'qishda yo'ldan chiqadi, tovar omborimga qaytadi", async () => {
    const { fake, inventory, shop, sync } = await setup();
    fake.cards.push(card(811, 'Lampa', [{ skuId: 46, code: 'LAMPA-1', qty: 2 }]));
    await sync();
    const v = () => inventory.listProducts(shop.id).then((ps) => ps.find((p) => p.uzumProductId === 811)!.variants[0]!);
    await inventory.recordMovement({ variantId: (await v()).id, type: 'received', quantity: 50, date: '2026-10-01' });
    const other = invoice(7, [{ skuId: 46, qty: 5 }]);
    fake.invoices = [invoice(8, [{ skuId: 46, qty: 30 }]), other];
    await sync();
    expect(await v()).toMatchObject({ incoming: 35, stock: { own: 15 } });

    fake.invoices = [other];
    await sync();
    expect((await v()).incoming).toBe(35); // hozircha shubha: hozirgina yaratilgan bo'lishi mumkin
    await sync();
    expect(await v()).toMatchObject({ incoming: 5, transit: 5, stock: { own: 45 } });
    await sync();
    expect(await v()).toMatchObject({ incoming: 5, stock: { own: 45, uzum: 7 } });

    // Bir marta topilmay, keyin yana chiqqani — yo'qolmaydi.
    fake.invoices = [];
    await sync();
    fake.invoices = [other];
    await sync();
    fake.invoices = [];
    await sync();
    expect((await v()).incoming).toBe(5);
  });

  it("hisob boshlanishidan oldin yaratilgan, hali qabul qilinmagan nakladnoy ham yo'lda; qabul qilingani — emas", async () => {
    const { fake, inventory, shop, sync } = await setup();
    fake.cards.push(card(812, 'Soat', [{ skuId: 47, code: 'SOAT-1', qty: 2 }]));
    fake.invoices = [invoice(4, [{ skuId: 47, qty: 9 }], 'CREATED', '2026-08-01T09:00:00'), invoice(3, [{ skuId: 47, qty: 6 }], 'ACCEPTED', '2026-08-01T09:00:00')];
    await sync();
    const v = () => inventory.listProducts(shop.id).then((ps) => ps.find((p) => p.uzumProductId === 812)!.variants[0]!);
    const own = (await v()).stock.own;
    expect((await v()).incoming).toBe(9);
    fake.invoices[0] = invoice(4, [{ skuId: 47, qty: 9 }], 'ACCEPTED', '2026-08-01T09:00:00');
    await sync();
    expect(await v()).toMatchObject({ incoming: 0, stock: { own } });
  });

  it("Uzumda arxivga olingan SKU va kartochka ro'yxatda ko'rinmaydi (bazadan o'chmaydi)", async () => {
    const { uzum, fake, inventory, shop, sync, user } = await setup();
    const c = card(900, 'Eski parda', [
      { skuId: 51, code: 'ESKI-1', chars: 'Qora', qty: 0 },
      { skuId: 52, code: 'ESKI-2', chars: 'Oq', qty: 1 },
    ]);
    fake.cards.push(c);
    await sync(); // ikkalasi ham import qilinadi
    c.skuList![0]!.archived = true; // keyin Uzumda biri arxivga olindi
    await sync();
    const listed = (await inventory.listProducts(shop.id)).find((p) => p.uzumProductId === 900)!;
    expect(listed.variants.map((v) => v.code)).toEqual(['ESKI-2']);

    c.skuList![1]!.archived = true;
    await sync();
    expect((await inventory.listProducts(shop.id)).find((p) => p.uzumProductId === 900)).toBeUndefined();
    const all = (await inventory.listProducts(shop.id, { includeArchived: true })).find((p) => p.uzumProductId === 900)!;
    expect(all.variants).toHaveLength(2);

    // Uzum kartochkaning o'zini "Arxiv" holatiga o'tkazsa (SKU'lar belgilanmagan bo'lsa ham) — ko'rinmaydi
    const tyul = card(901, 'Tyul', [{ skuId: 61, code: 'TYUL-1', qty: 3 }]);
    fake.cards.push(tyul);
    await sync();
    expect((await inventory.listProducts(shop.id)).some((p) => p.uzumProductId === 901)).toBe(true);
    tyul.status = { value: 'ARCHIVED' };
    await sync();
    expect((await inventory.listProducts(shop.id)).some((p) => p.uzumProductId === 901)).toBe(false);
  });

  it("do'kon ulanganda Uzum katalogi o'zi import qilinadi: kartochka, SKU'lar va Uzumdagi qoldiq", async () => {
    const { uzum, fake, inventory, shop, sync, user } = await setup();
    fake.cards.push(
      card(600, 'Erkaklar sport kostyumi', [
        { skuId: 21, code: 'DINAMUZ-JORDAN-БЕЖЕВ-L', chars: 'Цвет: Бежевый, Размер одежды: L', qty: 8 },
        { skuId: 22, code: 'DINAMUZ-JORDAN-БЕЖЕВ-M', chars: 'Цвет: Бежевый, Размер одежды: M', qty: 0 },
      ]),
    );
    const report = await sync();
    expect(report.imported).toBe(2);

    const imported = (await inventory.listProducts(shop.id)).find((p) => p.uzumProductId === 600)!;
    expect(imported.name).toBe('Erkaklar sport kostyumi');
    expect(imported.variants.map((v) => [v.code, v.attributes.map((a) => a.value).join('/'), v.stock.uzum, v.uzumSkuId])).toEqual([
      ['DINAMUZ-JORDAN-БЕЖЕВ-L', 'Бежевый/L', 8, 21],
      ['DINAMUZ-JORDAN-БЕЖЕВ-M', 'Бежевый/M', 0, 22],
    ]);

    // Uzumda shu kartochkaga yangi o'lcham qo'shildi — o'sha kartochkaga qo'shiladi, ikkinchi nusxa ochilmaydi
    fake.cards[1]!.skuList!.push({ skuId: 23, skuTitle: 'DINAMUZ-JORDAN-БЕЖЕВ-XL', sellerItemCode: 'DINAMUZ-JORDAN-БЕЖЕВ-XL', characteristics: 'Цвет: Бежевый, Размер одежды: XL', quantityActive: 4 });
    const again = await sync();
    expect(again.imported).toBe(1);
    const cards = (await inventory.listProducts(shop.id)).filter((p) => p.uzumProductId === 600);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.variants.map((v) => v.code)).toContain('DINAMUZ-JORDAN-БЕЖЕВ-XL');
  });

  it("FBS buyurtma omborimdan ayiriladi; bekor qilinsa qaytadi; sotuvlar ro'yxatida takrorlanmaydi", async () => {
    const { uzum, fake, stock, sync, user } = await setup();
    const item = { id: 1, orderId: 555, shopId: 7, amount: 2, status: 'PROCESSING', skuTitle: 'HOODIE-QORA', date: NOW.getTime() };
    fake.fbs = [{ id: 555, status: 'CREATED', scheme: 'FBS', shopId: 7, dateCreated: NOW.getTime(), orderItems: [item] }];
    fake.orders = [item]; // xuddi shu buyurtma sotuvlar ro'yxatida ham bor
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 98, uzum: 0, total: 98 });

    fake.fbs = [{ ...fake.fbs[0]!, status: 'CANCELED' }];
    fake.orders = [];
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 100, uzum: 0, total: 100 });
  });

  // Haqiqiy javobdagidek: FBS qatorida buyurtma raqami yo'q, `id` — sotuvlar ro'yxatidagi qatorniki.
  const fbsSale = (p: Partial<RawOrderItem> = {}): RawOrderItem => ({ id: 9001, orderId: 555, shopId: 7, amount: 3, status: 'TO_WITHDRAW', skuTitle: 'HOODIE-QORA', sellPrice: 100, sellerProfit: 240, commission: 60, logisticDeliveryFee: 0, date: NOW.getTime(), dateIssued: NOW.getTime(), ...p });
  const fbsOrder = (status: string, amount = 3): RawFbsOrder => ({ id: 555, status, scheme: 'FBS', shopId: 7, dateCreated: NOW.getTime(), orderItems: [{ id: 9001, skuId: 11, amount, skuTitle: 'HOODIE-QORA' }] });

  it("FBS qatorida buyurtma raqami bo'lmasa ham bir marta ayiriladi", async () => {
    const { fake, stock, sync } = await setup();
    fake.fbs = [fbsOrder('COMPLETED')];
    fake.orders = [fbsSale()];
    await sync();
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 97, uzum: 0, total: 97 });
    expect(await repo.getUzumEvent('order:555:HOODIE-QORA')).toMatchObject({ location: 'own', quantity: 3, sale: { net: 3 } });
  });

  it("oldin Uzum omboridan deb yozilgan FBS sotuv omborimga o'tadi va qaytib o'zgarmaydi", async () => {
    const { fake, stock, sync, inventory, qora } = await setup();
    await inventory.recordMovement({ variantId: qora.id, type: 'to_uzum', quantity: 20 });
    fake.cards[0]!.skuList![0]!.quantityActive = 20; // Uzumdagi haqiqiy son: FBS sotuv undan ayirilmagan
    fake.orders = [fbsSale()];
    await sync(); // FBS ro'yxati bo'sh keldi — Uzum omboridan deb yozildi
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 80, uzum: 17, total: 97 });
    fake.fbs = [fbsOrder('COMPLETED')];
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 77, uzum: 20, total: 97 });
    fake.fbs = [];
    await sync();
    expect((await stock())['HOODIE-QORA']).toEqual({ own: 77, uzum: 20, total: 97 });
  });

  it("FBS'dan bir qismi qaytsa, qolgani sotilgan bo'lib turadi", async () => {
    const { fake, stock, sync } = await setup();
    fake.fbs = [fbsOrder('RETURNED')];
    fake.orders = [fbsSale({ amount: 1, amountReturns: 2 })];
    await sync();
    expect((await stock())['HOODIE-QORA']!.own).toBe(99);
    await sync();
    expect((await stock())['HOODIE-QORA']!.own).toBe(99);
  });

  it("tannarx: sotuvchi kiritguncha Uzum hujjatlaridagi eng oxirgisi, keyin faqat sotuvchiniki", async () => {
    const { fake, uzum, user, shop, inventory, sync } = await setup();
    const day = 86_400_000;
    for (const s of fake.cards[0]!.skuList!) s.quantitySold = 0; // haqiqiy katalogda doim bor
    const inv = (id: number, date: string, prices: [number, number][]): RawInvoice => {
      const x = invoice(id, prices.map(([skuId]) => ({ skuId, qty: 1 })), 'ACCEPTED', date);
      prices.forEach(([, purchasePrice], i) => (x.productForInvoiceDto![0]!.skuForInvoiceDtoList![i]!.purchasePrice = purchasePrice));
      return x;
    };
    const sale = (id: number, ago: number, purchasePrice: number, skuTitle = 'HOODIE-QORA') =>
      fbsSale({ id, orderId: id, amount: 1, skuTitle, sellPrice: 1000, commission: 150, sellerProfit: 800, purchasePrice, date: NOW.getTime() - ago * day, dateIssued: NOW.getTime() - ago * day });
    // Yangidan eskiga: eng yangisida tannarx yozilmagan (0), undan oldingisi 300, eskisi 250.
    fake.orders = [sale(1, 1, 0), sale(2, 2, 300), sale(3, 9, 250), sale(4, 1, 999, 'NOMALUM')];
    // Eski nakladnoy yangi sotuvdagini almashtirmaydi; hech sotilmagan SKU'niki faqat nakladnoyda bor.
    fake.invoices = [inv(1, '2024-01-01T09:00:00', [[11, 100], [12, 70]])];
    const pricing = async () => Object.fromEntries((await inventory.listProducts(shop.id)).flatMap((p) => p.variants).map((v) => [v.code, { own: v.costPrice, ...v.pricing }]));
    for (let i = 0; i < 30 && !(await uzum.scanLost(user.id, { budgetMs: 0 })).done; i++);
    await sync();
    let p = await pricing();
    expect(p['HOODIE-QORA']).toMatchObject({ own: null, cost: 300, costSource: 'uzum' });
    expect(p['hoodie-oq']).toMatchObject({ own: null, cost: 70, costSource: 'uzum' });
    // Katalog har safar tannarxsiz keladi — topilgani yo'qolmaydi.
    fake.orders = [];
    await sync();
    p = await pricing();
    expect(p['HOODIE-QORA']!.cost).toBe(300);
    const report = async () => (await inventory.salesReport([shop.id], { from: '2026-09-01', to: '2026-10-01' })).skus.find((s) => s.code === 'HOODIE-QORA')!;
    expect(await report()).toMatchObject({ units: 3, costSum: 900, uzumCost: true });

    // Sotuvchi kiritdi: hamma sotuvga (oldingilariga ham) shu, Uzumniki aralashmaydi.
    const id = (await inventory.listProducts(shop.id)).flatMap((x) => x.variants).find((v) => v.code === 'HOODIE-QORA')!.id;
    await inventory.updatePrices([{ variantId: id, costPrice: 400 }]);
    fake.orders = [sale(9, 0, 555)];
    await sync();
    expect((await pricing())['HOODIE-QORA']).toMatchObject({ own: 400, cost: 400, costSource: 'own' });
    expect(await report()).toMatchObject({ units: 4, costSum: 1600, uzumCost: false });
    // O'chirsa — yana Uzumdagi oxirgisi.
    await inventory.updatePrices([{ variantId: id, costPrice: null }]);
    await sync();
    expect((await pricing())['HOODIE-QORA']).toMatchObject({ own: null, cost: 555, costSource: 'uzum' });
  });

  it("yo'qolgan tovarlar: butun tarixdan, bo'lib-bo'lib o'qilsa ham bir xil; belgilar saqlanadi, qoldiqqa tegmaydi", async () => {
    const { fake, uzum, user, shop, stock } = await setup();
    const day = 86_400_000;
    const before = await stock();
    fake.cards = [{
      productId: 500, title: 'Hoodie',
      skuList: [
        { skuId: 11, skuTitle: 'HOODIE-QORA', quantityActive: 10, quantitySold: 23, quantityDefected: 1, price: 200, commission: 20 },
        { skuId: 12, skuTitle: 'HOODIE-OQ', quantityActive: 5, quantitySold: 0, quantityDefected: 0, price: 200, commission: 20 },
      ],
    }];
    const inv = (id: number, sent: number, accepted: number, date: string): RawInvoice => {
      const base = invoice(id, [{ skuId: 11, qty: sent }], 'ACCEPTED', date);
      base.productForInvoiceDto![0]!.skuForInvoiceDtoList![0]!.quantityAccepted = accepted;
      return { ...base, totalAccepted: accepted, dateAccepted: date };
    };
    fake.invoices = [inv(1, 50, 48, '2026-08-01T09:00:00'), inv(2, 2, 2, '2024-01-01T09:00:00')];
    fake.returns = [{ id: 1, status: 'COMPLETED', type: 'RETURN', completedDate: '2026-08-05T09:00:00', returnItems: [{ id: 1, skuId: 11, amount: 9, packedAmount: 4 }] }, { id: 2, status: 'COMPLETED', type: 'FBS', returnItems: [{ id: 2, skuId: 11, amount: 1 }] }];
    // FBS: 4 dona qaytgan (bittasi yaqinda), 1 tasi sotuvchiga berilgan; topshirilmay bekor bo'lgani hisobga kirmaydi.
    const backOrder = (id: number, amount: number, daysAgo: number, handed = true) => ({
      ...fbsOrder('RETURNED'), id, orderItems: [{ id, skuId: 11, skuTitle: 'HOODIE-QORA', amount }],
      deliveringDate: handed ? 1 : null, returnDate: NOW.getTime() - daysAgo * day,
    });
    fake.fbs = [fbsOrder('COMPLETED'), backOrder(901, 3, 100), backOrder(902, 1, 3), backOrder(903, 5, 100, false)];
    fake.orders = [
      fbsSale(),
      fbsSale({ id: 1, orderId: 1, amount: 2, sellPrice: 200, commission: 80, date: NOW.getTime() - 5 * day, dateIssued: NOW.getTime() - 4 * day }),
      fbsSale({ id: 2, orderId: 2, amount: 1, status: 'PROCESSING', dateIssued: null }),
      fbsSale({ id: 3, orderId: 3, amount: 0, amountReturns: 1, status: 'CANCELED' }),
    ];
    const scan = async () => {
      for (let i = 0; i < 30; i++) if ((await uzum.scanLost(user.id, { budgetMs: 0 })).done) return i;
      throw new Error('tugamadi');
    };
    // Ulanishdan oldingi sotuv: turi (FBS yoki DBS) shu o'qishda ma'lum bo'ladi, boshqa hech narsasi o'zgarmaydi
    fake.fbs.push({ ...backOrder(904, 1, 100), scheme: 'DBS' });
    const [draft] = fbsOrderEvents(fake.fbs.at(-1)!);
    await repo.saveUzumEvent({ ...draft!, location: null, scheme: undefined, sale: null, uzumShopId: 7, status: 'ignored', reason: null, variantId: null, movementId: null });
    const old = (await repo.getUzumEvent(draft!.externalRef))!;
    expect(old.scheme).toBeUndefined();
    expect(await scan()).toBeGreaterThan(3);
    const stored = (await readLost(repo, 7))!;
    expect(await repo.getUzumEvent(draft!.externalRef)).toEqual({ ...old, scheme: 'DBS' });
    // 50 qabul − (23 − 3 FBS) sotilgan − 1 yaqinda qaytgan − 4 qaytgan − 1 brak − 10 sotuvda = 14 (yo'ldagi buyurtma "sotilgan"ning
    // ichida, ikki marta ayirilmaydi); ikkinchi SKU hech qabul qilinmagan
    const [fbo, fbs] = stored.skus;
    expect(fbo).toMatchObject({ skuId: 11, scheme: 'fbo', accepted: 50, sold: 20, way: 1, returned: 4, defected: 1, active: 10, mixed: 0, price: { from: '30' } });
    expect(fbo!.since.reduce((n, [, k]) => n + k, 0)).toBe(14);
    expect(fbo!.since.at(-1)![0]).toBe('2026-08-01');
    expect(fbs).toMatchObject({ skuId: 11, scheme: 'fbs', accepted: 4, sold: 0, way: 1, returned: 1 });
    expect(fbs!.since.reduce((n, [, k]) => n + k, 0)).toBe(2);
    expect(stored.skus.length).toBe(2);
    expect(stored.short).toEqual([{ id: 1, number: '1001', shop: 7, date: '2026-08-01', sent: 50, accepted: 48 }]);
    expect(await stock()).toEqual(before);

    await uzum.sync(user.id);
    const mine = [(await repo.getShop(shop.id))!];
    expect((await lostReport(repo, mine)).skus).toMatchObject([{ skuId: 11, lost: 14, productName: 'Hoodie', claim: { sent: 0, done: 0 } }, { scheme: 'fbs', lost: 2 }]);
    await setLostClaims(repo, mine, [{ skuId: 11, sent: 10, done: 1 }, { skuId: 11, scheme: 'fbs', sent: 0, done: 2 }]);
    await expectAppError(setLostClaims(repo, mine, [{ skuId: 99, sent: 1, done: 0 }]), 'SKU_NOT_FOUND');
    await expectAppError(setLostClaims(repo, mine, [{ skuId: 11, sent: -1, done: 0 }]), 'INVALID_CLAIMS');

    // Yuborilgan kun, yuklab olingan ariza va qo'lda yozilgan narx: bir-birini o'chirmaydi, xato qiymat o'tmaydi.
    const at = '2026-08-20T10:00:00.000Z';
    await setLostPrices(repo, mine, [{ skuId: 11, price: 5000 }]);
    await noteLostFile(repo, mine, [{ skuId: 11, units: 3 }], new Date(at));
    expect((await readClaims(repo, 7))[11]).toEqual({ sent: 10, done: 1, price: 5000, file: { at, units: 3 } });
    expect((await lostReport(repo, mine)).skus[0]).toMatchObject({ price: { from: '30' }, claim: { file: { at, units: 3 } } });
    await setLostClaims(repo, mine, [{ skuId: 11, sent: 10, done: 1, sentAt: '2026-08-21' }]);
    expect((await readClaims(repo, 7))[11]).toEqual({ sent: 10, done: 1, price: 5000, sentAt: '2026-08-21' });
    for (const bad of [{ sentAt: '2999-01-01' }, { sentAt: 'x' }, { file: { at: 'x', units: 1 } }]) await expectAppError(setLostClaims(repo, mine, [{ skuId: 11, sent: 1, done: 0, ...bad }]), 'INVALID_CLAIMS');
    await expectAppError(setLostPrices(repo, mine, [{ skuId: 11, price: 0 }]), 'INVALID_PRICE');
    await expectAppError(setLostPrices(repo, mine, [{ skuId: 99, price: 5 }]), 'SKU_NOT_FOUND');
    // Uzumda narxi yo'q bo'lsa — yozilgani ishlaydi; o'chirilsa yana noma'lum.
    const raw = JSON.parse((await repo.getSetting('uzum.lost.7'))!);
    await repo.setSetting('uzum.lost.7', JSON.stringify({ ...raw, skus: raw.skus.map((s: object) => ({ ...s, price: null })) }));
    expect((await lostReport(repo, mine)).skus.map((s) => s.price)).toEqual([{ unit: 5000, from: 'own' }, null]);
    await setLostPrices(repo, mine, [{ skuId: 11, price: null }]);
    expect((await lostReport(repo, mine)).skus[0]!.price).toBeNull();
    await setLostClaims(repo, mine, [{ skuId: 11, sent: 10, done: 1 }]);

    // Uzum SKU'ni qaytarmasa — belgi o'chmaydi; 8 tasini topsa — belgi ham kamayadi.
    const cards = fake.cards;
    fake.cards = [];
    await scan();
    expect(await readClaims(repo, 7)).toEqual({ 11: { sent: 10, done: 1 }, 'fbs:11': { sent: 0, done: 2 } });
    fake.cards = cards;
    fake.cards[0]!.skuList![0]!.quantityActive = 18;
    await scan();
    // 6 topilmagan + 1 yaqinda qaytgan: belgi vaqtincha yashiringan donani ham eslab qoladi
    expect(await readClaims(repo, 7)).toMatchObject({ 11: { sent: 6, done: 1 } });
    expect((await lostReport(repo, mine)).skus).toMatchObject([{ lost: 6, claim: { sent: 5, done: 1 } }, { scheme: 'fbs', claim: { done: 2 } }]);
  });

  it("boshqa do'kondagi bir xil artikul aralashmaydi", async () => {
    const { uzum, fake, stock, inventory, sync, user } = await setup();
    const other = await repo.createShop({ name: 'Boshqa', uzumShopId: 8 });
    const twin = await inventory.createProduct(other.id, { name: 'Hoodie', variants: [{ code: 'HOODIE-QORA', initialOwn: 50 }] });
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])]; // 7-do'kon nakladnoyi
    await sync();
    expect((await stock())['HOODIE-QORA']!.own).toBe(70);
    expect((await inventory.getProduct(twin.id)).stock.own).toBe(50);
  });

  it('vaqt cheklangan bo’lsa, yangilash bosqichma-bosqich davom etadi va natija bir xil', async () => {
    const { uzum, fake, stock, sync, user } = await setup();
    fake.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    // Juda kichik vaqt: har chaqiruvda faqat bitta bosqich
    let calls = 0;
    let report = await sync({ budgetMs: 0 });
    calls++;
    while (!report.done && calls < 100) {
      report = await sync({ budgetMs: 0 });
      calls++;
    }
    expect(report.done).toBe(true);
    expect(calls).toBeGreaterThan(1);
    expect((await stock())['HOODIE-QORA']!.own).toBe(70);
    // Keyingi to'liq aylana hech narsani takrorlamaydi
    const again = await sync();
    expect(again.done).toBe(true);
    expect((await stock())['HOODIE-QORA']!.own).toBe(70);
  });

  it("bitta buyurtma ikki sahifaga bo'linsa ham soni to'liq hisoblanadi, uzilib davom etganda ham", async () => {
    const { fake, stock, inventory, qora, sync } = await setup();
    await inventory.recordMovement({ variantId: qora.id, type: 'to_uzum', quantity: 90 });
    fake.cards[0]!.skuList![0]!.quantityActive = 0;
    // 98 ta begona buyurtma, keyin 1 buyurtmada shu SKU 5 qatorda: 100 talik sahifa chegarasi aynan o'rtasiga tushadi.
    const line = (id: number, orderId: number, title: string): RawOrderItem => ({ id, orderId, shopId: 7, skuTitle: title, amount: 1, amountReturns: 0, status: 'TO_WITHDRAW', date: NOW.getTime() - 1000 }) as RawOrderItem;
    fake.orders = [...Array.from({ length: 98 }, (_, i) => line(i + 1, i + 1, 'BEGONA')), ...Array.from({ length: 5 }, (_, i) => line(200 + i, 999, 'HOODIE-QORA')), line(300, 1000, 'HOODIE-QORA')];
    const before = (await stock())['HOODIE-QORA']!.uzum;
    let report = await sync({ budgetMs: 0 });
    for (let i = 0; i < 400 && !report.done; i++) report = await sync({ budgetMs: 0 });
    expect(report.done).toBe(true);
    const sold = (await repo.listUzumEvents({})).filter((e) => e.kind === 'sold' && e.skuTitle === 'HOODIE-QORA').map((e) => e.quantity).sort();
    expect(sold).toEqual([1, 5]);
    expect((await repo.listUzumEvents({})).filter((e) => e.kind === 'sold')).toHaveLength(100);
    const total = (await inventory.listMovements({ variantId: qora.id, types: ['sold'] })).reduce((n, m) => n + (m.voidedAt ? 0 : m.quantity), 0);
    expect(total).toBe(6);
    expect(before).toBe(90);
  });

  it("o'zgarmagan buyurtmalar uchun baza qayta yozilmaydi, o'zgargani yoziladi", async () => {
    const { fake, inventory, qora, sync } = await setup();
    await inventory.recordMovement({ variantId: qora.id, type: 'to_uzum', quantity: 50 });
    const order = (id: number, amount: number): RawOrderItem => ({ id, orderId: id, shopId: 7, skuTitle: 'HOODIE-QORA', amount, amountReturns: 0, status: 'TO_WITHDRAW', date: NOW.getTime() - 1000 }) as RawOrderItem;
    fake.orders = Array.from({ length: 12 }, (_, i) => order(i + 1, 1));
    await sync();
    const stamps = async () => new Map((await repo.listUzumEvents({})).map((e) => [e.externalRef, `${e.quantity}|${e.status}|${e.updatedAt}`]));
    const first = await stamps();
    await new Promise((r) => setTimeout(r, 5));
    fake.orders[3] = order(4, 3);
    const again = await sync();
    expect(again.changes.applied).toBe(1);
    const second = await stamps();
    expect([...second].filter(([ref, v]) => first.get(ref) !== v).length).toBe(1);
  });

  it("Uzum katalogni chala bersa, qolgan SKU'lar o'chmaydi", async () => {
    const { fake, sync } = await setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 1 }]), card(501, 'Kepka', [{ skuId: 21, code: 'K-1', qty: 2 }])];
    await sync();
    const full = fake.cards;
    const ids = async () => (await repo.listUzumSkus({ uzumShopIds: [7] })).map((s) => s.skuId).sort();
    expect(await ids()).toEqual([11, 21]);
    const page = fake.productsPage.bind(fake);
    fake.productsPage = async () => ({ productList: [full[0]!], totalProductsAmount: 2 });
    await sync();
    expect(await ids()).toEqual([11, 21]);
    fake.productsPage = page;
    // To'liq javobda yo'q — rostdan o'chirilgan.
    fake.cards = [full[0]!];
    await sync();
    expect(await ids()).toEqual([11]);
    warn.mockRestore();
  });

  it("muddati o'tib boshqa yangilash olgan qulf bo'shatilmaydi", async () => {
    const { fake, sync, user } = await setup();
    const key = (await repo.getUzumKey(user.id))!;
    const lock = `uzum.k.${key.id}.lockUntil`;
    const theirs = String(NOW.getTime() * 2);
    fake.returnsPage = async () => {
      expect(await repo.getSetting(lock)).not.toBeNull();
      await repo.setSetting(lock, theirs);
      return [];
    };
    await sync();
    expect(await repo.getSetting(lock)).toBe(theirs);
  });

  it("qaytarishlar: har safar boshidan varaqlanmaydi, lekin yangi va kech yakunlanganlar yo'qolmaydi", async () => {
    const { uzum, fake, stock, inventory, qora, sync, user } = await setup();
    await inventory.recordMovement({ variantId: qora.id, type: 'to_uzum', quantity: 50 });
    // 120 ta eski (yakunlangan, boshlang'ich sanadan oldin) qaytarish — eskidan yangiga
    const old = Array.from({ length: 120 }, (_, i) => ({
      id: i + 1,
      status: 'COMPLETED',
      type: 'RETURN',
      dateCreated: '2025-01-01T10:00:00',
      completedDate: '2025-01-02T10:00:00',
      returnItems: [{ id: 1, skuId: 11, amount: 1 }],
    }));
    // 30-qaytarish hali yakunlanmagan (1-sahifada)
    old[29] = { ...old[29]!, status: 'CREATED', completedDate: undefined as unknown as string };
    fake.returns = old;
    // Uzumning o'z soni hujjatlarga mos (aks holda tenglashtirish uni o'zgartiradi)
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 50 }, { skuId: 12, code: 'HOODIE-OQ' }])];
    await sync();
    // Ikkinchi marta — yo'qolgan tovarlar hisobi (butun tarix, kuniga bir marta).
    expect(fake.returnsPageCalls).toEqual([0, 1, 2, 0, 1, 2]);

    // Ikkinchi safar: yakunlanmagan qaytarish bor sahifadan (0) boshlanadi; keyin u yakunlanadi
    fake.returnsPageCalls = [];
    fake.returns[29] = { ...fake.returns[29]!, status: 'COMPLETED', completedDate: '2026-10-01T11:00:00' };
    fake.returns.push({ id: 500, status: 'COMPLETED', type: 'RETURN', dateCreated: '2026-10-01T09:00:00', completedDate: '2026-10-01T10:00:00', returnItems: [{ id: 1, skuId: 11, amount: 2 }] });
    fake.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 47 }, { skuId: 12, code: 'HOODIE-OQ' }])];
    await sync();
    expect(fake.returnsPageCalls[0]).toBe(0);
    expect((await stock())['HOODIE-QORA']).toMatchObject({ own: 53, uzum: 47 }); // 1 (kech yakunlangan) + 2 (yangi)

    // Uchinchi safar: ochiq qaytarish qolmadi — oxirgi sahifadan boshlanadi
    fake.returnsPageCalls = [];
    await sync();
    expect(fake.returnsPageCalls[0]).toBe(2);
    expect((await stock())['HOODIE-QORA']).toMatchObject({ own: 53, uzum: 47 });
  });
});

describe.each(adapters)("Uzum: har kimning o'z kaliti (%s)", (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  /** Ikki sotuvchi, har biri o'z soxta Uzum hisobi bilan (kalit bo'yicha tanlanadi). */
  async function setup() {
    repo = await makeRepo();
    const inventory = new InventoryService(repo, () => NOW);
    const fakes: Record<string, FakeUzum> = { 'key-a': new FakeUzum(), 'key-b': new FakeUzum() };
    const box = testBox();
    const uzum = new UzumSyncService(repo, inventory, { apiFor: (k) => fakes[k] ?? new FakeUzum(), box, now: () => NOW });
    const a = await makeUser(repo, 2001, 'Ali');
    const b = await makeUser(repo, 2002, 'Bek');
    const shopsOf = async (userId: string) => (await repo.listShops({ userId })).map((s) => s.uzumShopId);
    return { inventory, uzum, fakes, box, a, b, shopsOf };
  }

  it("kalit tekshiriladi, shifrlab saqlanadi va foydalanuvchi o'sha Uzum do'konlariga a'zo bo'ladi", async () => {
    const { uzum, fakes, box, a, b, shopsOf } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'Ali do\'koni' }, { id: 8, name: 'Ali 2' }];
    const { shops } = await uzum.connect(a.id, '  key-a  ');
    expect(shops.map((s) => s.uzumShopId).sort()).toEqual([7, 8]);
    expect((await shopsOf(a.id)).sort()).toEqual([7, 8]);
    expect(await shopsOf(b.id)).toEqual([]);

    const stored = (await repo.getUzumKey(a.id))!;
    expect(stored.secret).not.toContain('key-a');
    expect(box.open(stored.secret, a.id)).toBe('key-a');
    const status = await uzum.status(a.id, null);
    expect(status).toMatchObject({ available: true, configured: true, invalid: false });
    expect(JSON.stringify(status)).not.toContain('key-a');
    expect((await uzum.status(b.id, null)).configured).toBe(false);
  });

  it('noto\'g\'ri kalit saqlanmaydi', async () => {
    const { uzum, fakes, a } = await setup();
    fakes['key-a']!.rejectKey = true;
    await expectAppError(uzum.connect(a.id, 'key-a'), 'KEY_REJECTED');
    await expectAppError(uzum.connect(a.id, '   '), 'KEY_REQUIRED');
    fakes['key-a']!.rejectKey = false;
    fakes['key-a']!.shopList = [];
    await expectAppError(uzum.connect(a.id, 'key-a'), 'NO_SHOPS');
    expect(await repo.getUzumKey(a.id)).toBeNull();
  });

  it("ikki kishining kaliti bir do'konni ochsa — ikkalasi a'zo, hujjat bir marta yoziladi", async () => {
    const { uzum, fakes, inventory, a, b, shopsOf } = await setup();
    for (const f of Object.values(fakes)) {
      f.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'HOODIE-QORA', qty: 0 }])];
    }
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');
    expect(await shopsOf(a.id)).toEqual([7]);
    expect(await shopsOf(b.id)).toEqual([7]);
    expect(await repo.listShops()).toHaveLength(1);

    await uzum.sync(a.id); // import
    const shop = (await repo.findShopByUzumId(7))!;
    const variant = (await inventory.listProducts(shop.id))[0]!.variants[0]!;
    await inventory.recordMovement({ variantId: variant.id, type: 'received', quantity: 50 });

    for (const f of Object.values(fakes)) f.invoices = [invoice(1, [{ skuId: 11, qty: 30 }])];
    await uzum.sync(a.id);
    await uzum.sync(b.id);
    expect((await inventory.getProduct(variant.productId)).stock).toEqual({ own: 20, uzum: 30, total: 50 });
    expect(await inventory.listMovements({ variantId: variant.id, types: ['to_uzum'] })).toHaveLength(1);
  });

  it("bir kishining katalogi boshqasinikini o'chirmaydi", async () => {
    const { uzum, fakes, a, b } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }];
    fakes['key-a']!.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'H-1', qty: 3 }])];
    fakes['key-b']!.shopList = [{ id: 9, name: 'B' }];
    fakes['key-b']!.cards = [card(900, 'Kepka', [{ skuId: 91, code: 'K-1', qty: 4 }])];
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');
    await uzum.sync(a.id);
    await uzum.sync(b.id);
    await uzum.sync(a.id);
    expect((await repo.listUzumSkus()).map((s) => [s.shopId, s.skuId]).sort()).toEqual([
      [7, 11],
      [9, 91],
    ]);
    // Har kim faqat o'z do'konini ko'radi.
    expect((await repo.listShops({ userId: a.id })).map((s) => s.uzumShopId)).toEqual([7]);
    expect((await repo.listShops({ userId: b.id })).map((s) => s.uzumShopId)).toEqual([9]);
  });

  it("Uzum kalitni rad etsa — kalit to'xtatiladi va Uzum orqali olingan a'zolik olib tashlanadi", async () => {
    const { uzum, fakes, a, b, shopsOf } = await setup();
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');
    // A — bu do'konning egasi (masalan, ko'p foydalanuvchiga o'tishdan oldingi ma'lumotlar)
    await repo.addShopMember({ shopId: (await repo.findShopByUzumId(7))!.id, userId: a.id, source: 'owner' });

    fakes['key-b']!.rejectKey = true;
    await expectAppError(uzum.sync(b.id), 'UZUM_KEY_INVALID');
    expect(await shopsOf(b.id)).toEqual([]);
    expect((await uzum.status(b.id, null)).invalid).toBe(true);
    await expectAppError(uzum.sync(b.id), 'UZUM_KEY_INVALID');

    fakes['key-a']!.rejectKey = true;
    await expectAppError(uzum.sync(a.id), 'UZUM_KEY_INVALID');
    expect(await shopsOf(a.id)).toEqual([7]); // egasi sifatida a'zoligi qoladi

    // Rejali yangilash rad etilgan kalitlarni o'tkazib yuboradi; yangi kalit kiritilsa — qayta ishlaydi.
    expect((await uzum.syncAll()).keys).toBe(0);
    fakes['key-b']!.rejectKey = false;
    await uzum.connect(b.id, 'key-b');
    expect(await shopsOf(b.id)).toEqual([7]);
    expect((await uzum.sync(b.id)).done).toBe(true);
  });

  it("Uzum do'konni kalitdan olib tashlasa — a'zolik ham o'chadi", async () => {
    const { uzum, fakes, a, shopsOf } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }, { id: 8, name: 'A2' }];
    await uzum.connect(a.id, 'key-a');
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }];
    await uzum.sync(a.id);
    expect(await shopsOf(a.id)).toEqual([7]);
  });

  it("Uzum uzilsa — do'konlar ro'yxatdan yo'qoladi, ma'lumot o'chmaydi; qayta ulansa qaytadi", async () => {
    const { uzum, inventory, a, shopsOf } = await setup();
    await uzum.connect(a.id, 'key-a');
    const shop = (await repo.findShopByUzumId(7))!;
    const p = await inventory.createProduct(shop.id, { name: 'Futbolka', variants: [{ code: 'F-1', initialOwn: 5 }] });
    await uzum.disconnect(a.id);
    expect(await repo.getUzumKey(a.id)).toBeNull();
    expect(await shopsOf(a.id)).toEqual([]);
    expect((await inventory.getProduct(p.id)).stock.own).toBe(5);
    await expectAppError(uzum.sync(a.id), 'UZUM_NOT_CONNECTED');
    await uzum.connect(a.id, 'key-a');
    expect(await shopsOf(a.id)).toEqual([7]);
  });

  it("kalit almashtirilsa, hisob boshlangan sana saqlanadi", async () => {
    const { uzum, a } = await setup();
    await uzum.connect(a.id, 'key-a');
    await uzum.setSyncFrom(a.id, '2026-09-01');
    await uzum.connect(a.id, 'key-a');
    expect((await uzum.status(a.id, null)).syncFrom).toBe('2026-09-01');
  });

  it("rejali yangilash barcha kalitlarni navbatma-navbat yangilaydi; vaqt tugasa keyingi safar davom etadi", async () => {
    const { uzum, fakes, a, b } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }];
    fakes['key-b']!.shopList = [{ id: 9, name: 'B' }];
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');

    const all = await uzum.syncAll();
    expect(all).toMatchObject({ keys: 2, synced: 2, errors: 0, done: true });
    expect((await uzum.status(a.id, null)).lastSyncAt).not.toBeNull();
    expect((await uzum.status(b.id, null)).lastSyncAt).not.toBeNull();

    // Juda kam vaqt: har chaqiruvda bitta bosqich. Hamma kalitlar baribir oxiriga yetadi.
    let calls = 0;
    let synced = 0;
    while (synced < 2 && calls < 200) {
      synced += (await uzum.syncAll({ budgetMs: 0 })).synced;
      calls++;
    }
    expect(synced).toBe(2);
    expect(calls).toBeGreaterThan(2);
  });

  it('bir nechta kalit birga yangilanadi: natija navbatdagidek, hech kim boshqasini kutmaydi', async () => {
    const { uzum, fakes, a, b } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }];
    fakes['key-a']!.cards = [card(500, 'Hoodie', [{ skuId: 11, code: 'H-1', qty: 3 }])];
    fakes['key-b']!.shopList = [{ id: 9, name: 'B' }];
    fakes['key-b']!.cards = [card(900, 'Kepka', [{ skuId: 91, code: 'K-1', qty: 4 }])];
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');
    let live = 0;
    let most = 0;
    for (const f of [fakes['key-a']!, fakes['key-b']!]) {
      f.returnsPage = async () => {
        most = Math.max(most, ++live);
        await new Promise((r) => setTimeout(r, 60));
        live -= 1;
        return [];
      };
    }
    expect(await uzum.syncAll({ concurrency: 4, budgetMs: 60_000, keyBudgetMs: 20_000 })).toMatchObject({ keys: 2, synced: 2, errors: 0, done: true });
    if (_name !== 'postgres') expect(most).toBe(2);
    expect((await repo.listUzumSkus()).map((s) => s.skuId).sort()).toEqual([11, 91]);
  });

  it("bir kalitdagi xato boshqalarini to'xtatmaydi", async () => {
    const { uzum, fakes, a, b } = await setup();
    fakes['key-a']!.shopList = [{ id: 7, name: 'A' }];
    fakes['key-b']!.shopList = [{ id: 9, name: 'B' }];
    await uzum.connect(a.id, 'key-a');
    await uzum.connect(b.id, 'key-b');
    fakes['key-a']!.invoicesPage = async () => {
      throw new UzumApiError(500, 'Uzum ishlamayapti');
    };
    const r = await uzum.syncAll();
    expect(r).toMatchObject({ keys: 2, synced: 1, errors: 1 });
    expect((await uzum.status(a.id, null)).lastError).toContain('Uzum ishlamayapti');
    expect((await uzum.status(b.id, null)).lastError).toBeNull();
  });
});
