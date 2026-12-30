import { describe, expect, it } from 'vitest';
import { balanceOf, chargeDays, chargeKind, moneyBars, moneyBefore, moneyBetween, moneyOps, moneyView, ownCost, parseOwnExpenses, returnHolds, shopDays, YATT_LIMIT, yattUse, type MoneyReport, type OutsideSale, type OwnExpense } from './money.ts';
import type { UzumExpense } from './profit.ts';
import { emptySales, periodReport, type SaleLine } from './report.ts';

const HOLD = '6006773999 - sonli yukxat boʻyicha yigʻilgan qaytarishni saqlash xizmatlari uchun toʻlov';
const expense = (id: number, date: string, amount: number, p: Partial<UzumExpense> = {}): UzumExpense => ({ id, sellerId: 1, uzumShopId: 7, date, kind: 'storage', amount, name: 'Saqlash xizmatlari uchun toʻlov', ...p });
const own = (p: Partial<OwnExpense>): OwnExpense => ({ id: 'x', category: 'rent', amount: 600_000, every: 'month', shopId: null, from: '2026-12-01', until: null, ...p });
const none = () => 0;

describe('Pullik saqlash ikki xil', () => {
  it("Uzum yozgan nomidan ajratiladi, nomi yig'ilmagani alohida", () => {
    expect(chargeKind({ kind: 'storage', name: HOLD })).toBe('returns');
    expect(chargeKind({ kind: 'storage', name: `[Kompensatsiya] ${HOLD}` })).toBe('returns');
    expect(chargeKind({ kind: 'storage', name: 'Услуги хранения собранного возврата по накладной 6006773999' })).toBe('returns');
    expect(chargeKind({ kind: 'storage', name: 'Saqlash xizmatlari uchun toʻlov' })).toBe('goods');
    expect(chargeKind({ kind: 'storage' })).toBe('stored');
    expect(chargeKind({ kind: 'ads', name: HOLD })).toBe('ads');
  });

  it("qaytarish: necha kun va kuniga qancha, qaytarilgan puli ayiriladi", () => {
    const days = chargeDays([expense(1, '2026-12-01', 66_500, { name: HOLD }), expense(2, '2026-12-02', 66_500, { name: HOLD }), expense(3, '2026-12-02', -6_500, { name: HOLD }), expense(4, '2026-12-02', 900), expense(5, '2026-12-03', 0, { name: HOLD })], () => 'A');
    expect(days).toHaveLength(3);
    expect(returnHolds(days)).toEqual([{ shopId: 'A', ref: '6006773999', days: 2, perDay: 60_000, amount: 126_500, last: '2026-12-02' }]);
  });
});

describe("O'z xarajatlari", () => {
  it("oylik summa kunlarga bo'linadi va oy yig'indisi aniq chiqadi", () => {
    expect(ownCost(own({}), '2026-12-01', '2026-12-31', null, none)).toBe(600_000);
    let sum = 0;
    for (let d = 1; d <= 31; d++) sum += ownCost(own({ amount: 1_000_003 }), `2026-12-${String(d).padStart(2, '0')}`, `2026-12-${String(d).padStart(2, '0')}`, null, none);
    expect(sum).toBe(1_000_003);
    expect(ownCost(own({ from: '2026-01-01' }), '2026-01-01', '2026-12-31', null, none)).toBe(7_200_000);
    expect(ownCost(own({ from: '2026-01-01', until: '2026-11-30' }), '2026-12-01', '2026-12-31', null, none)).toBe(0);
  });
  it("umumiysi bitta do'kon hisobiga qo'shilmaydi, donaga yozilgani sotuvga qarab", () => {
    expect(ownCost(own({}), '2026-12-01', '2026-12-31', 'A', none)).toBe(0);
    expect(ownCost(own({ shopId: 'B' }), '2026-12-01', '2026-12-31', 'A', none)).toBe(0);
    expect(ownCost(own({ every: 'unit', amount: 1_000 }), '2026-12-01', '2026-12-31', 'A', (s) => (s === 'A' ? 5 : 100))).toBe(5_000);
    expect(ownCost(own({ every: 'once', from: '2026-12-29' }), '2026-12-01', '2026-12-28', null, none)).toBe(0);
  });
  it("noto'g'ri yozuv butun ro'yxatni rad etadi", () => {
    expect(parseOwnExpenses([own({})])).toEqual([own({})]);
    for (const bad of [{ amount: 0 }, { amount: 1.5 }, { every: 'week' }, { category: '<b>' }, { from: '2026-13-01' }, { id: 'a b' }]) expect(parseOwnExpenses([{ ...own({}), ...bad }])).toBeNull();
    expect(parseOwnExpenses([own({}), own({})])).toBeNull();
    expect(parseOwnExpenses('x')).toBeNull();
  });
});

