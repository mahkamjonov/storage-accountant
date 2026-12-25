// Bazada hisoblanadigan yig'indilar domendagi formulalar bilan bir xil bo'lishi shart: bir xil testlar har bir adapterda.
import { afterEach, describe, expect, it } from 'vitest';
import { computeStockByVariant, INCLUDED_IN_COUNT_REASON, isIncludedInCount, MOVEMENT_TYPES, type SaleStats } from '../../domain/index.ts';
import { adapters } from '../testing.ts';
import { lockOf, type Repository, type UzumEventInput } from './repository.ts';

/** Takrorlanadigan tasodifiy sonlar. */
function random(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s % n;
  };
}

const sale = (over: Partial<SaleStats> = {}): SaleStats => ({ net: 1, issued: 1, returned: 0, revenue: 100, payout: 80, commission: 15, logistics: 5, causes: null, ...over });

describe.each(adapters)('Bazadagi yig\'indilar (%s)', (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  async function setup() {
    repo = await makeRepo();
    const shop = await repo.createShop({ name: 'A', uzumShopId: 7 });
    const product = await repo.createProduct({ shopId: shop.id, name: 'P', lowStockThreshold: 0, imageUrl: null } as never);
    const variants = [];
    for (const code of ['A', 'B', 'C']) variants.push(await repo.createVariant({ productId: product.id, code, attributes: [], costPrice: null, salePrice: null } as never));
    return { shop, variants };
  }

  it('qoldiq domendagi hisob bilan bir xil (barcha turlar, joylar, bekor qilinganlar)', async () => {
    const { variants } = await setup();
    const [a, b, c] = variants;
    const pick = random(7);
    const ids: string[] = [];
    await repo.transaction(async (tx) => {
      for (let i = 0; i < 160; i++) {
        const type = MOVEMENT_TYPES[pick(MOVEMENT_TYPES.length)]!;
        const m = await tx.insertMovement({
          variantId: (pick(2) ? a! : b!).id,
          type,
          quantity: 1 + pick(50),
          location: ([null, 'own', 'uzum'] as const)[pick(3)]!,
          direction: type === 'adjustment' ? (pick(2) ? 'increase' : 'decrease') : null,
          countedQuantity: null,
          note: null,
          date: `2026-10-${String(1 + pick(28)).padStart(2, '0')}`,
        });
        ids.push(m.id);
        if (pick(5) === 0) await tx.voidMovement(m.id, '2026-11-01T00:00:00.000Z');
      }
    });
    const moves = await repo.listMovements({});
    const expected = computeStockByVariant(moves);
    const got = await repo.stockSummaries(variants.map((v) => v.id));
    expect(got.has(c!.id)).toBe(false);
    for (const v of [a!, b!]) {
      const mine = moves.filter((m) => m.variantId === v.id);
      const s = got.get(v.id)!;
      expect({ own: s.own, uzum: s.uzum }).toEqual({ own: expected.get(v.id)!.own, uzum: expected.get(v.id)!.uzum });
      expect(s.firstDate).toBe(mine.filter((m) => !m.voidedAt).map((m) => m.date).sort()[0]);
      expect(s.lastAt).toBe(mine.map((m) => m.createdAt).sort().at(-1));
    }
    expect((await repo.getMovements([...ids.slice(0, 3), 'yoq'])).map((m) => m.id).sort()).toEqual(ids.slice(0, 3).sort());
    const some = await repo.listMovements({ source: 'manual', dateFrom: '2026-10-10', dateTo: '2026-10-12' });
    expect(some.length).toBe(moves.filter((m) => m.date >= '2026-10-10' && m.date <= '2026-10-12').length);
    expect(await repo.stockSummaries([])).toEqual(new Map());
  });

  it('sotuvlar: oraliq, SKU va eskilaridan xulosa', async () => {
    const { variants } = await setup();
    const [a, b] = variants;
    const put = (ref: string, date: string, over: Partial<UzumEventInput> = {}) =>
      repo.saveUzumEvent({ externalRef: ref, kind: 'sold', uzumShopId: 7, location: null, uzumSkuId: 1, skuTitle: 'S', sellerSkuCode: 'K', productTitle: 'P', quantity: 1, date, label: ref, status: 'applied', reason: null, variantId: a!.id, movementId: null, sale: sale(), ...over });
    await put('eski', '2026-08-01', { status: 'ignored', reason: INCLUDED_IN_COUNT_REASON, sale: sale({ revenue: 111 }) });
    await put('pulsiz', '2026-08-20', { sale: sale({ commission: null }) });
    await put('qaytgan', '2026-08-21', { quantity: 0, sale: sale({ net: 0, returned: 1 }) });
    await put('bekor', '2026-08-22', { status: 'ignored', reason: "Siz qo'lda bekor qildingiz" });
    await put('kutmoqda', '2026-07-15', { variantId: b!.id, status: 'pending', sale: null });
    await put('yangi', '2026-10-05');
    await put('begona', '2026-10-06', { variantId: null, status: 'unmatched', uzumShopId: 8 });
    await put('jonatma', '2026-10-06', { kind: 'to_uzum', sale: null });

    const inRange = await repo.listSales({ uzumShopIds: [7, 8], dateFrom: '2026-10-01', dateTo: '2026-10-06' });
    expect(inRange.map((e) => [e.date, e.variantId, e.skuTitle, e.sale?.revenue])).toEqual([
      ['2026-10-06', null, 'S', 100],
      ['2026-10-05', a!.id, null, 100],
    ]);
    expect(await repo.listSales({ variantIds: [a!.id], dateFrom: '2026-10-01' })).toHaveLength(1);
    expect(await repo.listSales({ uzumShopIds: [] })).toEqual([]);

    const earlier = await repo.earlierSales(variants.map((v) => v.id), '2026-01-01', '2026-10-01');
    expect(earlier.get(a!.id)).toEqual({ last: { date: '2026-08-01', sale: sale({ revenue: 111 }) }, firstUnwritten: '2026-08-01' });
    expect(earlier.get(b!.id)).toEqual({ last: null, firstUnwritten: '2026-07-15' });
    expect(earlier.size).toBe(2);
    expect((await repo.getUzumEvents(['eski', 'yoq'])).filter(isIncludedInCount).map((e) => e.externalRef)).toEqual(['eski']);
  });

  it("katalog: faqat qo'shish eskisini o'chirmaydi; narx boshqa ma'lumotga tegmaydi", async () => {
    await setup();
    const sku = (skuId: number, title: string) =>
      ({ skuId, shopId: 7, productId: 1, productTitle: title, skuTitle: title, article: null, sellerSkuCode: null, barcode: null, characteristics: null, image: null, quantityActive: 3, price: 10, purchasePrice: null, commission: null, archived: false, updatedAt: '2026-10-01T00:00:00.000Z' });
    await repo.replaceUzumSkus([7], [sku(1, 'bir'), sku(2, 'ikki')]);
    await repo.saveUzumSkus([sku(2, 'ikki yangi'), sku(3, 'uch')]);
    await repo.setUzumPrices([{ skuId: 1, price: 99 }, { skuId: 404, price: 5 }]);
    const list = (await repo.listUzumSkus({ uzumShopIds: [7] })).sort((x, y) => x.skuId - y.skuId);
    expect(list.map((s) => [s.skuTitle, s.price, s.quantityActive])).toEqual([['bir', 99, 3], ['ikki yangi', 10, 3], ['uch', 10, 3]]);
  });

  it('nomlangan tranzaksiya: xatoda qaytariladi, bir nomdagilar aralashmaydi; bir nechta sozlama birga o\'qiladi', async () => {
    const { shop } = await setup();
    await expect(
      repo.transaction(async (tx) => {
        await tx.setSetting('x', '1');
        throw new Error('bekor');
      }, lockOf.shop(shop.id)),
    ).rejects.toThrow('bekor');
    expect(await repo.getSetting('x')).toBeNull();
    await Promise.all(
      Array.from({ length: 8 }, () =>
        repo.transaction(async (tx) => {
          await tx.setSetting('n', String(Number((await tx.getSetting('n')) ?? 0) + 1));
        }, [lockOf.shop(shop.id), lockOf.shopList]),
      ),
    );
    await repo.setSetting('bosh', null);
    expect(await repo.getSettings(['n', 'bosh', 'yoq'])).toEqual(new Map([['n', '8']]));
  });
});
