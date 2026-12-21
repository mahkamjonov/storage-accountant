import { describe, expect, it } from 'vitest';
import type { ProductWithStock, VariantWithStock } from '../../../../domain/index.ts';
import { buildPlan, planRow, planTotals } from './model.ts';

function variant(id: string, o: { own: number; uzum: number; transit?: number; perDay: number; cost?: number | null }): VariantWithStock {
  return {
    id,
    archived: false,
    stock: { own: o.own, uzum: o.uzum, total: o.own + o.uzum },
    transit: o.transit ?? 0,
    forecast: { perDay: o.perDay, sold: Math.round(o.perDay * 30), days: 30, daysLeft: null, uzumDaysLeft: null },
    pricing: { cost: o.cost ?? null, price: null, priceSource: null, commission: null, unitProfit: null },
  } as unknown as VariantWithStock;
}

const product = (name: string, variants: VariantWithStock[]) => ({ id: name, name, variants }) as unknown as ProductWithStock;
const S = { cover: 30, lead: 5 };

describe("Ta'minot rejasi", () => {
  it("kerak = kunlik sotuv × (yetib borish + kun) − Uzumdagi qoldiq; omborimdagidan oshmaydi", () => {
    // 2/kun × 35 = 70; Uzumda 10 sotuvda + 5 yo'lda → 55 kerak; omborda 40 → 40 jo'natiladi, 15 yetmaydi
    const r = planRow(product('A', []), variant('a', { own: 40, uzum: 15, transit: 5, perDay: 2 }), S);
    expect(r).toMatchObject({ onSale: 10, transit: 5, need: 55, suggested: 40, qty: 40, short: 15, daysNow: 7, daysAfter: 27 });
  });

  it("sotilmayotgan SKU — jo'natish shart emas; o'zgartirilgan son ishlatiladi", () => {
    expect(planRow(product('A', []), variant('a', { own: 9, uzum: 0, perDay: 0 }), S)).toMatchObject({ need: 0, qty: 0, daysNow: null });
    const r = planRow(product('A', []), variant('a', { own: 50, uzum: 0, perDay: 1 }), S, 12);
    expect(r).toMatchObject({ suggested: 35, qty: 12, overridden: true, short: 23 });
  });

  it("tartib: jo'natiladiganlar, keyin yetmaydiganlar; jami hisoblanadi", () => {
    const p = product('P', [
      variant('idle', { own: 5, uzum: 5, perDay: 0 }),
      variant('slow', { own: 10, uzum: 30, perDay: 1, cost: 1000 }),
      variant('fast', { own: 10, uzum: 2, perDay: 3, cost: 2000 }),
      variant('empty', { own: 0, uzum: 0, perDay: 1 }),
    ]);
    const rows = buildPlan([p], S);
    expect(rows.map((r) => r.variant.id)).toEqual(['fast', 'slow', 'empty', 'idle']);
    expect(planTotals(rows, S)).toEqual({ skus: 2, units: 15, cost: 25000, noCost: 0, shortSkus: 2, shortUnits: 128, urgent: 2 });
  });
});
