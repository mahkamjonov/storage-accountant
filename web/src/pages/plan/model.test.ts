import { describe, expect, it } from 'vitest';
import type { ProductWithStock, VariantWithStock } from '../../../../domain/index.ts';
import { buildPlan, explain, ownWarning, planRow, stockFact, stockTone, type Override } from './model.ts';

interface Opts {
  own: number;
  uzum: number;
  transit?: number;
  incoming?: number;
  reported?: number | null;
  perDay: number;
}

function variant(id: string, o: Opts): VariantWithStock {
  return {
    id,
    archived: false,
    attributes: [],
    stock: { own: o.own, uzum: o.uzum, total: o.own + o.uzum },
    transit: o.transit ?? 0,
    incoming: o.incoming ?? o.transit ?? 0,
    uzumReported: o.reported ?? null,
    forecast: { perDay: o.perDay, sold: Math.round(o.perDay * 30), days: 30, daysLeft: null, uzumDaysLeft: null },
  } as unknown as VariantWithStock;
}

const product = (name: string, variants: VariantWithStock[]) => ({ id: name, name, variants }) as unknown as ProductWithStock;
const S = { cover: 30, lead: 5 };
const DAY = '2026-12-22';
const row = (o: Opts, edit?: Override, today?: string) => planRow(product('A', []), variant('a', o), S, edit, today);

describe("Ta'minot rejasi", () => {
  it('kerak = kunlik sotuv × (yetib borish + kun) − Uzumdagi qoldiq; omborimdagidan oshmaydi', () => {
    // 2/kun × 35 = 70; Uzumda 10 sotuvda + 5 yo'lda → 55 kerak; omborda 40
    const r = row({ own: 40, uzum: 15, transit: 5, perDay: 2 });
    expect(r).toMatchObject({ onSale: 10, transit: 5, goal: 70, need: 55, suggested: 40, qty: 40, daysNow: 7, daysAfter: 27 });
    expect(ownWarning(r, false)).toBe('Omboringizda faqat 40 ta bor, yana 15 ta kerak.');
  });

  it("omborimda 0 bo'lsa ham kerakli son ko'rsatiladi, ogohlantirish bilan", () => {
    const r = row({ own: 0, uzum: 3, perDay: 1 });
    expect(r).toMatchObject({ need: 32, qty: 32, listed: true });
    expect(ownWarning(r, false)).toContain("Omboringizda yo'q");
    expect(ownWarning(r, true)).toBeNull(); // ko'pchiligida kiritilmagan — bitta umumiy izoh
  });

  it("nakladnoy yaratilgan, ilovada hali yozilmagan (omborimda 0) — yana jo'natish so'ralmaydi", () => {
    const r = row({ own: 0, uzum: 0, reported: 0, transit: 0, incoming: 35, perDay: 1 });
    expect(r).toMatchObject({ transit: 35, need: 0, listed: false });
  });

  it("sotuvdagi son Uzumning o'zidan olinadi", () => {
    expect(row({ own: 0, uzum: 3, transit: 3, incoming: 10, reported: 3, perDay: 1 })).toMatchObject({ onSale: 3, transit: 10, need: 22 });
  });

  it("o'zgartirilgan son: shu kuni ishlaydi, ertaga yoki nakladnoydan keyin eskiradi", () => {
    const o = { own: 50, uzum: 0, perDay: 1 };
    const edit = { qty: 12, transit: 0, date: DAY };
    expect(row(o, edit, DAY)).toMatchObject({ suggested: 35, qty: 12, overridden: true });
    expect(row(o, edit, '2026-12-23')).toMatchObject({ qty: 35, overridden: false });
    expect(row({ ...o, incoming: 12 }, edit, DAY)).toMatchObject({ qty: 23, overridden: false });
    // 0 ga tushirilgani ham ro'yxatda qoladi (qaytarish mumkin)
    expect(row(o, { ...edit, qty: 0 }, DAY)).toMatchObject({ qty: 0, listed: true });
  });

  it("kartochka bo'yicha guruhlanadi, eng tez tugaydigani tepada; qolganlari alohida; jami to'g'ri", () => {
    const a = product('A', [variant('a-slow', { own: 0, uzum: 20, perDay: 1 }), variant('a-idle', { own: 5, uzum: 5, perDay: 0 })]);
    const b = product('B', [variant('b-mid', { own: 0, uzum: 10, perDay: 1 }), variant('b-out', { own: 9, uzum: 0, perDay: 1 })]);
    const plan = buildPlan([a, b], S);
    expect(plan.groups.map((g) => [g.product.name, g.rows.map((r) => r.variant.id), g.units])).toEqual([
      ['B', ['b-out', 'b-mid'], 34],
      ['A', ['a-slow'], 15],
    ]);
    expect(plan).toMatchObject({ units: 49, noOwn: 2, hasSales: true });
    expect(plan.rest.map((r) => r.variant.id)).toEqual(['a-idle']);
    expect(plan.units).toBe(plan.groups.flatMap((g) => g.rows).reduce((n, r) => n + r.qty, 0));
  });

  it("matnlar: qoldiq gapi, rang va 'Nega?'", () => {
    const r = row({ own: 0, uzum: 4, perDay: 1 });
    expect(stockFact(r)).toBe('4 ta qoldi, 4 kunga yetadi');
    expect(stockTone(r)).toBe('danger');
    expect(stockFact(row({ own: 0, uzum: 0, perDay: 1 }))).toBe('Uzumda tugagan');
    expect(stockFact(row({ own: 0, uzum: 0, incoming: 6, perDay: 1 }))).toBe("Uzumda tugagan, 6 ta yo'lda, 6 kunga yetadi");
    expect(stockFact(row({ own: 0, uzum: 9, perDay: 0 }))).toBe('9 ta qoldi, oxirgi 30 kunda sotilmagan');
    expect(explain(r, S)).toBe(
      "Oxirgi 30 kunda 30 ta sotilgan, kuniga 1 ta. 35 kunga (5 kun yo'l, 30 kun savdo) 35 ta kerak. Uzumda 4 ta bor, demak yana 31 ta kerak.",
    );
  });
});
