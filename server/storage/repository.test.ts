// Ko'p foydalanuvchi uchun saqlash qatlami: bir xil testlar har bir adapterda (xotira, SQLite, Postgres).
import { afterEach, describe, expect, it } from 'vitest';
import type { UzumSku } from '../../domain/index.ts';
import { adapters, makeUser } from '../testing.ts';
import type { Repository } from './repository.ts';

function sku(skuId: number, shopId: number, title = `SKU-${skuId}`): UzumSku {
  return {
    skuId,
    shopId,
    productId: skuId * 10,
    productTitle: title,
    skuTitle: title,
    article: null,
    sellerSkuCode: null,
    barcode: null,
    characteristics: null,
    image: null,
    quantityActive: 1,
    price: null,
    purchasePrice: null,
    commission: null,
    archived: false,
    updatedAt: '2026-10-01T00:00:00.000Z',
  };
}

describe.each(adapters)("Saqlash: foydalanuvchilar va a'zolik (%s)", (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  it('foydalanuvchi Telegram ID bo\'yicha bitta: qayta kirsa — ismi va tili yangilanadi', async () => {
    repo = await makeRepo();
    const first = await makeUser(repo, 8_000_000_001, 'Ali');
    const again = await repo.saveTelegramUser({ telegramId: 8_000_000_001, firstName: 'Alisher', lastName: 'K', username: 'ali', language: 'ru' });
    expect(again.id).toBe(first.id);
    expect(again).toMatchObject({ telegramId: 8_000_000_001, firstName: 'Alisher', lastName: 'K', username: 'ali', language: 'ru' });
    expect(await repo.getUser(first.id)).toMatchObject({ firstName: 'Alisher' });
    expect(await repo.findUserByTelegramId(1)).toBeNull();
  });

  it("do'konlar a'zolik bo'yicha; 'owner' a'zolik 'uzum'ga tushmaydi", async () => {
    repo = await makeRepo();
    const a = await makeUser(repo, 1);
    const b = await makeUser(repo, 2);
    const s1 = await repo.createShop({ name: 'Bir' });
    const s2 = await repo.createShop({ name: 'Ikki', uzumShopId: 7 });
    await repo.addShopMember({ shopId: s1.id, userId: a.id, source: 'owner' });
    await repo.addShopMember({ shopId: s2.id, userId: a.id, source: 'uzum' });
    await repo.addShopMember({ shopId: s2.id, userId: b.id, source: 'uzum' });
    await repo.addShopMember({ shopId: s1.id, userId: a.id, source: 'uzum' }); // o'zgarmaydi

    expect((await repo.listShops({ userId: a.id })).map((s) => s.name)).toEqual(['Bir', 'Ikki']);
    expect((await repo.listShops({ userId: b.id })).map((s) => s.name)).toEqual(['Ikki']);
    expect(await repo.listShops({ userId: 'yoq' })).toEqual([]);
    expect(await repo.listShops()).toHaveLength(2);
    const sources = Object.fromEntries((await repo.listMemberships(a.id)).map((m) => [m.shopId, m.source]));
    expect(sources).toEqual({ [s1.id]: 'owner', [s2.id]: 'uzum' });

    await repo.addShopMember({ shopId: s2.id, userId: a.id, source: 'owner' }); // ko'tariladi
    expect((await repo.listMemberships(a.id)).find((m) => m.shopId === s2.id)!.source).toBe('owner');

    expect((await repo.listShopMembers(s2.id)).map((m) => m.userId).sort()).toEqual([a.id, b.id].sort());
    const s3 = await repo.createShop({ name: 'Uch' });
    expect(await repo.listShopMembers(s3.id)).toEqual([]);

    await repo.removeShopMember(s2.id, b.id);
    expect(await repo.listShops({ userId: b.id })).toEqual([]);
  });

  it("yozuvlarning do'koni aniqlanadi (kartochka, variant, harakat)", async () => {
    repo = await makeRepo();
    const s1 = await repo.createShop({ name: 'Bir' });
    const s2 = await repo.createShop({ name: 'Ikki' });
    const p1 = await repo.createProduct({ shopId: s1.id, name: 'A', lowStockThreshold: 1 });
    const p2 = await repo.createProduct({ shopId: s2.id, name: 'B', lowStockThreshold: 1 });
    const v1 = await repo.createVariant({ productId: p1.id, code: 'A-1', attributes: [] });
    const v2 = await repo.createVariant({ productId: p2.id, code: 'B-1', attributes: [] });
    const m2 = await repo.insertMovement({
      variantId: v2.id,
      type: 'received',
      quantity: 1,
      location: null,
      direction: null,
      countedQuantity: null,
      note: null,
      date: '2026-10-01',
    });
    expect(Object.fromEntries(await repo.shopIdsOf('product', [p1.id, p2.id, 'yoq']))).toEqual({ [p1.id]: s1.id, [p2.id]: s2.id });
    expect(Object.fromEntries(await repo.shopIdsOf('variant', [v1.id, v2.id]))).toEqual({ [v1.id]: s1.id, [v2.id]: s2.id });
    expect(Object.fromEntries(await repo.shopIdsOf('movement', [m2.id, 'yoq']))).toEqual({ [m2.id]: s2.id });
    expect((await repo.shopIdsOf('variant', [])).size).toBe(0);
  });

  it("kirish so'rovi faqat bir marta tasdiqlanadi va o'chiriladi", async () => {
    repo = await makeRepo();
    const u = await makeUser(repo, 5);
    await repo.createLoginRequest({ code: 'c'.repeat(32), pollHash: 'h1', expiresAt: '2026-10-01T10:05:00.000Z', createdAt: '2026-10-01T10:00:00.000Z' });
    await repo.createLoginRequest({ code: 'd'.repeat(32), pollHash: 'h2', expiresAt: '2026-10-01T09:00:00.000Z', createdAt: '2026-10-01T08:55:00.000Z' });
    expect(await repo.findLoginRequestByPoll('h1')).toMatchObject({ code: 'c'.repeat(32), userId: null, confirmedAt: null });
    expect(await repo.confirmLoginRequest('c'.repeat(32), u.id, '2026-10-01T10:01:00.000Z')).toBe(true);
    expect(await repo.confirmLoginRequest('c'.repeat(32), u.id, '2026-10-01T10:02:00.000Z')).toBe(false);
    expect(await repo.confirmLoginRequest('yoq', u.id, '2026-10-01T10:02:00.000Z')).toBe(false);
    expect(await repo.getLoginRequest('c'.repeat(32))).toMatchObject({ userId: u.id, confirmedAt: '2026-10-01T10:01:00.000Z' });

    await repo.deleteLoginRequestsExpiredBefore('2026-10-01T10:00:00.000Z');
    expect(await repo.getLoginRequest('d'.repeat(32))).toBeNull();
    expect(await repo.getLoginRequest('c'.repeat(32))).not.toBeNull();
    await repo.deleteLoginRequest('c'.repeat(32));
    expect(await repo.findLoginRequestByPoll('h1')).toBeNull();
  });

  it('Uzum kaliti: har kimda bitta, almashtirilsa yangi id bilan', async () => {
    repo = await makeRepo();
    const a = await makeUser(repo, 1);
    const b = await makeUser(repo, 2);
    const k1 = await repo.saveUzumKey(a.id, 'shifr-1');
    const k2 = await repo.saveUzumKey(a.id, 'shifr-2');
    await repo.saveUzumKey(b.id, 'shifr-b');
    expect(k2.id).not.toBe(k1.id);
    expect((await repo.getUzumKey(a.id))!.secret).toBe('shifr-2');
    expect((await repo.listUzumKeys()).map((k) => k.secret).sort()).toEqual(['shifr-2', 'shifr-b']);

    await repo.setUzumKeyInvalid(k2.id, '2026-10-01T00:00:00.000Z');
    expect((await repo.getUzumKey(a.id))!.invalidAt).toBe('2026-10-01T00:00:00.000Z');
    await repo.deleteUzumKey(a.id);
    expect(await repo.getUzumKey(a.id)).toBeNull();
    expect(await repo.getUzumKey(b.id)).not.toBeNull();
  });

  it("Uzum katalogi faqat berilgan do'konlar bo'yicha almashtiriladi", async () => {
    repo = await makeRepo();
    await repo.replaceUzumSkus([7], [sku(1, 7), sku(2, 7)]);
    await repo.replaceUzumSkus([9], [sku(3, 9)]);
    await repo.replaceUzumSkus([7], [sku(2, 7, 'Yangi')]);
    expect((await repo.listUzumSkus()).map((s) => s.skuId).sort()).toEqual([2, 3]);
    expect((await repo.listUzumSkus({ uzumShopIds: [7] })).map((s) => s.productTitle)).toEqual(['Yangi']);
    expect(await repo.listUzumSkus({ uzumShopIds: [] })).toEqual([]);
  });

  it("Uzum hodisalari do'konlar bo'yicha (do'koni noma'lumlari alohida)", async () => {
    repo = await makeRepo();
    const base = {
      kind: 'sold' as const,
      location: null,
      uzumSkuId: null,
      skuTitle: null,
      sellerSkuCode: null,
      productTitle: null,
      quantity: 1,
      date: '2026-10-01',
      label: 'Buyurtma',
      status: 'unmatched' as const,
      reason: null,
      variantId: null,
      movementId: null,
      sale: null,
    };
    await repo.saveUzumEvent({ ...base, externalRef: 'a', uzumShopId: 7 });
    await repo.saveUzumEvent({ ...base, externalRef: 'b', uzumShopId: 9 });
    await repo.saveUzumEvent({ ...base, externalRef: 'c', uzumShopId: null });
    const refs = async (f: Parameters<Repository['listUzumEvents']>[0]) => (await repo.listUzumEvents(f)).map((e) => e.externalRef).sort();
    expect(await refs({ uzumShopIds: [7] })).toEqual(['a']);
    expect(await refs({ uzumShopIds: [7], withoutShop: true })).toEqual(['a', 'c']);
    expect(await refs({ uzumShopIds: [] })).toEqual([]);
    expect(await refs({})).toEqual(['a', 'b', 'c']);
    // Hisobot ma'lumoti saqlanadi, yangilanadi va berilmaganda null bo'lib qoladi
    const sale = { net: 2, issued: 3, returned: 1, revenue: 12_000_000_000, payout: null, commission: 2_700_000_000, logistics: null, causes: { 'Не подошёл размер': 1 } };
    await repo.saveUzumEvent({ ...base, externalRef: 'a', uzumShopId: 7, sale });
    expect((await repo.getUzumEvent('a'))!.sale).toEqual(sale);
    expect((await repo.getUzumEvent('b'))!.sale).toBeNull();
  });

  it("To'lovlar kalendari: xaridor olgan kun bo'yicha yig'iladi, olinmagani alohida", async () => {
    repo = await makeRepo();
    const add = (externalRef: string, uzumShopId: number, date: string, sale: { net: number; issued: number; payout: number; issuedOn?: string }) =>
      repo.saveUzumEvent({
        externalRef, uzumShopId, date, kind: 'sold', location: null, uzumSkuId: null, skuTitle: null, sellerSkuCode: null, productTitle: null, quantity: 1, label: 'Buyurtma', status: 'unmatched', reason: null, variantId: null, movementId: null,
        sale: { returned: 0, revenue: 1, commission: null, logistics: null, causes: null, ...sale },
      });
    await add('a', 7, '2026-12-01', { net: 1, issued: 1, payout: 100, issuedOn: '2026-12-05' });
    await add('b', 8, '2026-12-02', { net: 2, issued: 2, payout: 50, issuedOn: '2026-12-05' });
    await add('c', 7, '2026-12-03', { net: 1, issued: 0, payout: 30 });
    await add('eskisi', 7, '2026-10-20', { net: 1, issued: 1, payout: 9 });
    await add('qaytgan', 7, '2026-12-03', { net: 0, issued: 1, payout: 0, issuedOn: '2026-12-04' });
    await add('begona', 9, '2026-12-03', { net: 1, issued: 1, payout: 1, issuedOn: '2026-12-05' });
    expect((await repo.getUzumEvent('a'))!.sale!.issuedOn).toBe('2026-12-05');
    const days = async (ids: number[], recent = '2026-11-15') => (await repo.payoutDays(ids, '2026-09-01', recent)).sort((x, y) => x.sum - y.sum);
    const waiting = { taken: false, day: null, sum: 30, units: 1 };
    expect(await days([7, 8])).toEqual([waiting, { taken: true, day: '2026-12-05', sum: 150, units: 3 }]);
    expect(await days([7], '2026-10-01')).toEqual([{ taken: true, day: null, sum: 9, units: 1 }, waiting, { taken: true, day: '2026-12-05', sum: 100, units: 1 }]);
    expect(await days([])).toEqual([]);
  });

  it("Uzum xarajatlari: qayta yozilganda takrorlanmaydi, umumiy xarajat faqat o'sha sotuvchida ko'rinadi", async () => {
    repo = await makeRepo();
    const e = (id: number, uzumShopId: number | null, amount: number, sellerId = 1, date = '2026-11-10') => ({ id, sellerId, uzumShopId, date, kind: 'storage' as const, amount });
    await repo.saveUzumExpenses([e(1, 7, 100), e(2, 8, 200), e(3, null, 50), e(4, null, 70, 2), e(5, 9, 5, 2), e(6, 7, 1, 1, '2026-12-01')]);
    await repo.saveUzumExpenses([e(1, 7, 100), e(2, 8, -30)]);
    await repo.saveUzumExpenses([]);
    const list = async (uzumShopIds: number[]) => (await repo.listUzumExpenses({ uzumShopIds, from: '2026-11-01', to: '2026-11-31' })).map((x) => [x.id, x.amount]);
    expect(await list([7])).toEqual([[1, 100], [3, 50]]);
    expect(await list([7, 8])).toEqual([[1, 100], [2, -30], [3, 50]]);
    expect(await list([9])).toEqual([[4, 70], [5, 5]]);
    expect(await list([])).toEqual([]);
  });

  it("Uzum xarajatining nomi saqlanadi va nomsiz yozuv uni o'chirmaydi", async () => {
    repo = await makeRepo();
    const e = { id: 1, sellerId: 1, uzumShopId: 7, date: '2026-11-10', kind: 'storage' as const, amount: 100 };
    const read = async () => (await repo.listUzumExpenses({ uzumShopIds: [7], from: '2026-11-01', to: '2026-11-30' }))[0];
    await repo.saveUzumExpenses([e]);
    expect(await read()).toEqual(e);
    await repo.saveUzumExpenses([{ ...e, name: 'Qaytarishni saqlash' }]);
    await repo.saveUzumExpenses([{ ...e, amount: 90 }]);
    expect(await read()).toEqual({ ...e, amount: 90, name: 'Qaytarishni saqlash' });
  });

  it("Mablag'lar: buyurtmalar turi va holati, xaridor olganlari, yil savdosi", async () => {
    repo = await makeRepo();
    const add = (externalRef: string, date: string, sale: { net: number; issued: number; returned?: number; payout?: number | null; issuedOn?: string } | null, p: { uzumShopId?: number; location?: 'own'; scheme?: 'FBS' | 'DBS'; quantity?: number } = {}) =>
      repo.saveUzumEvent({
        externalRef, uzumShopId: 7, date, kind: 'sold', location: null, uzumSkuId: null, skuTitle: null, sellerSkuCode: null, productTitle: `T ${externalRef}`, quantity: 1, label: 'Buyurtma', status: 'unmatched', reason: null, variantId: null, movementId: null,
        sale: sale && { returned: 0, revenue: 100 * sale.net, payout: 70, commission: null, logistics: null, causes: null, ...sale },
        ...p,
      });
    const day = '2026-12-05';
    // Bitta buyurtmada ikki SKU, biri olingan, biri yo'lda: bitta "sotib olindi"
    await add('order:1:a', '2026-12-01', { net: 1, issued: 1, issuedOn: day });
    await add('order:1:b', '2026-12-01', { net: 1, issued: 0 });
    await add('order:2:a', '2026-12-02', { net: 1, issued: 0 });
    await add('order:3:a', '2026-12-02', { net: 0, issued: 0, payout: 0 }, { quantity: 0 });
    await add('order:4:a', '2026-12-31', { net: 0, issued: 1, returned: 1, payout: 0, issuedOn: day });
    await add('order:5:a', '2026-12-03', null);
    await add('order:6:a', '2026-12-03', { net: 2, issued: 2, issuedOn: '2026-12-09' }, { location: 'own' });
    await add('order:7:a', '2026-12-03', { net: 1, issued: 0 }, { location: 'own', scheme: 'DBS' });
    await add('order:8:a', '2026-12-03', { net: 1, issued: 1, issuedOn: day }, { uzumShopId: 8 });
    await add('order:9:a', '2026-11-30', { net: 1, issued: 1, issuedOn: day });
    const orders = async (ids = [7]) => (await repo.countOrders(ids, '2026-12-01', '2026-12-31')).map((o) => `${o.uzumShopId} ${o.place} ${o.state} ${o.count}`).sort();
    const first = ['7 DBS way 1', '7 FBO bought 1', '7 FBO cancelled 1', '7 FBO returned 1', '7 FBO unknown 1', '7 FBO way 1', '7 FBS bought 1'];
    expect(await orders()).toEqual(first);
    expect(await orders([7, 8])).toEqual([...first, '8 FBO bought 1']);
    expect(await orders([])).toEqual([]);

    // Belgi faqat yo'g'iga yoziladi, qolgan hech narsa o'zgarmaydi; keyingi belgisiz yozuv uni o'chirmaydi
    const before = await repo.getUzumEvent('order:2:a');
    await repo.markSaleSchemes([{ externalRef: 'order:2:a', scheme: 'DBS' }, { externalRef: 'order:7:a', scheme: 'FBS' }, { externalRef: 'yoq', scheme: 'FBS' }]);
    await repo.markSaleSchemes([]);
    expect(await repo.getUzumEvent('order:2:a')).toEqual({ ...before!, scheme: 'DBS' });
    expect((await repo.getUzumEvent('order:7:a'))!.scheme).toBe('DBS');
    expect('scheme' in (await repo.getUzumEvent('order:1:a'))!).toBe(false);

    const taken = await repo.listTaken([7], '2026-12-01', '2026-12-31', 2);
    expect(taken).toEqual([
      { uzumShopId: 7, date: '2026-12-09', title: 'T order:6:a', units: 2, amount: 70 },
      { uzumShopId: 7, date: day, title: 'T order:9:a', units: 1, amount: 70 },
    ]);
    expect(await repo.listTaken([], '2026-12-01', '2026-12-31', 2)).toEqual([]);
    expect(await repo.revenueSince([7], '2026-12-01')).toBe(600);
    expect(await repo.revenueSince([], '2026-12-01')).toBe(0);
  });
});
