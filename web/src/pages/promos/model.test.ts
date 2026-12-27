import { describe, expect, it } from 'vitest';
import type { Promo } from '../../../../domain/index.ts';
import { cutGroups, leaving, limitGroups, nextSale, period, splitNames, splitSales } from './model.ts';

const DAY = 86_400_000;
const now = Date.parse('2026-12-25T10:00:00+05:00');
const sale = (id: number, start: number, finish: number, involved = 0): Promo => ({ id, title: String(id), start: now + start * DAY, finish: now + finish * DAY, involved, suitable: 0, image: null, series: null });

describe('aksiyalar tartibi', () => {
  it("tovari borlari oldin, keyin tez tugaydigani; tugagani chiqmaydi", () => {
    const { live, next } = splitSales([sale(1, -5, 9), sale(2, -5, 20, 3), sale(3, -5, 12, 1), sale(4, 9, 20), sale(5, 2, 20), sale(6, -9, -1)], now);
    expect([live, next].map((l) => l.map((s) => s.id))).toEqual([[3, 2, 1], [5, 4]]);
  });

  it("keyingisi: undan keyin tugaydigan, eng birinchi boshlanadigani", () => {
    const list = [sale(1, -5, 9), sale(2, 12, 30), sale(3, 8, 20), sale(4, -9, 5)];
    expect(nextSale(list[0], list)?.id).toBe(3);
    expect(nextSale(list[1], list)).toBeNull();
    const weekly = (id: number, start: number) => ({ ...sale(id, start, start + 7), series: 'haftalik' });
    expect(nextSale(weekly(5, -3), [weekly(5, -3), sale(6, 3, 20), weekly(7, 4)])?.id).toBe(7);
    expect(nextSale(weekly(5, -3), [weekly(5, -3), sale(6, 3, 20)])).toBeNull();
  });

  it('aksiyadan chiqadigan tovarlar: eng yaqin kun', () => {
    expect(leaving([sale(1, -5, 9, 7), sale(2, -5, 9, 2), sale(3, -5, 20, 4), sale(4, -5, 3), sale(5, 2, 5, 1)], now)).toEqual({ finish: now + 9 * DAY, count: 9, sales: [1, 2] });
    expect(leaving([sale(1, -5, 9)], now)).toBeNull();
  });

  it("chegirma SKU'lar bo'yicha", () => {
    const s = (price: number | null, salePrice: number | null) => ({ price, salePrice });
    expect(cutGroups([...Array(9).fill(s(169_000, 167_310)), s(600_000, 169_800), s(600_000, 169_800)])).toEqual([{ cut: 1, count: 9 }, { cut: 72, count: 2 }]);
    expect(cutGroups([s(100_000, 99_900), s(null, 5), s(5, null), s(100, 100)])).toEqual([{ cut: 0, count: 1 }, { cut: 1, count: 1 }]);
  });

  it("SKU nomlari: takrori bir marta", () => {
    expect(splitNames(['Feruza , Parda barxat: 150 sm x 280 sm, 2 dona', 'Oq, Parda barxat: 150 sm x 280 sm, 2 dona'])).toEqual({ own: ['Feruza', 'Oq'], shared: 'Parda barxat: 150 sm x 280 sm, 2 dona' });
    expect(splitNames(['Qora · L', 'Qora · M'])).toEqual({ own: ['L', 'M'], shared: 'Qora' });
    expect(splitNames(['1,5 l', '2,5 l'])).toEqual({ own: ['1,5 l', '2,5 l'], shared: '' });
    expect(splitNames(['Oq', 'Oq, katta'])).toEqual({ own: ['Oq', 'Oq, katta'], shared: '' });
    expect(limitGroups([{ price: 1, max: 1 }, { price: 2, max: 1 }, { price: 1, max: 1 }]).map((g) => g.length)).toEqual([2, 1]);
  });

  it('muddat matni', () => {
    expect(period(sale(1, -5, 0.1), now)).toBe('Bugun tugaydi');
    expect(period(sale(1, -5, 7), now)).toMatch(/gacha, 7 kun qoldi$/);
    expect(period(sale(1, 3, 7), now)).toMatch(/da boshlanadi, .*gacha$/);
  });
});
