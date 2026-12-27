import { describe, expect, it } from 'vitest';
import { emptySales, type ReportSkuRow, type SalesReport } from '../../../../domain/index.ts';
import { boardRows, costChecks, netWithoutOdd, previousProfit } from './model.ts';

const row = (sku: string, p: Partial<ReportSkuRow>): ReportSkuRow => ({ sku, shopId: 's', name: sku, attributes: [], code: null, now: 0, image: null, cost: 10, uzumCost: false, ...emptySales(), ...p });
const sold = (sku: string, units: number, payout: number, p: Partial<ReportSkuRow> = {}) => row(sku, { units, pricedUnits: units, revenue: payout, payout, costSum: units * 10, ...p });

describe("Hisobotlar: SKU ro'yxati", () => {
  const skus = [sold('foyda', 2, 100), sold('katta foyda', 1, 500), sold('zarar', 5, 20), row('yotibdi', { now: 3 }), row('ko\'p yotibdi', { now: 9 }), sold('tannarxsiz', 9, 900, { cost: null, now: 1 })];
  const names = (b: Parameters<typeof boardRows>[1]) => boardRows(skus, b, null).map((r) => r.s.sku);
  it("har bir SKU to'g'ri ro'yxatda, muhimi tepada", () => {
    expect(names('profit')).toEqual(['katta foyda', 'foyda']);
    expect(names('loss')).toEqual(['zarar']);
    expect(names('sold')).toEqual(['tannarxsiz', 'zarar', 'foyda', 'katta foyda']);
    expect(names('idle')).toEqual(["ko'p yotibdi", 'yotibdi']);
  });
});

describe('Hisobotlar: tannarxni tekshirish', () => {
  const skus = [
    sold('aniq', 5, 20),
    sold('uzumdan', 2, 100, { uzumCost: true }),
    sold('quti narxi', 3, 30, { uzumCost: true, cost: 120, costSum: 360 }),
    sold('yo\'q', 4, 400, { cost: null, costSum: 0 }),
    sold('uzum:1:X', 4, 400, { cost: null, costSum: 0 }),
    row('sotilmagan', { uzumCost: true, now: 3 }),
  ];
  it("shubhalisi tepada; aniq, sotilmagan va ilovada yo'g'i chiqmaydi", () => {
    expect(costChecks(skus).map((r) => [r.s.sku, r.kind])).toEqual([['quti narxi', 'odd'], ["yo'q", 'none'], ['uzumdan', 'guess']]);
  });
  it("shubhalisiz qoladigan pul; taxminiy tannarx zarar ro'yxatiga tushmaydi", () => {
    // aniq −30, uzumdan +80, quti narxi −330
    expect(netWithoutOdd(-280, skus, null)).toBe(50);
    expect(boardRows(skus, 'loss', null).map((r) => r.s.sku)).toEqual(['aniq']);
  });
});

describe('Hisobotlar: oldingi davr foydasi', () => {
  const e = { storage: 5, ads: 3, withdrawal: 0, other: 2, shared: 50 };
  const prev = { ...emptySales(), units: 4, pricedUnits: 4, from: '', to: '', costed: { units: 3, revenue: 1000, payout: 700, costSum: 300 }, expenses: e };
  const report = (p: object, r: object = {}) => ({ units: 1, pricedUnits: 1, expenses: e, previous: { ...prev, ...p }, ...r }) as unknown as SalesReport;
  it("bir xil qoida bilan, to'liq bo'lmasa — solishtirilmaydi", () => {
    expect(previousProfit(report({}), 4)).toBe(350);
    expect(previousProfit(report({ expenses: null }), 4)).toBeNull();
    expect(previousProfit(report({ expenses: null }, { expenses: null }), 4)).toBe(360);
    expect(previousProfit(report({ pricedUnits: 3 }), 4)).toBeNull();
    expect(previousProfit(report({ costed: { units: 0, revenue: 0, payout: 0, costSum: 0 } }), 4)).toBeNull();
    expect(previousProfit({ ...report({}), previous: null }, 4)).toBeNull();
  });
});
