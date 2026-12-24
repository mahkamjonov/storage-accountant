// Tannarx, sotuv narxi va Excel'dan narxlarni birdan yangilash — har bir saqlash adapterida.
import { afterEach, describe, expect, it } from 'vitest';
import { adapters, expectAppError, makeUser } from '../testing.ts';
import type { Repository } from '../storage/repository.ts';
import { unitMoney } from '../../domain/index.ts';
import { InventoryService } from './inventory.ts';
import { UserInventory } from './userInventory.ts';

describe.each(adapters)('Narx va tannarx (%s)', (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  async function setup() {
    repo = await makeRepo();
    const service = new InventoryService(repo);
    const user = await makeUser(repo, 501);
    const inv = new UserInventory(repo, service, user.id);
    const shop = (await inv.listShops())[0]!.id;
    const p = await inv.createProduct(shop, { name: 'Parda', variants: [
      { attributes: [{ name: 'Rang', value: 'Qora' }], code: 'P-1' },
      { attributes: [{ name: 'Rang', value: 'Oq' }], code: 'P-2' },
    ] });
    return { service, inv, repo, shop, ids: p.variants.map((v) => v.id) };
  }

  it('tannarx va sotuv narxi: foyda hisoblanadi, tozalash mumkin', async () => {
    const { inv, ids } = await setup();
    let p = await inv.updateVariant(ids[0]!, { costPrice: 40000, salePrice: '99 000' });
    expect(p.variants[0]!.pricing).toMatchObject({ cost: 40000, price: 99000, priceSource: 'manual', logistics: 0, recent: null });
    expect(unitMoney(p.variants[0]!.pricing, null)!.profit).toBe(59000);
    p = await inv.updateVariant(ids[0]!, { salePrice: null });
    expect(p.variants[0]!.pricing).toMatchObject({ price: null });
    expect(unitMoney(p.variants[0]!.pricing, 4)).toBeNull();
    await expectAppError(inv.updateVariant(ids[0]!, { costPrice: -5 }), 'INVALID_PRICE');
  });

  it("omborga qo'shishda tannarx yozilsa — SKU tannarxi yangilanadi", async () => {
    const { inv, ids, shop } = await setup();
    await inv.recordBatch({ type: 'received', items: [{ variantId: ids[0], quantity: 4, cost: 25000 }] });
    const [p] = await inv.listProducts(shop);
    expect(p!.variants[0]).toMatchObject({ costPrice: 25000, stock: { own: 4 } });
  });

  it('narxlarni birdan yangilash: hammasi yoki hech biri; boshqa odamning SKU\'si — topilmadi', async () => {
    const { inv, ids, service, repo, shop } = await setup();
    expect(await inv.updatePrices([{ variantId: ids[0], costPrice: 1000 }, { variantId: ids[1], salePrice: 5000 }])).toEqual({ updated: 2 });
    let [p] = await inv.listProducts(shop);
    expect(p!.variants.map((v) => [v.costPrice, v.salePrice])).toEqual([[1000, null], [null, 5000]]);
    await expectAppError(inv.updatePrices([{ variantId: ids[0], costPrice: 2000 }, { variantId: ids[1], salePrice: -1 }]), 'INVALID_PRICE');
    [p] = await inv.listProducts(shop);
    expect(p!.variants[0]!.costPrice).toBe(1000);
    const other = new UserInventory(repo, service, (await makeUser(repo, 502)).id);
    await expectAppError(other.updatePrices([{ variantId: ids[0], costPrice: 1 }]), 'VARIANT_NOT_FOUND');
  });

  it("tannarx o'zgarsa, oldingi sotuvlar foydasi o'zgarmaydi; xohlasa hammasiga; qaytarish tarixni tiklaydi", async () => {
    repo = await makeRepo();
    let now = new Date(2026, 5, 1, 12);
    const service = new InventoryService(repo, () => now);
    const user = await makeUser(repo, 501);
    const inv = new UserInventory(repo, service, user.id);
    const shop = (await inv.listShops())[0]!.id;
    await repo.updateShop(shop, { uzumShopId: 7 });
    const id = (await inv.createProduct(shop, { name: 'Parda', variants: [{ attributes: [], code: 'P-1' }] })).variants[0]!.id;
    const event = (ref: string, date: string) => repo.saveUzumEvent({ externalRef: ref, kind: 'sold', uzumShopId: 7, location: null, uzumSkuId: 1, skuTitle: 'P-1', sellerSkuCode: 'P-1', productTitle: 'Parda', quantity: 2, date, label: 'x', status: 'applied', reason: null, variantId: id, movementId: null, sale: { net: 2, issued: 2, returned: 0, revenue: 2000, payout: 1500, commission: 400, logistics: 100 } } as never);
    await event('order:1:P-1', '2026-05-02');
    await event('order:2:P-1', '2026-06-10');
    const costs = async () => {
      const r = await inv.salesReport(shop, { from: '2026-05-01', to: '2026-05-31' });
      const q = await inv.salesReport(shop, { from: '2026-06-01', to: '2026-06-30' });
      return [r.costSum, q.costSum, q.previous?.costed.costSum];
    };
    await inv.updatePrices([{ variantId: id, costPrice: 100 }]);
    now = new Date(2026, 5, 20, 12);
    expect(await costs()).toEqual([200, 200, 200]);
    // Tarix hali bo'sh: "hammasiga" va uni qaytarish ham izsiz ishlaydi
    const first = await inv.updatePrices([{ variantId: id, costPrice: 120, costForAll: true }]);
    expect(await costs()).toEqual([240, 240, 240]);
    await inv.updatePrices([{ variantId: id, costPrice: 100, costHistory: first.costHistory![id] }]);
    expect(await costs()).toEqual([200, 200, 200]);
    now = new Date(2026, 5, 5, 12);
    await inv.updateVariant(id, { costPrice: 150 });
    now = new Date(2026, 5, 20, 12);
    expect(await costs()).toEqual([200, 300, 200]);
    const r = await inv.updatePrices([{ variantId: id, costPrice: 170, costForAll: true }]);
    expect(await costs()).toEqual([340, 340, 340]);
    await inv.updatePrices([{ variantId: id, costPrice: 150, costHistory: r.costHistory![id] }]);
    expect(await costs()).toEqual([200, 300, 200]);
    await inv.recordBatch({ type: 'received', items: [{ variantId: id, quantity: 1, cost: 500 }] });
    expect(await costs()).toEqual([200, 300, 200]);
    await expectAppError(inv.updatePrices([{ variantId: id, costPrice: 1, costHistory: [['x', 1]] }]), 'INVALID_PRICE');
    // Yozilayotganda o'zi saqlanadi: chala son ("18") oldingi sotuvlarga tushmaydi, qaytarilsa — iz qolmaydi
    now = new Date(2026, 6, 1, 12);
    for (const cost of [18, 180]) await inv.updatePrices([{ variantId: id, costPrice: cost, costFrom: 500 }]);
    expect(await costs()).toEqual([200, 300, 200]);
    await inv.updatePrices([{ variantId: id, costPrice: 500, costFrom: 500 }]);
    now = new Date(2026, 6, 9, 12);
    expect(await costs()).toEqual([200, 300, 200]);
    // Birinchi marta yozilganda ham: oxirgi son hamma sotuvga tegishli
    const other = (await inv.createProduct(shop, { name: 'Gilam', variants: [{ attributes: [], code: 'G-1' }] })).variants[0]!.id;
    await repo.saveUzumEvent({ externalRef: 'order:3:G-1', kind: 'sold', uzumShopId: 7, location: null, uzumSkuId: 2, skuTitle: 'G-1', sellerSkuCode: 'G-1', productTitle: 'Gilam', quantity: 1, date: '2026-05-02', label: 'x', status: 'applied', reason: null, variantId: other, movementId: null, sale: { net: 1, issued: 1, returned: 0, revenue: 1000, payout: 800, commission: 150, logistics: 50 } } as never);
    for (const cost of [4, 45, 450]) await inv.updatePrices([{ variantId: other, costPrice: cost, costFrom: null }]);
    expect((await costs())[0]).toBe(650);
  });

  it("soliq foizi har bir foydalanuvchida alohida; noto'g'risi saqlanmaydi", async () => {
    const { inv, service, repo } = await setup();
    const other = new UserInventory(repo, service, (await makeUser(repo, 502)).id);
    expect(await inv.getTaxRate()).toBeNull();
    await inv.setTaxRate(1.5);
    expect([await inv.getTaxRate(), await other.getTaxRate()]).toEqual([1.5, null]);
    await inv.setTaxRate(0);
    expect(await inv.getTaxRate()).toBe(0);
    for (const bad of [-1, 51, '4', NaN]) await expectAppError(inv.setTaxRate(bad), 'INVALID_TAX');
    expect(await inv.getTaxRate()).toBe(0);
  });

  it("omborlar orasida ko'chirish endi yozilmaydi", async () => {
    const { inv, ids } = await setup();
    await expectAppError(inv.recordBatch({ type: 'transfer', items: [{ variantId: ids[0], quantity: 1 }] }), 'INVALID_TYPE');
  });
});
