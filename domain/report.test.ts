import { describe, expect, it } from 'vitest';
import { periodProfit } from './profit.ts';
import { chartBars, monthPeriod, periodReport, previousPeriod, returnRate, shiftMonth, type SaleLine, type SaleStats } from './report.ts';

const stats = (issued: number, returned: number, revenue: number | null = 0): SaleStats => ({ net: issued - returned, issued, returned, revenue, payout: revenue, commission: revenue === null ? null : 0, logistics: revenue === null ? null : 0 });
const line = (date: string, units: number, sale: SaleStats | null = null, sku = 'a', manual = false): SaleLine => ({ date, units, sale, sku, manual });
const month = (lines: SaleLine[], m: string, today: string) => periodReport(lines, monthPeriod(m), today);
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

describe('Davr hisoboti', () => {
  it('oylar', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthPeriod('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it("kunlar yig'indisi jamiga teng, chekka kunlar kiradi, tashqarisi kirmaydi", () => {
    const lines = [line('2026-10-31', 9), line('2026-11-01', 2), line('2026-11-30', 3), line('2026-12-01', 5)];
    const r = month(lines, '2026-11', '2026-12-22');
    expect(r).toMatchObject({ units: 5, from: '2026-11-01', to: '2026-11-30', current: false });
    expect(r.days).toHaveLength(30);
    expect([r.days[0], r.days[29], sum(r.days)]).toEqual([2, 3, 5]);
    const x = periodReport(lines, { from: '2026-10-31', to: '2026-12-01' }, '2026-12-22');
    expect([x.units, sum(x.days), x.days.length]).toEqual([19, 19, 32]);
  });

  it("boshlanmagan davr — bugungacha; boshi berilmasa — birinchi sotuvdan", () => {
    const lines = [line('2026-08-05', 1), line('2026-12-10', 7)];
    expect(month(lines, '2026-12', '2026-12-10')).toMatchObject({ to: '2026-12-10', current: true, units: 7 });
    expect(periodReport(lines, { from: null, to: '2026-12-31' }, '2026-12-10')).toMatchObject({ from: '2026-08-05', units: 8, previous: null, late: false });
    expect(periodReport([], { from: null, to: '2026-12-31' }, '2026-12-10')).toMatchObject({ units: 0, firstDate: null, days: [0] });
    expect(periodReport(lines, { from: '2026-01-01', to: '2026-12-31' }, '2026-12-10')).toMatchObject({ late: true });
  });

  it('solishtiriladigan davr', () => {
    const p = (from: string, to: string, today = '2026-12-23') => Object.values(previousPeriod(from, to, today)).join(' ');
    expect(p('2026-12-01', '2026-12-23')).toBe('2026-11-01 2026-11-23');
    expect(p('2026-11-01', '2026-11-30')).toBe('2026-10-01 2026-10-31');
    expect(p('2026-03-01', '2026-03-30', '2026-03-30')).toBe('2026-02-01 2026-02-28');
    expect(p('2026-10-01', '2026-12-23')).toBe('2026-07-01 2026-09-23');
    expect(p('2026-01-01', '2026-12-23')).toBe('2025-01-01 2025-12-23');
    expect(p('2026-01-01', '2026-01-31')).toBe('2025-12-01 2025-12-31');
    expect(p('2026-12-17', '2026-12-23')).toBe('2026-12-10 2026-12-16');
    expect(p('2026-12-05', '2026-12-05')).toBe('2026-12-04 2026-12-04');
    // "7 kun" va "30 kun" oy boshiga to'g'ri kelsa ham oldingi shuncha kun bilan solishtiriladi
    expect(Object.values(previousPeriod('2026-12-01', '2026-12-07', '2026-12-07', 'days'))).toEqual(['2026-11-24', '2026-11-30']);
    expect(Object.values(previousPeriod('2026-12-01', '2026-12-30', '2026-12-30', 'days'))).toEqual(['2026-11-01', '2026-11-30']);
    // "Yil" yil boshida ham o'tgan yil bilan
    expect(Object.values(previousPeriod('2027-01-01', '2027-02-10', '2027-02-10', 'year'))).toEqual(['2026-01-01', '2026-02-10']);
  });

  it("joriy oy oldingi oyning faqat shu kunlari bilan solishtiriladi", () => {
    const lines = [line('2026-11-01', 4), line('2026-11-10', 1), line('2026-11-11', 100), line('2026-12-10', 7)];
    expect(month(lines, '2026-12', '2026-12-10').previous).toMatchObject({ to: '2026-11-10', units: 5 });
    expect(month(lines, '2026-12', '2027-01-05').previous).toMatchObject({ to: '2026-11-30', units: 105 });
  });

  it("oldingi davr yarmidan boshlangan yoki yo'q bo'lsa — solishtirilmaydi", () => {
    expect(month([line('2026-11-15', 4), line('2026-12-01', 1)], '2026-12', '2026-12-20')).toMatchObject({ previous: null, previousPartial: true });
    expect(month([line('2026-12-01', 1)], '2026-12', '2026-12-10')).toMatchObject({ previous: null, previousPartial: false });
    // 7 kunda bir kun yetishmasa ham solishtirib bo'lmaydi
    expect(periodReport([line('2026-12-11', 1)], { from: '2026-12-17', to: '2026-12-23' }, '2026-12-23')).toMatchObject({ previous: null, previousPartial: true });
  });

  it("tannarx har bir sotuv kunidagisi bilan yig'iladi; oldingi davrda faqat tannarxi ma'lumlari", () => {
    const l = (date: string, units: number, cost: number | null): SaleLine => ({ ...line(date, units, stats(units, 0, units * 100)), cost });
    const r = month([l('2026-11-02', 1, 40), l('2026-11-03', 5, null), l('2026-12-01', 2, 40), l('2026-12-05', 3, 60)], '2026-12', '2026-12-10');
    expect(r).toMatchObject({ pricedUnits: 5, costSum: 260 });
    expect(r.previous).toMatchObject({ units: 6, costed: { units: 1, revenue: 100, payout: 100, costSum: 40 } });
  });

  it("sizga tegadigani noma'lum sotuv soxta zarar chiqarmaydi: dona sanaladi, pul hisobiga kirmaydi", () => {
    const r = month([line('2026-12-01', 2, { ...stats(2, 0, 200), payout: null, commission: null, logistics: null }), line('2026-12-02', 1, stats(1, 0, 100))], '2026-12', '2026-12-10');
    expect(r).toMatchObject({ units: 3, pricedUnits: 1, revenue: 100, payout: 100, unsplit: 0 });
  });

  it("jami = SKU'lar yig'indisi = kunlar yig'indisi; foyda qatorlari jamidan aniq chiqadi (tasodifiy 300 ta hisobot)", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let run = 0; run < 300; run++) {
      const lines = Array.from({ length: 1 + rnd(40) }, (): SaleLine => {
        const issued = rnd(5);
        const returned = issued ? rnd(issued + 1) : 0;
        const net = issued - returned;
        const revenue = rnd(6) ? net * (1000 + rnd(90_000)) : null;
        const commission = revenue === null ? null : Math.round(revenue * 0.2);
        const logistics = revenue === null ? null : net * 4000;
        const split = rnd(5) > 0;
        return {
          date: `2026-12-${String(1 + rnd(31)).padStart(2, '0')}`, sku: `s${rnd(6)}`, units: net, manual: false, cost: 500 + rnd(9000),
          sale: { net, issued, returned, revenue, payout: revenue === null ? null : revenue - commission! - logistics!, commission: split ? commission : null, logistics: split ? logistics : null },
        };
      });
      const r = month(lines, '2026-12', '2026-12-25');
      for (const k of ['units', 'revenue', 'payout', 'commission', 'logistics', 'unsplit', 'pricedUnits', 'costSum', 'issued', 'returned', 'known', 'missing'] as const) {
        expect(sum(r.skus.map((s) => s[k])), k).toBe(r[k]);
      }
      expect(sum(r.days)).toBe(r.units);
      expect(sum(chartBars(r.from, r.days).map((b) => b.units))).toBe(r.units);
      expect(sum(chartBars(r.from, r.days, r.dayRevenue).map((b) => b.revenue))).toBe(r.revenue);
      const skus = r.skus.map((s) => ({ ...s, shopId: '', name: '', attributes: [], code: null, now: 0, image: null, cost: 1, uzumCost: false }));
      const m = periodProfit({ skus, expenses: { storage: 700, ads: 300, withdrawal: 0, other: -50, shared: 0 } }, 4);
      expect(m.units).toBe(r.pricedUnits);
      expect(m.net).toBe(m.revenue - m.cost - m.fees - m.tax - 950);
      if (m.split) expect(m.split.commission + m.split.logistics).toBe(m.fees);
    }
  });

  it("foiz — xaridor olganidan; yig'ilmagan ma'lumot 0% bo'lib ko'rinmaydi", () => {
    const r = month([line('2026-11-01', 8, stats(8, 0, 800)), line('2026-11-02', 0, stats(2, 2)), line('2026-11-02', 0, stats(0, 0))], '2026-11', '2026-12-22');
    expect(returnRate(r)).toBe(20);
    expect(r).toMatchObject({ units: 8, revenue: 800, pricedUnits: 8, missing: 0 });
    const old = month([line('2026-11-01', 8), line('2026-11-03', 1, null, 'a', true)], '2026-11', '2026-12-22');
    expect(returnRate(old)).toBeNull();
    expect(old).toMatchObject({ units: 9, pricedUnits: 0, missing: 1 });
  });

  it("grafik: kun, hafta, oy — hech bir sotuv yo'qolmaydi, ustunlar uzilmaydi", () => {
    for (const [n, bars] of [[1, 1], [7, 7], [31, 31], [32, 5], [90, 13], [124, 18], [125, 5], [357, 12], [730, 24]] as const) {
      const days = Array.from({ length: n }, (_, i) => i + 1);
      const b = chartBars('2026-01-01', days);
      expect([n, b.length]).toEqual([n, bars]);
      expect(sum(b.map((x) => x.units))).toBe(sum(days));
      for (let i = 1; i < b.length; i++) expect(Date.parse(b[i]!.from) - Date.parse(b[i - 1]!.to)).toBe(86_400_000);
    }
    expect(chartBars('2026-10-01', Array(84).fill(1)).at(-1)).toEqual({ from: '2026-12-17', to: '2026-12-23', units: 7, revenue: 0 });
  });
});
