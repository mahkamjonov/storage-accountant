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