function report(): MoneyReport {
  const sale = (sku: string, date: string, units: number, price: number, cost: number | null): SaleLine => ({
    sku, date, units, manual: false, cost,
    sale: { net: units, issued: units, returned: 0, revenue: price * units, payout: price * units - 25 * units, commission: 20 * units, logistics: 5 * units },
  });
  const lines = [sale('a1', '2026-12-01', 2, 100, 40), sale('a1', '2026-12-03', 1, 100, 40), sale('b1', '2026-12-02', 3, 200, 90), sale('b2', '2026-12-02', 1, 333, null), sale('a1', '2026-11-02', 1, 100, 40)];
  const shopOf = (s: string) => (s[0] === 'a' ? 'A' : 'B');
  const r = periodReport(lines, { from: '2026-12-01', to: '2026-12-31' }, '2026-12-10');
  const cost: Record<string, number | null> = { a1: 40, b1: 90, b2: null };
  const charges = [expense(1, '2026-12-01', 10), expense(2, '2026-12-02', 7, { uzumShopId: 8, kind: 'ads' }), expense(3, '2026-12-03', 4, { uzumShopId: null, kind: 'withdrawal' })];
  return {
    from: r.from, to: r.to, firstDate: r.firstDate, collecting: null,
    skus: r.skus.map((s) => ({ ...emptySales(), ...s, shopId: shopOf(s.sku), name: s.sku, attributes: [], code: null, now: 0, image: null, cost: cost[s.sku]!, uzumCost: s.sku === 'b1' })),
    days: shopDays(lines, shopOf, r.from, r.to),
    charges: chargeDays(charges, (id) => (id === 7 ? 'A' : 'B')),
    previous: { from: '2026-11-01', to: '2026-11-10', days: shopDays(lines, shopOf, '2026-11-01', '2026-11-10'), charges: [], sure: true },
    orders: [], taken: [{ shopId: 'A', date: '2026-12-03', title: 'Parda', units: 1, amount: 75 }], year: null,
    payouts: { schedule: 'week', source: 'default', payouts: [], waiting: { sum: 50, units: 1 }, ready: true },
    own: [own({ amount: 3_100 }), own({ id: 'u', every: 'unit', amount: 2, category: 'packing' })],
    outside: [],
    whole: true,
  };
}

