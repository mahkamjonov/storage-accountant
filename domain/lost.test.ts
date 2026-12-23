import { describe, expect, it } from 'vitest';
import { addSale, compensation, lostFrom, lostSince, lostUnits, refineSince, splitLost, spreadSurplus, type PriceSums, type PricedSale } from './lost.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const sale = (daysAgo: number, units: number, revenue: number, commission: number): PricedSale => ({ at: NOW - daysAgo * 86_400_000, units, revenue, commission });
const sums = (...list: PricedSale[]) => list.reduce<PriceSums | undefined>((s, x) => addSale(s, x, NOW), undefined);
const current = { price: 200, commission: 25 };

describe("Yo'qolgan tovarlar", () => {
  it('qabul qilingandan qayerdaligi ma\'lum hammasi ayiriladi, manfiy bo\'lmaydi', () => {
    const b = { accepted: 100, sold: 60, way: 5, returned: 10, defected: 1, active: 20, mixed: 0 };
    expect(lostUnits(b)).toBe(4);
    expect(lostUnits({ ...b, active: 50 })).toBe(0);
  });

  it("kompensatsiya: 30 kun → 90 kun → oxirgi sotuv → hozirgi narx, komissiya ayirilgan", () => {
    const old = sale(200, 1, 90, 10);
    const mid = sale(60, 2, 240, 40);
    expect(compensation(sums(sale(5, 2, 300, 60), sale(10, 1, 150, 30), mid, old), current)).toEqual({ unit: 120, from: '30' });
    expect(compensation(sums(mid, old), current)).toEqual({ unit: 100, from: '90' });
    expect(compensation(sums(old, sale(300, 1, 50, 5)), current)).toEqual({ unit: 80, from: 'last' });
    expect(compensation(undefined, current)).toEqual({ unit: 150, from: 'current' });
    expect(compensation(undefined, { price: null, commission: 25 })).toBeNull();
    expect(compensation(sums(sale(5, 0, 0, 0)), current)).toEqual({ unit: 150, from: 'current' });
  });

  it("qachon yo'qolgani: hujjat bo'yicha qoldiqdan ko'p dona o'sha kungacha yo'qolgan bo'lolmaydi", () => {
    // 10 qabul, 9 sotildi (1 qoldi), yana 10 qabul, 6 sotildi. Hozir 5 bo'lishi kerak, 2 tasi bor — 3 tasi yo'q.
    const net = { '2026-01-01': 10, '2026-03-01': -9, '2026-06-01': 10, '2026-07-01': -6 };
    const bounds = { today: '2026-12-23', first: '2026-01-01' };
    expect(lostSince(3, 5, net, bounds)).toEqual([['2026-01-01', 1], ['2026-06-01', 2]]);
    expect(lostSince(0, 5, net, bounds)).toEqual([]);
    // Tarix uzilgan joydan oldingisi noma'lum: eng erta kun — birinchi qabul.
    expect(lostSince(3, 5, net, { ...bounds, horizon: '2026-07-01' })).toEqual([['2026-01-01', 3]]);
    expect(lostFrom([['2026-01-01', 1], ['2026-06-01', 2]], '2026-02-01')).toBe(2);
    expect(lostFrom([['2026-01-01', 1], ['2026-06-01', 2]], null)).toBe(3);
  });

  it("keyingi hisob: avval yo'q bo'lgan dona o'sha hisobdan keyin yo'qolgan", () => {
    expect(refineSince([['2026-01-01', 3]], { at: '2026-12-01', known: 2, since: [['2026-01-01', 2]] })).toEqual([['2026-01-01', 2], ['2026-12-01', 1]]);
    expect(refineSince([['2026-01-01', 2]], { at: '2026-12-01', known: 2, since: [['2026-01-01', 1], ['2026-05-01', 1]] })).toEqual([['2026-01-01', 1], ['2026-05-01', 1]]);
  });

  it("bitta mahsulotda almashtirib yozilgani yo'qolgan emas; qabul qilinmagan SKU hisobga kirmaydi", () => {
    const row = (productId: number, accepted: number, sold: number) => ({ productId, accepted, sold, way: 0, returned: 0, defected: 0, active: 0, mixed: 0 });
    expect(spreadSurplus([row(1, 10, 5), row(1, 10, 12), row(2, 10, 7), row(2, 0, 4)]).map(lostUnits)).toEqual([3, 0, 3, 0]);
  });

  it("belgilar yo'qolgan sondan oshmaydi", () => {
    expect(splitLost(10, undefined)).toEqual({ open: 10, sent: 0, done: 0 });
    expect(splitLost(10, { sent: 4, done: 3 })).toEqual({ open: 3, sent: 4, done: 3 });
    expect(splitLost(5, { sent: 4, done: 3 })).toEqual({ open: 0, sent: 2, done: 3 });
  });
});
