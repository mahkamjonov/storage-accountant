import { describe, expect, it } from 'vitest';
import { unitMoney } from './profit.ts';
import { promoSamePrice, promoCost, promoPriceIssue, promoStartPrice, promoStatus, type PromoProduct } from './promos.ts';
import type { Pricing } from './types.ts';

describe('aksiya narxi', () => {
  it('chegaralar va 0 bilan tugashi', () => {
    expect([0, 90, 105, 1000, 1010].map((n) => promoPriceIssue(n, 100, 1000))).toEqual(['empty', 'low', 'step', null, 'high']);
    expect(promoPriceIssue(5000, 100, null)).toBeNull();
    expect(promoSamePrice([{ id: 1, max: 167_315 }, { id: 2, max: 198_000 }, { id: 3, max: null }], 168_000)).toEqual({ prices: { 1: 167_310, 2: 168_000, 3: 168_000 }, capped: 1 });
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

const product = { id: 1, title: 'Parda', image: null, auto: true, state: 'waiting', sale: 'Haftalik chegirmalar', saleId: 1, finish: 0, prices: [], tried: 2 } as unknown as PromoProduct;
const status = (p: Partial<PromoProduct>) => promoStatus({ ...product, reason: null, detail: null, ...p }, () => '7-yanvar', String);

describe('avtomatik qo‘shilish holati', () => {
  it('kutish muammo emas, rad etilgani — muammo', () => {
    expect(status({ state: 'in' })).toMatchObject({ tone: 'ok', label: 'Aksiyada' });
    expect(status({ reason: 'series' })).toMatchObject({ tone: 'wait', label: 'Kutyapti' });
    expect(status({ reason: 'later' }).tone).toBe('wait');
    expect(status({ auto: false, reason: 'loss' }).tone).toBe('off');
    expect(status({ reason: 'loss', detail: '-4000/0' })).toMatchObject({ tone: 'problem', text: "Har sotuvda 4000 so'm zarar bo'lardi" });
    expect(status({ reason: 'loss', detail: '300/5000' }).text).toBe("Har sotuvdan 300 so'm qoladi, siz kamida 5000 so'm degansiz");
    expect(status({ reason: 'stock', detail: '0/1' }).text).toMatch(/^Uzumda tugagan/);
    expect(status({ reason: 'stock', detail: '2/5' }).text).toBe('Uzumda 2 dona qolgan, siz kamida 5 dona degansiz');
  });

  it('chegara hisobi sahifadagi foyda bilan bir xil', () => {
    const pricing = { price: 95_000, cost: 40_000, commission: 18, logistics: 5_000 } as Pricing;
    const c = promoCost(pricing, 4)!;
    expect(c).toEqual({ keep: 0.78, fixed: 45_000 });
    expect(Math.round(95_000 * c.keep - c.fixed)).toBe(unitMoney(pricing, 4)!.profit);
    expect(promoCost({ ...pricing, cost: null }, 4)).toBeNull();
    expect(promoCost({ ...pricing, commission: null }, 4)).toBeNull();
  });
});
