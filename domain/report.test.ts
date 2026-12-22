import { describe, expect, it } from 'vitest';
import { isMonth, monthReport, rankSkus, returnRate, shiftMonth, type SaleLine, type SaleStats } from './report.ts';

const stats = (issued: number, returned: number, revenue: number | null = 0): SaleStats => ({ net: issued - returned, issued, returned, revenue, payout: revenue, commission: revenue === null ? null : 0, logistics: revenue === null ? null : 0 });
const line = (date: string, units: number, sale: SaleStats | null = null, sku = 'a', manual = false): SaleLine => ({ date, units, sale, sku, manual });

describe('Oylik hisobot', () => {
  it('oylar', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect([isMonth('2026-12'), isMonth('2026-13'), isMonth('2026-1'), isMonth(null)]).toEqual([true, false, false, false]);
  });

  it("kunlar yig'indisi oy jamiga teng, boshqa oy kirmaydi", () => {
    const r = monthReport([line('2026-10-31', 9), line('2026-11-01', 2), line('2026-11-30', 3), line('2026-12-01', 5)], '2026-11', '2026-12-22');
    expect(r).toMatchObject({ units: 5, length: 30, current: false });
    expect(r.days).toHaveLength(30);
    expect([r.days[0], r.days[29], r.days.reduce((a, b) => a + b, 0)]).toEqual([2, 3, 5]);
  });

  it("joriy oy oldingi oyning faqat shu kunlari bilan solishtiriladi", () => {
    const lines = [line('2026-11-01', 4), line('2026-11-10', 1), line('2026-11-11', 100), line('2026-12-10', 7)];
    const r = monthReport(lines, '2026-12', '2026-12-10');
    expect(r.days).toHaveLength(10);
    expect(r.previous).toMatchObject({ month: '2026-11', sameDays: true, units: 5 });
    // Tugagan oy — to'liq oy bilan
    expect(monthReport(lines, '2026-12', '2027-01-05').previous).toMatchObject({ units: 105, sameDays: false });
  });

  it("oldingi oy yarmidan boshlangan yoki yo'q bo'lsa — solishtirilmaydi", () => {
    expect(monthReport([line('2026-11-15', 4), line('2026-12-01', 1)], '2026-12', '2026-12-10')).toMatchObject({ previous: null, previousPartial: true });
    expect(monthReport([line('2026-12-01', 1)], '2026-12', '2026-12-10')).toMatchObject({ previous: null, previousPartial: false });
  });

  it("foiz — xaridor olganidan; yig'ilmagan ma'lumot 0% bo'lib ko'rinmaydi", () => {
    const r = monthReport([line('2026-11-01', 8, stats(8, 0, 800)), line('2026-11-02', 0, stats(2, 2)), line('2026-11-02', 0, stats(0, 0))], '2026-11', '2026-12-22');
    expect(returnRate(r)).toBe(20);
    expect(r).toMatchObject({ units: 8, revenue: 800, pricedUnits: 8, missing: 0 });
    const old = monthReport([line('2026-11-01', 8), line('2026-11-03', 1, null, 'a', true)], '2026-11', '2026-12-22');
    expect(returnRate(old)).toBeNull();
    expect(old).toMatchObject({ units: 9, pricedUnits: 0, missing: 1 });
  });

  it("eng yomon — faqat hozir Uzumda borlari; bitta SKU ikki ro'yxatga tushmaydi", () => {
    const s = (sku: string, units: number, now: number) => ({ sku, units, now, revenue: units });
    const { best, worst } = rankSkus([s('a', 10, 5), s('b', 7, 0), s('c', 1, 3), s('d', 0, 9), s('e', 0, 20), s('f', 0, 0)], 5);
    expect(best.map((x) => x.sku)).toEqual(['a', 'b']);
    expect(worst.map((x) => x.sku)).toEqual(['e', 'd', 'c']);
  });
});
