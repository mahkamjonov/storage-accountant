import { describe, expect, it } from 'vitest';
import { combineForecasts, daysFor, onSale, makeStock, needsRestock, salesForecast, type Movement, type MovementType } from './index.ts';

let seq = 0;
function mv(type: MovementType, quantity: number, date: string, extra: Partial<Movement> = {}): Movement {
  seq += 1;
  return {
    id: `m${seq}`,
    variantId: 'v1',
    type,
    quantity,
    location: null,
    direction: null,
    countedQuantity: null,
    note: null,
    warehouseId: null,
    toWarehouseId: null,
    channel: null,
    price: null,
    date,
    createdAt: `${date}T10:00:00.000Z`,
    voidedAt: null,
    source: 'uzum',
    sourceLabel: null,
    ...extra,
  };
}

const TODAY = '2026-12-19';

describe('salesForecast', () => {
  it('30 kunlik sotuvdan kunlik tezlik va qancha kunga yetishi', () => {
    const moves = [mv('to_uzum', 100, '2026-10-01'), mv('sold', 30, '2026-12-01'), mv('sold', 30, '2026-12-15')];
    const f = salesForecast(moves, makeStock(10, 40), 0, TODAY);
    expect(f.days).toBe(30);
    expect(f.sold).toBe(60);
    expect(f.perDay).toBe(2);
    expect(f.daysLeft).toBe(25); // 50 / 2
    expect(f.uzumDaysLeft).toBe(20); // 40 / 2
  });

  it("davrdan oldingi va bekor qilingan sotuvlar hisoblanmaydi", () => {
    const moves = [
      mv('received', 50, '2026-09-01'),
      mv('sold', 99, '2026-11-01'),
      mv('sold', 10, '2026-12-10', { voidedAt: '2026-12-11T00:00:00.000Z' }),
      mv('sold', 15, '2026-12-18'),
    ];
    const f = salesForecast(moves, makeStock(0, 30), 0, TODAY);
    expect(f.sold).toBe(15);
    expect(f.perDay).toBe(0.5);
    expect(f.daysLeft).toBe(60);
  });

  it('tarix qisqa bo\'lsa — tarix uzunligi, lekin kamida 7 kun', () => {
    const short = salesForecast([mv('to_uzum', 20, '2026-12-18'), mv('sold', 7, '2026-12-19')], makeStock(0, 13), 0, TODAY);
    expect(short.days).toBe(7);
    expect(short.perDay).toBe(1);
    const tenDays = salesForecast([mv('to_uzum', 50, '2026-12-10'), mv('sold', 20, '2026-12-19')], makeStock(0, 30), 0, TODAY);
    expect(tenDays.days).toBe(10);
    expect(tenDays.daysLeft).toBe(15);
  });

  it("sotilmagan bo'lsa — prognoz yo'q", () => {
    const f = salesForecast([mv('received', 5, '2026-12-01')], makeStock(5, 0), 0, TODAY);
    expect(f.perDay).toBe(0);
    expect(f.daysLeft).toBeNull();
    expect(f.uzumDaysLeft).toBeNull();
  });

  it("yo'ldagisi Uzumda sotuvdagi qoldiqqa kirmaydi", () => {
    const moves = [mv('to_uzum', 100, '2026-11-01'), mv('sold', 30, '2026-12-10')];
    const f = salesForecast(moves, makeStock(0, 20), 15, TODAY);
    expect(f.daysLeft).toBe(20);
    expect(f.uzumDaysLeft).toBe(5);
  });
});

describe('combineForecasts', () => {
  it("kartochka: sotuv yig'indisi, qachon tugashi — eng tez tugaydigan qoldiqli SKU bo'yicha", () => {
    const a = { stock: makeStock(0, 10), forecast: { sold: 30, days: 30, perDay: 1, daysLeft: 10, uzumDaysLeft: 10 } };
    const b = { stock: makeStock(0, 40), forecast: { sold: 60, days: 30, perDay: 2, daysLeft: 20, uzumDaysLeft: 20 } };
    const out = { stock: makeStock(0, 0), forecast: { sold: 9, days: 30, perDay: 0.3, daysLeft: 0, uzumDaysLeft: 0 } };
    const f = combineForecasts([a, b, out]);
    expect(f.perDay).toBeCloseTo(3.3);
    expect(f.daysLeft).toBe(10);
  });

  it('hamma SKU tugagan va sotilayotgan edi — 0', () => {
    const out = { stock: makeStock(0, 0), forecast: { sold: 9, days: 30, perDay: 0.3, daysLeft: 0, uzumDaysLeft: 0 } };
    expect(combineForecasts([out]).daysLeft).toBe(0);
  });
});

describe('needsRestock', () => {
  const v = (own: number, onShelf: number, way = 0, reported: number | null = null) => ({ stock: makeStock(own, onShelf + way), transit: way, incoming: way, uzumReported: reported, forecast: { sold: 30, days: 30, perDay: 1, daysLeft: 25, uzumDaysLeft: onShelf } });
  it("Uzumda tez tugaydi va omborimda bor — jo'natish kerak", () => {
    expect(needsRestock(v(20, 5))).toBe(true);
    // Ilovadagi hisob kechiksa — Uzumning o'z soni hal qiladi.
    expect(needsRestock(v(20, 5, 0, 40))).toBe(false);
    expect(needsRestock(v(20, 40, 0, 5))).toBe(true);
  });
  it("omborimda yo'q yoki allaqachon yo'lda — kerak emas", () => {
    expect(needsRestock(v(0, 5))).toBe(false);
    expect(needsRestock(v(20, 5, 10))).toBe(false);
  });
});

describe('daysFor va onSale', () => {
  it("kasr xatosi yo'q: natija doim butun sonlar bilan tekshirilganidek", () => {
    for (let days = 7; days <= 30; days++) {
      for (let sold = 1; sold <= 60; sold++) {
        for (let n = 0; n <= 90; n++) {
          const d = daysFor(n, { sold, days })!;
          // d kunga yetadi, d + 1 kunga yetmaydi
          if (!(d * sold <= n * days && (d + 1) * sold > n * days)) throw new Error(`${n} dona, ${sold}/${days}: ${d}`);
        }
      }
    }
    expect(daysFor(21, { sold: 21, days: 30 })).toBe(30);
    expect(daysFor(5, { sold: 0, days: 30 })).toBeNull();
    expect(daysFor(-3, { sold: 3, days: 30 })).toBe(0);
  });

  it("javon: Uzumning soni ustun, bo'lmasa — hisobdagi, yo'ldagisisiz; manfiy bo'lmaydi", () => {
    expect(onSale({ uzumReported: 7, stock: makeStock(0, 20), transit: 5 })).toBe(7);
    expect(onSale({ uzumReported: 0, stock: makeStock(0, 20), transit: 5 })).toBe(0);
    expect(onSale({ uzumReported: null, stock: makeStock(0, 20), transit: 5 })).toBe(15);
    expect(onSale({ uzumReported: null, stock: makeStock(0, 2), transit: 5 })).toBe(0);
  });

  it("kartochka: javondagi hamma SKU tugagan bo'lsa, Uzumdagi kun ham 0", () => {
    const f = { sold: 9, days: 30, perDay: 0.3, daysLeft: 10, uzumDaysLeft: 0 };
    expect(combineForecasts([{ stock: makeStock(0, 3), transit: 3, forecast: f }])).toMatchObject({ daysLeft: 10, uzumDaysLeft: 0 });
  });
});
