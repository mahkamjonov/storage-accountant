import { describe, expect, it } from 'vitest';
import type { ProductWithStock, VariantWithStock } from '../../../../domain/index.ts';
import { buildPlan, explain, findByCode, groupPlan, inView, isShort, leftFact, overWarning, ownNote, planRow, stockTone, type Override } from './model.ts';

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
const row = (o: Opts, edit?: Override, today?: string, fill = false) => planRow(product('A', []), variant('a', o), S, edit, today, fill);
const typed = (qty: number, transit = 0): Override => ({ qty, transit, date: DAY });

describe("Ta'minlashlar", () => {
  it('kerak = kunlik sotuv × (yetib borish + kun) − Uzumdagi qoldiq; omborimdagidan oshmaydi', () => {
    // 2/kun × 35 = 70; Uzumda 10 sotuvda + 5 yo'lda → 55 kerak; omborda 40
    const r = row({ own: 40, uzum: 15, transit: 5, perDay: 2 });
    expect(r).toMatchObject({ onSale: 10, transit: 5, goal: 70, need: 55, suggested: 40, qty: 0, daysNow: 7, daysAfter: 7 });
    expect(ownNote(r, false)).toBe('15 ta kam');
  });

  it("omborimda 0 bo'lsa ham kerakli son ko'rsatiladi, ogohlantirish bilan", () => {
    const r = row({ own: 0, uzum: 3, perDay: 1 });
    expect(r).toMatchObject({ need: 32, suggested: 32, listed: true });
    expect(ownNote(r, false)).toBe('32 ta kam');
    expect(ownNote(r, true)).toBeNull(); // ko'pchiligida kiritilmagan — bitta umumiy izoh
  });

  it("nakladnoy yaratilgan, ilovada hali yozilmagan (omborimda 0) — yana jo'natish so'ralmaydi", () => {
    const r = row({ own: 0, uzum: 0, reported: 0, transit: 0, incoming: 35, perDay: 1 });
    expect(r).toMatchObject({ transit: 35, need: 0, listed: false });
  });

  it("sotuvdagi son Uzumning o'zidan olinadi", () => {
    expect(row({ own: 0, uzum: 3, transit: 3, incoming: 10, reported: 3, perDay: 1 })).toMatchObject({ onSale: 3, transit: 10, need: 22 });
  });

  it("tavsiya o'zi yozilmaydi: bosilsa yoki Telegram xabaridan kelinsa yoziladi", () => {
    const o = { own: 50, uzum: 0, perDay: 1 };
    expect(row(o)).toMatchObject({ suggested: 35, qty: 0, typed: false });
    expect(row(o, typed(35), DAY)).toMatchObject({ qty: 35, typed: true, daysAfter: 35 });
    expect(row(o, undefined, DAY, true)).toMatchObject({ qty: 35, typed: false });
    expect(row(o, typed(0), DAY, true)).toMatchObject({ qty: 0, typed: true }); // xabardagi son ham tozalanadi
  });

  it("yozilgan son: shu kuni ishlaydi, ertaga yoki nakladnoydan keyin eskiradi", () => {
    const o = { own: 50, uzum: 0, perDay: 1 };
    const edit = typed(12);
    expect(row(o, edit, DAY)).toMatchObject({ suggested: 35, qty: 12, typed: true });
    expect(row(o, edit, '2026-12-23')).toMatchObject({ qty: 0, typed: false });
    expect(row({ ...o, incoming: 12 }, edit, DAY)).toMatchObject({ suggested: 23, qty: 0, typed: false });
  });

  it("kartochka bo'yicha guruhlanadi, eng tez tugaydigani tepada; qolganlari alohida; jami to'g'ri", () => {
    const a = product('A', [variant('a-slow', { own: 0, uzum: 20, perDay: 1 }), variant('a-idle', { own: 5, uzum: 5, perDay: 0 })]);
    const b = product('B', [variant('b-mid', { own: 0, uzum: 10, perDay: 1 }), variant('b-out', { own: 9, uzum: 0, perDay: 1 })]);
    const plan = buildPlan([a, b], S, {}, DAY, true);
    const groups = groupPlan(plan.rows.filter((r) => inView(r, 'need')));
    expect(groups.map((g) => [g.product.name, g.rows.map((r) => r.variant.id)])).toEqual([
      ['B', ['b-out', 'b-mid']],
      ['A', ['a-slow']],
    ]);
    expect(plan).toMatchObject({ units: 49, noOwn: 2, hasSales: true });
    expect(plan.rows.filter((r) => !r.listed).map((r) => r.variant.id)).toEqual(['a-idle']);
    // Xabarsiz ochilganda jami faqat yozilgan sonlardan
    expect(buildPlan([a, b], S, {}, DAY).units).toBe(0);
    expect(buildPlan([a, b], S, { 'b-out': typed(9), 'a-idle': typed(2) }, DAY).units).toBe(11);
    expect(groupPlan(plan.rows).at(-1)!.rows.map((r) => [r.variant.id, r.qty])).toEqual([['a-slow', 15], ['a-idle', 0]]);
  });

  it("omborimda yetmaydiganlar: jo'natiladigani yoki kerakligi omborimdagidan ko'p", () => {
    expect(isShort(row({ own: 100, uzum: 0, perDay: 1 }))).toBe(false);
    expect(isShort(row({ own: 5, uzum: 0, perDay: 1 }))).toBe(true); // tavsiya 5 taga tushgan, yana kerak
    expect(isShort(row({ own: 0, uzum: 100, perDay: 1 }))).toBe(false); // jo'natish shart emas
    const more = row({ own: 40, uzum: 0, perDay: 1 }, typed(41), DAY);
    expect(isShort(more)).toBe(true);
    expect(overWarning(more, false)).toBe('Omboringizda 40 ta bor');
    expect(overWarning(row({ own: 40, uzum: 0, perDay: 1 }, typed(40), DAY), false)).toBeNull();
    const none = row({ own: 0, uzum: 0, perDay: 1 }, typed(3), DAY);
    expect([overWarning(none, false), overWarning(none, true)]).toEqual(["Omboringizda yo'q", null]);
  });

  it("kod bo'yicha SKU: shtrix-kod yoki artikul aniq mos kelsa", () => {
    const [a, b] = [variant('a', { own: 0, uzum: 0, perDay: 0 }), variant('b', { own: 0, uzum: 0, perDay: 0 })];
    Object.assign(a, { barcode: '1000267602040', code: 'PARDA-1' });
    Object.assign(b, { barcode: '1000267602064', code: 'PARDA-2', archived: true });
    const list = [product('A', [a, b])];
    expect(findByCode(list, ' 1000267602040 ')?.id).toBe('a');
    expect(findByCode(list, 'parda-1')?.id).toBe('a');
    expect([findByCode(list, '100026760'), findByCode(list, '1000267602064'), findByCode(list, '')]).toEqual([null, null, null]);
  });

  it("matnlar: qoldiq gapi, rang va 'Nega?'", () => {
    const r = row({ own: 0, uzum: 4, perDay: 1 });
    expect(leftFact(r)).toBe('4 kunga yetadi');
    expect(stockTone(r)).toBe('danger');
    expect(leftFact(row({ own: 0, uzum: 0, perDay: 1 }))).toBe('Tugagan');
    expect(leftFact(row({ own: 0, uzum: 0, incoming: 6, perDay: 1 }))).toBe('6 kunga yetadi');
    expect(leftFact(row({ own: 0, uzum: 9, perDay: 0 }))).toBe('Sotilmayapti');
    expect(explain(r, S)).toBe(
      "Oxirgi 30 kunda 30 ta sotilgan, kuniga 1 ta. 35 kunga (5 kun yo'l, 30 kun savdo) 35 ta kerak. Uzumda 4 ta bor, demak yana 31 ta kerak.",
    );
    expect(explain(row({ own: 0, uzum: 4, perDay: 1 }, typed(10), DAY), S)).toContain('Siz yozgan 10 ta bilan 14 kunga yetadi.');
  });
});
