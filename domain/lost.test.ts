import { describe, expect, it } from 'vitest';
import { addSale, compensation, lostUnits, splitLost, type PriceSums, type PricedSale } from './lost.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const sale = (daysAgo: number, units: number, revenue: number, commission: number): PricedSale => ({ at: NOW - daysAgo * 86_400_000, units, revenue, commission });
const sums = (...list: PricedSale[]) => list.reduce<PriceSums | undefined>((s, x) => addSale(s, x, NOW), undefined);
const current = { price: 200, commission: 25 };

describe("Yo'qolgan tovarlar", () => {
  it('qabul qilingandan qayerdaligi ma\'lum hammasi ayiriladi, manfiy bo\'lmaydi', () => {
    const b = { accepted: 100, sold: 60, way: 5, returned: 10, defected: 1, active: 20 };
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

  it("belgilar yo'qolgan sondan oshmaydi", () => {
    expect(splitLost(10, undefined)).toEqual({ open: 10, sent: 0, done: 0 });
    expect(splitLost(10, { sent: 4, done: 3 })).toEqual({ open: 3, sent: 4, done: 3 });
    expect(splitLost(5, { sent: 4, done: 3 })).toEqual({ open: 0, sent: 2, done: 3 });
  });
});