describe("Moliya hisobi", () => {
  const r = report();
  const sumUp = (v: ReturnType<typeof moneyView>) => v.cost + v.commission + v.logistics + v.servicesSum + v.own + v.tax + v.noCost.left + v.net;

  it("hamma qism qo'shilsa tushum chiqadi: hamma do'kon ham, har biri ham", () => {
    for (const shop of [null, 'A', 'B']) for (const tax of [null, 1, 4]) {
      const v = moneyView(r, shop, tax);
      expect(sumUp(v)).toBe(v.revenue);
    }
    const v = moneyView(r, null, null);
    expect(v).toMatchObject({ revenue: 1233, units: 7, cost: 390, commission: 140, logistics: 35, servicesSum: 21, own: 1000 + 14, shared: 0, ownShared: 0, guessUnits: 3, noCost: { skus: 1, units: 1, left: 308 } });
    // Tannarxi yo'q sotuvdan qolgani foydaga qo'shilmaydi
    expect(v.net).toBe(1233 - 390 - 175 - 21 - 1014 - 308);
  });

  it("bitta do'konda umumiy haqlar qo'shilmaydi, lekin aytiladi", () => {
    expect(moneyView(r, 'A', null)).toMatchObject({ revenue: 300, servicesSum: 10, shared: 4, own: 6, ownShared: 1000 });
    expect(moneyView({ ...r, whole: false }, null, null)).toMatchObject({ servicesSum: 17, shared: 4, own: 14, ownShared: 1000 });
  });

  it("grafik ustunlari yig'indisi kartadagi son bilan bir xil", () => {
    const bars = moneyBars(r, null, null);
    const v = moneyView(r, null, null);
    expect(bars).toHaveLength(10);
    expect(bars.reduce((n, b) => n + b.revenue, 0)).toBe(v.revenue);
    expect(bars.reduce((n, b) => n + b.net, 0)).toBe(v.net);
  });

  it("oldingi davr: to'liq bo'lmasa foyda solishtirilmaydi", () => {
    expect(moneyBefore(r, null, null)).toEqual({ revenue: 100, net: 35 - 2 * 0 });
    expect(moneyBefore(r, 'B', null)).toBeNull();
    expect(moneyBefore({ ...r, previous: { ...r.previous!, sure: false } }, null, null)!.net).toBeNull();
  });

  it("haqlar yig'ilmagan bo'lsa 0 emas, null", () => {
    expect(moneyView({ ...r, charges: null }, null, null).services).toBeNull();
  });

  it('operatsiyalar yangisidan eskisiga, haqlar manfiy', () => {
    const ops = moneyOps(r, null, '2026-12-10');
    expect(ops.map((o) => [o.date, o.kind, o.amount])).toEqual([['2026-12-03', 'charge', -4], ['2026-12-03', 'sale', 75], ['2026-12-02', 'charge', -7], ['2026-12-01', 'charge', -10]]);
    expect(moneyOps(r, 'B', '2026-12-10')).toHaveLength(1);
  });

  it("balans — hali o'tmagan to'lovlar va yo'ldagi buyurtmalar", () => {
    const pay = (date: string, net: number, exact = false) => ({ from: '', to: '', due: date, date, sales: 0, units: 0, charges: null, fee: 1, net, exact, open: false });
    expect(balanceOf({ ...r.payouts, payouts: [pay('2026-12-07', 900), pay('2026-12-10', 100), pay('2026-12-10', 30, true), pay('2026-12-21', 10)] }, '2026-12-10').sum).toBe(101 + 11 + 50);
  });

  it("Uzumdan tashqari sotuv tushum va foydaga qo'shiladi, tenglik buzilmaydi", () => {
    const sale = (p: Partial<OutsideSale>): OutsideSale => ({ id: 'x', date: '2026-12-02', shopId: 'A', title: 'Parda', channel: 'instagram', units: 2, revenue: 500, cost: 180, guess: false, ...p });
    const more = { ...r, outside: [sale({}), sale({ shopId: 'B', units: 1, revenue: 70, cost: null }), sale({ date: '2026-11-05', revenue: 1_000 })] };
    for (const shop of [null, 'A', 'B']) for (const tax of [null, 1, 4]) expect(sumUp(moneyView(more, shop, tax))).toBe(moneyView(more, shop, tax).revenue);
    const [was, now] = [moneyView(r, 'A', null), moneyView(more, 'A', null)];
    // Donaga yozilgan xarajat (2 so'mdan) tashqi sotuvga ham tegishli.
    expect([now.revenue - was.revenue, now.units - was.units, now.net - was.net]).toEqual([500, 2, 500 - 180 - 4]);
    expect([now.commission, now.logistics]).toEqual([was.commission, was.logistics]);
    expect(now.outside).toEqual({ units: 2, revenue: 500, gain: 320 });
    const b = moneyView(more, 'B', null);
    expect(b.noCost).toMatchObject({ units: moneyView(r, 'B', null).noCost.units + 1, left: moneyView(r, 'B', null).noCost.left + 70 });
    expect(moneyBetween(more, null, null, r.from, r.to)).toEqual({ revenue: moneyView(more, null, null).revenue, net: moneyView(more, null, null).net });
    expect(moneyBars(more, null, null).reduce((n, x) => n + x.revenue, 0)).toBe(moneyView(more, null, null).revenue);
    // Oldingi davr sotuvi faqat solishtirishda.
    expect(moneyBefore(more, null, null)!.revenue - moneyBefore(r, null, null)!.revenue).toBe(1_000);
    expect(moneyOps(more, 'A', '2026-12-10').filter((o) => o.kind === 'outside')).toMatchObject([{ amount: 500, channel: 'instagram' }]);
  });

  it('YATT limiti', () => {
    expect(YATT_LIMIT).toBe(4_944_000_000);
    expect(yattUse({ from: '2026-01-01', to: '2026-12-29', revenue: 500_000_000 }).ends).toBeNull();
    expect(yattUse({ from: '2026-01-01', to: '2026-06-30', revenue: YATT_LIMIT / 2 }).ends).toBe('2026-12-28');
    expect(yattUse({ from: '2026-01-01', to: '2026-12-29', revenue: 0 })).toMatchObject({ share: 0, ends: null });
  });
});
