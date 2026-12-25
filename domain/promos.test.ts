import { describe, expect, it } from 'vitest';
import { promoPriceIssue, promoStartPrice } from './promos.ts';

describe('aksiya narxi', () => {
  it('chegaralar va 0 bilan tugashi', () => {
    expect([0, 90, 105, 1000, 1010].map((n) => promoPriceIssue(n, 100, 1000))).toEqual(['empty', 'low', 'step', null, 'high']);
    expect(promoPriceIssue(5000, 100, null)).toBeNull();
  });

  it("boshlang'ich narx: aksiyadagisi, oldingisi, keyin eng yuqorisi", () => {
    const s = { salePrice: null, kept: null, max: 95_005, price: 100_000 };
    expect(promoStartPrice(s)).toBe(95_000);
    expect(promoStartPrice({ ...s, kept: 90_000 })).toBe(90_000);
    expect(promoStartPrice({ ...s, kept: 99_000 })).toBe(95_000);
    expect(promoStartPrice({ ...s, salePrice: 80_000 })).toBe(80_000);
    expect(promoStartPrice({ ...s, max: null })).toBe(100_000);
  });
});
