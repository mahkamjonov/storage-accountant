import { describe, expect, it } from 'vitest';
import { compactMoney, money, moneyRange, timeAgo, timeOf } from './format.ts';

const s = (x: string) => x.replace(/\s/g, ' ');

describe('Pul va vaqt yozuvi', () => {
  it("qisqa pul chegarada keyingi birlikka o'tadi", () => {
    expect([9_999, 10_000, 999_499, 999_500, 999_999, 1_000_000, 12_350_000].map((n) => s(compactMoney(n)))).toEqual(['9 999', '10 ming', '999 ming', '1 mln', '1 mln', '1 mln', '12,4 mln']);
    expect([999_400_000, 999_500_000, 1_250_000_000].map((n) => s(compactMoney(n)))).toEqual(['999 mln', '1 mlrd', '1,3 mlrd']);
    expect(s(compactMoney(-999_700))).toBe('−1 mln');
  });

  it("qisqartirilgan son asl qiymatdan yarim birlikdan ko'p farq qilmaydi", () => {
    const unit = { ming: 1e3, mln: 1e6, mlrd: 1e9 } as Record<string, number>;
    for (let n = 1; n < 5e10; n = Math.ceil(n * 1.037)) {
      const [, digits, u] = /^([\d ,]+?)(?: (ming|mln|mlrd))?$/.exec(s(compactMoney(n)))!;
      const back = Number(digits!.replace(/ /g, '').replace(',', '.')) * (u ? unit[u]! : 1);
      if (Math.abs(back - n) > n * 0.0501) throw new Error(`${n} → ${compactMoney(n)}`);
    }
  });

  it("minus nol yo'q", () => {
    expect([money(-0.4), money(-0), compactMoney(-0.2)]).toEqual(['0', '0', '0']);
    expect(money(-1.6)).toBe('−2');
    expect(s(moneyRange(998_000, 999_900))).toBe('1–1 mln');
  });

  it("vaqt Toshkent bo'yicha, o'tgan vaqt oshirib aytilmaydi", () => {
    expect(timeOf('2026-12-25T19:30:00Z')).toBe('00:30');
    const now = Date.parse('2026-12-25T12:00:00Z');
    expect(timeAgo('2026-12-25T10:01:00Z', now)).toBe('1 soat oldin');
    expect(timeAgo('2026-12-25T11:00:30Z', now)).toBe('59 daqiqa oldin');
    expect(timeAgo('2026-12-23T20:00:00Z', now)).toBe('24.12.2026 01:00');
  });
});
