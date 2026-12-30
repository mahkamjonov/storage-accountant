import { describe, expect, it } from 'vitest';
import { goodsOf, goodState, profitChange } from './goods.ts';
import { moneyView, type MoneyReport } from './money.ts';
import { emptySales, type ReportSkuRow } from './report.ts';

/** `units` dona, 1 donasi `price`dan; komissiya 20%, logistika 10 so'm. */
const sku = (id: string, units: number, price: number, cost: number | null, p: Partial<ReportSkuRow> = {}): ReportSkuRow => {
  const revenue = units * price;
  const commission = Math.round(revenue * 0.2);
  return { sku: id, shopId: 's', name: id, attributes: [], code: null, now: 0, image: null, cost, uzumCost: false, ...emptySales(), units, pricedUnits: units, revenue, commission, logistics: units * 10, payout: revenue - commission - units * 10, costSum: units * (cost ?? 0), issued: units, ...p };
};
const one = (s: ReportSkuRow, days = 30) => goodsOf([s], null, null, days)[0]!;

describe('Tovarlar tahlili: kartochka', () => {
  it("SKU'lar nomi va do'koni bo'yicha yig'iladi, pul aniq qo'shiladi", () => {
    const [g, other] = goodsOf([sku('A', 10, 1000, 500, { now: 5 }), sku('A', 2, 2000, null, { sku: 'A2' }), sku('A', 1, 1000, 500, { sku: 'A3', shopId: 'x' }), sku('bosh', 0, 0, 1)], null, 4, 30);
    expect(g).toMatchObject({ units: 12, now: 5, out: 1, frozen: 2500, days: 12, guess: false });
    // Tannarxi yo'q SKU foydaga kirmaydi: 10 000 − 2 100 − 400 − 5 000.
    expect(g!.money).toEqual({ units: 10, revenue: 10_000, fees: 2100, commission: 2000, tax: 400, cost: 5000, gain: 2500 });
    expect(other!.shopId).toBe('x');
    expect(goodsOf([sku('A', 1, 1000, 1)], 'x', null, 30)).toEqual([]);
  });

  it('holati', () => {
    expect(goodState(one(sku('tugagan', 30, 1000, 500)))).toBe('out');
    expect(goodState(one(sku('tugayapti', 30, 1000, 500, { now: 13 })))).toBe('out');
    expect(goodState(one(sku('yetarli', 30, 1000, 500, { now: 30 })))).toBe('fine');
    expect(goodState(one(sku('sekin', 1, 1000, 500, { now: 9 })))).toBe('slow');
    expect(goodState(one(sku('sotilmagan', 0, 0, 500, { now: 9 })))).toBe('slow');
    expect(goodState(one(sku('foydasi kam', 30, 1000, 760, { now: 30 })))).toBe('low');
    expect(goodState(one(sku('zarar', 30, 1000, 900, { now: 30 })))).toBe('low');
    expect(goodState(one(sku('qaytgan', 30, 1000, 500, { now: 30, issued: 40, returned: 10 })))).toBe('returns');
    expect(goodState(one(sku('kam olingan', 3, 1000, 500, { now: 3, issued: 4, returned: 1 })))).toBe('fine');
  });

  it("taxminiy yoki yo'q tannarx bilan foydasi kam deyilmaydi", () => {
    expect(goodState(one(sku('uzumdan', 30, 1000, 900, { now: 30, uzumCost: true })))).toBe('cost');
    expect(goodState(one(sku("yo'q", 30, 1000, null, { now: 30 })))).toBe('cost');
    expect(goodState(one(sku('uzumdan, yaxshi', 30, 1000, 500, { now: 30, uzumCost: true })))).toBe('fine');
  });

  it("ko'p sotiladigan SKU'si tugagan bo'lsa ham tugayapti", () => {
    const [g] = goodsOf([sku('A', 20, 1000, 500), sku('A', 10, 1000, 500, { sku: 'A2', now: 40 })], null, null, 30);
    expect(goodState(g!)).toBe('out');
  });
});

