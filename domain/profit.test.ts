import { describe, expect, it } from 'vitest';
import { costAt, nextCostHistory, saleFees, type CostHistory } from './pricing.ts';
import { breakEvenPrice, periodProfit, salesProfit, unitMoney } from './profit.ts';
import { emptySales, type ReportSkuRow, type SaleStats } from './report.ts';
import type { Pricing } from './types.ts';

const pricing = (p: Partial<Pricing>): Pricing => ({ cost: 100_000, costSource: 'own', price: 167_310, priceSource: 'uzum', commission: 22.5, logistics: 9_500, logisticsFrom: 'recent', recent: null, ...p });
const row = (p: Partial<ReportSkuRow>): ReportSkuRow => ({ sku: 'a', shopId: 's', name: 'A', attributes: [], code: null, now: 0, image: null, cost: 100, uzumCost: false, ...emptySales(), ...p });

describe('1 dona foydasi', () => {
  it("Uzumdagi haqiqiy sotuv bilan bir xil: 167 310 − 37 645 − 9 500", () => {
    const m = unitMoney(pricing({}), 1)!;
    expect(m).toEqual({ price: 167_310, commission: 37_645, logistics: 9_500, tax: 1_673, cost: 100_000, profit: 18_492 });
  });

  it("tannarx yoki narx yo'q — foyda ham yo'q", () => {
    expect(unitMoney(pricing({ cost: null }), 1)).toBeNull();
    expect(unitMoney(pricing({ price: null }), 1)).toBeNull();
  });

  it("zararsiz narxda zarar yo'q, 100 so'm arzonida bor", () => {
    for (const tax of [null, 1, 4, 12.5]) {
      const price = breakEvenPrice(pricing({}), tax)!;
      expect(unitMoney(pricing({ price }), tax)!.profit).toBeGreaterThanOrEqual(-1); // yaxlitlash
      expect(unitMoney(pricing({ price: price - 100 }), tax)!.profit).toBeLessThan(0);
    }
    expect(breakEvenPrice(pricing({ logistics: null }), 1)).toBeNull();
    expect(breakEvenPrice(pricing({ commission: 60 }), 50)).toBeNull();
  });
});

describe('Sotuvlardan haqlar', () => {
  const sale = (net: number, logistics: number | null): SaleStats => ({ net, issued: net, returned: 0, revenue: net * 1000, payout: net * 800 - (logistics ?? 0), commission: logistics === null ? null : net * 200, logistics });

  it("oxirgi 30 kun ustun; bo'lmasa — eng oxirgi eski sotuv", () => {
    const old = { date: '2026-08-01', units: 1, sale: sale(1, 70) };
    const older = { date: '2026-07-01', units: 1, sale: sale(1, 50) };
    expect(saleFees([older, old], '2026-09-01')).toMatchObject({ logistics: 70, commission: 20, from: 'earlier', recent: { units: 0 } });
    expect(saleFees([old, { date: '2026-09-01', units: 2, sale: sale(2, 200) }], '2026-09-01')).toMatchObject({ logistics: 100, from: 'recent', recent: { units: 2 } });
    expect(saleFees([{ date: '2026-09-02', units: 3, sale: null }], '2026-09-01')).toEqual({ recent: { units: 0, revenue: 0, payout: 0, commission: 0, logistics: 0, unknown: 3, feeUnits: 0 }, commission: null, logistics: null, from: null });
  });
});

describe('Davr foydasi', () => {
  const sold = row({ units: 3, pricedUnits: 3, revenue: 1000, payout: 700, costSum: 300, commission: 200, logistics: 100 });

  it("qatorlar yig'indisi sotuvga teng, tannarxsiz SKU sanaladi", () => {
    const m = periodProfit({ skus: [sold, row({ units: 2, pricedUnits: 2, revenue: 500, payout: 400, cost: null })], expenses: { storage: 50, ads: 20, withdrawal: 0, other: -5, shared: 99 } }, 4);
    expect(m).toMatchObject({ units: 3, revenue: 1000, cost: 300, fees: 300, split: { commission: 200, logistics: 100 }, tax: 40, net: 295, noCostSkus: 1, noCostUnits: 2 });
    expect(m.cost + m.fees + m.tax + 65 + m.net).toBe(m.revenue);
    expect(salesProfit(sold, 4)).toBe(360);
    expect(salesProfit({ ...sold, cost: null }, 4)).toBeNull();
    // Uzumdan olingan tannarx hisobga kiradi, lekin nechta donada ekani alohida aytiladi.
    expect(periodProfit({ skus: [sold, { ...sold, sku: 'b', uzumCost: true }], expenses: null }, 4)).toMatchObject({ units: 6, uzumCostUnits: 3, noCostUnits: 0 });
    // Tannarx keyin o'zgarsa ham, sotilgan kundagisi olinadi
    expect(salesProfit({ ...sold, cost: 999 }, 4)).toBe(360);
  });

  it("bittasida bo'linishi noma'lum bo'lsa — komissiya va yetkazish birga; xarajat yig'ilmagan — null", () => {
    const m = periodProfit({ skus: [sold, { ...sold, unsplit: 1, commission: 0, logistics: 0 }], expenses: null }, null);
    expect(m).toMatchObject({ split: null, fees: 600, expenses: null, net: 800 });
  });
});

describe('Tannarx tarixi', () => {
  it("yangi tannarx bugundan: oldingi sotuvlar eskisida qoladi", () => {
    let h: CostHistory = nextCostHistory([], null, 100, '2026-05-01');
    expect(h).toEqual([]); // birinchi marta kiritilgani hamma sotuvga
    h = nextCostHistory(h, 100, 120, '2026-06-01');
    h = nextCostHistory(h, 120, 130, '2026-07-01');
    expect(['2026-05-31', '2026-06-01', '2026-06-30', '2026-07-01'].map((d) => costAt(h, 130, d))).toEqual([100, 120, 120, 130]);
    expect(costAt(undefined, 50, '2026-01-01')).toBe(50);
  });

  it("bir kunda qayta-qayta o'zgarsa — bitta yozuv, qaytarilsa — yozuv yo'q", () => {
    const h = nextCostHistory([], 100, 120, '2026-06-01');
    expect(nextCostHistory(h, 120, 140, '2026-06-01')).toEqual([['2026-06-01', 100]]);
    expect(nextCostHistory(h, 120, 100, '2026-06-01')).toEqual([]);
    expect(nextCostHistory(nextCostHistory(h, 120, null, '2026-06-02'), null, 120, '2026-06-02')).toEqual(h);
  });
});
