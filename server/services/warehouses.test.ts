// Bir nechta ombor, ko'chirish va tannarx — har bir saqlash adapterida.
import { afterEach, describe, expect, it } from 'vitest';
import { adapters, expectAppError, makeUser } from '../testing.ts';
import type { Repository } from '../storage/repository.ts';
import { InventoryService, pickWarehouse } from './inventory.ts';
import { UserInventory } from './userInventory.ts';

describe.each(adapters)('Omborlar (%s)', (_name, makeRepo) => {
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
    const p = await inv.createProduct(shop, { name: 'Parda', variants: [{ code: 'P-1' }] });
    return { service, inv, shop, variantId: p.variants[0]!.id };
  }

  it("asosiy ombor doim bor; yangi ombor ochiladi, nomi takrorlanmaydi", async () => {
    const { inv } = await setup();
    expect((await inv.listWarehouses()).map((w) => w.id)).toEqual(['main']);
    const w = await inv.createWarehouse({ name: 'Chilonzor' });
    expect((await inv.listWarehouses()).map((x) => x.name)).toEqual(['Asosiy ombor', 'Chilonzor']);
    await expectAppError(inv.createWarehouse({ name: 'chilonzor' }), 'DUPLICATE_WAREHOUSE');
    await inv.updateWarehouse('main', { name: 'Uy' });
    expect((await inv.listWarehouses())[0]!.name).toBe('Uy');
    await expectAppError(inv.updateWarehouse('main', { archived: true }), 'MAIN_WAREHOUSE');
    expect(w.archived).toBe(false);
  });

  it("omborga qo'shish, ko'chirish va sanash — tanlangan ombor bo'yicha; jami o'zgarmaydi", async () => {
    const { inv, shop, variantId } = await setup();
    const w = await inv.createWarehouse({ name: 'Chilonzor' });
    await inv.recordBatch({ type: 'received', items: [{ variantId, quantity: 10 }] });
    await inv.recordBatch({ type: 'received', warehouseId: w.id, items: [{ variantId, quantity: 4, cost: 25000 }] });
    let v = (await inv.listProducts(shop))[0]!.variants[0]!;
    expect(v.stock.own).toBe(14);
    expect(v.warehouses).toEqual({ main: 10, [w.id]: 4 });
    expect(v.costPrice).toBe(25000);
    expect(v.pricing.cost).toBe(25000);

    await inv.recordBatch({ type: 'transfer', warehouseId: 'main', toWarehouseId: w.id, items: [{ variantId, quantity: 6 }] });
    v = (await inv.listProducts(shop))[0]!.variants[0]!;
    expect(v.stock.own).toBe(14);
    expect(v.warehouses).toEqual({ main: 4, [w.id]: 10 });

    const err = await expectAppError(
      inv.recordBatch({ type: 'transfer', warehouseId: 'main', toWarehouseId: w.id, items: [{ variantId, quantity: 5 }] }),
      'WAREHOUSE_SHORT',
    );
    expect(err.message).toContain('«Asosiy ombor» omborida faqat 4 ta bor');
    await expectAppError(inv.recordBatch({ type: 'transfer', warehouseId: w.id, toWarehouseId: w.id, items: [{ variantId, quantity: 1 }] }), 'SAME_WAREHOUSE');

    // Sanash: Chilonzorda haqiqatda 7 ta — faqat shu ombor tuzatiladi.
    await inv.recordBatch({ type: 'adjustment', location: 'own', warehouseId: w.id, items: [{ variantId, counted: 7 }] });
    v = (await inv.listProducts(shop))[0]!.variants[0]!;
    expect(v.warehouses).toEqual({ main: 4, [w.id]: 7 });

    // Bo'sh bo'lmagan omborni arxivlab bo'lmaydi.
    await expectAppError(inv.updateWarehouse(w.id, { archived: true }), 'WAREHOUSE_NOT_EMPTY');
    await inv.recordBatch({ type: 'transfer', warehouseId: w.id, toWarehouseId: 'main', items: [{ variantId, quantity: 7 }] });
    expect((await inv.updateWarehouse(w.id, { archived: true })).archived).toBe(true);
    await expectAppError(inv.recordBatch({ type: 'received', warehouseId: w.id, items: [{ variantId, quantity: 1 }] }), 'WAREHOUSE_NOT_FOUND');
  });

  it("ko'chirishni bekor qilish omborni manfiy qilsa — ruxsat yo'q", async () => {
    const { inv, variantId } = await setup();
    const w = await inv.createWarehouse({ name: 'B' });
    await inv.recordBatch({ type: 'received', items: [{ variantId, quantity: 5 }] });
    const t = await inv.recordBatch({ type: 'transfer', warehouseId: 'main', toWarehouseId: w.id, items: [{ variantId, quantity: 5 }] });
    await inv.recordBatch({ type: 'written_off', location: 'own', warehouseId: w.id, items: [{ variantId, quantity: 5 }] });
    await expectAppError(inv.voidBatch(t.movements.map((m) => m.id)), 'WAREHOUSE_SHORT');
  });

  it('tannarx va sotuv narxi: foyda hisoblanadi, tozalash mumkin', async () => {
    const { inv, variantId } = await setup();
    let p = await inv.updateVariant(variantId, { costPrice: 40000, salePrice: '99 000' });
    expect(p.variants[0]!.pricing).toMatchObject({ cost: 40000, price: 99000, priceSource: 'manual', unitProfit: 59000 });
    p = await inv.updateVariant(variantId, { salePrice: null });
    expect(p.variants[0]!.pricing).toMatchObject({ price: null, unitProfit: null });
    await expectAppError(inv.updateVariant(variantId, { costPrice: -5 }), 'INVALID_PRICE');
  });

});

describe('pickWarehouse', () => {
  it("Uzumga jo'natish: asosiy omborda yetmasa — yetarli bo'lgan ombordan", () => {
    expect(pickWarehouse({ main: 10, b: 3 }, 5)).toBeNull();
    expect(pickWarehouse({ main: 2, b: 3, c: 8 }, 5)).toBe('c');
    expect(pickWarehouse({ main: 2, b: 3 }, 5)).toBeNull();
    expect(pickWarehouse({ main: 0 }, -3)).toBeNull();
  });
});