describe("Foyda nega o'zgardi", () => {
  const report = (skus: ReportSkuRow[], p: Partial<MoneyReport> = {}): MoneyReport => ({ from: '2026-12-01', to: '2026-12-10', firstDate: null, collecting: null, skus, days: [], charges: [], previous: null, orders: [], taken: [], year: null, payouts: { payouts: [], waiting: { sum: 0, units: 0 }, ready: true } as unknown as MoneyReport['payouts'], own: [], outside: [], whole: true, ...p });
  const charge = (kind: 'ads' | 'returns' | 'goods' | 'withdrawal', amount: number, shopId: string | null = 's') => ({ date: '2026-12-02', shopId, kind, ref: null, amount });
  const before = report([sku('A', 7, 1000, 500), sku('B', 3, 333, 101), sku('ketgan', 4, 1000, 100)], { charges: [charge('ads', 50), charge('goods', 30), charge('withdrawal', 20, null)] });
  const after = report([sku('A', 3, 1100, 510), sku('B', 11, 331, 107), sku('yangi', 2, 900, 100)], { charges: [charge('ads', 90), charge('returns', 400), charge('withdrawal', 25, null)], own: [{ id: 'i', category: 'rent', amount: 77, every: 'once', shopId: null, from: '2026-12-03', until: null }] });

  it("yig'indisi farqqa so'migacha teng", () => {
    for (const tax of [null, 4, 7.5])
      for (const shop of [null, 's']) {
        const c = profitChange(before, after, shop, tax);
        expect(c.now).toBe(moneyView(after, shop, tax).net);
        expect(c.changes.reduce((n, x) => n + x.sum, 0)).toBe(c.now - c.was);
        expect(c.changes.every((x) => Number.isInteger(x.sum))).toBe(true);
      }
  });

  it("sabablar to'g'ri joyda", () => {
    const c = profitChange(before, after, null, null);
    const by = Object.fromEntries(c.changes.map((x) => [x.id, x]));
    // A: 1 donada 290 edi, 4 dona kam. B: 65,4 dan 8 dona ko'p. Ketgani −2760, yangisi +1220.
    expect(by.units!.parts.map((p) => 'good' in p && [p.good.name, Math.round(p.sum)])).toEqual([['ketgan', -2760], ['yangi', 1220], ['A', -1160], ['B', 1243]].sort((x, y) => Math.abs(y[1] as number) - Math.abs(x[1] as number)));
    expect(by.price!.parts[0]).toMatchObject({ sum: 300, was: 1000, now: 1100 });
    expect(by.storage).toMatchObject({ sum: -370 });
    expect(by.storage!.parts).toHaveLength(2);
    expect(by.ads!.sum).toBe(-40);
    expect(by.withdrawal!.sum).toBe(-5);
    expect(by.own!.sum).toBe(-77);
    // Bitta do'kon ko'rilganda umumiy haq va xarajat kirmaydi.
    expect(profitChange(before, after, 's', null).changes.map((x) => x.id)).not.toEqual(expect.arrayContaining(['withdrawal']));
  });

  it("Uzumdan tashqari sotuv alohida sabab, yig'indi baribir aniq", () => {
    const outside = [{ id: 'x', date: '2026-12-04', shopId: 's', title: 'A', channel: 'instagram' as const, units: 2, revenue: 1999, cost: 1000, guess: false }];
    const c = profitChange(before, { ...after, outside }, null, 4);
    expect(c.changes.find((x) => x.id === 'outside')!.sum).toBe(1999 - 1000 - 80);
    expect(c.changes.reduce((n, x) => n + x.sum, 0)).toBe(c.now - c.was);
    // "Ko'proq sotildi" faqat Uzumdagi sonni bildiradi.
    expect(c.units).toEqual(profitChange(before, after, null, 4).units);
  });

  it("o'zgarmagan bo'lsa sabab ham yo'q", () => {
    expect(profitChange(before, before, null, 4)).toMatchObject({ changes: [] });
  });
});
