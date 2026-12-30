// Tovarlar tahlili: har bir tovarning ahvoli va foyda nega o'zgargani. Sof funksiyalar.
// Foyda sabablari doim aniq qo'shiladi: yig'indisi Moliyadagi ikki davr sof foydasining farqiga teng.
import { moneyView, type ChargeKind, type MoneyReport } from './money.ts';
import type { ReportSkuRow, ReturnCause } from './report.ts';

/** Tannarxi va summasi ma'lum sotuvlar yig'indisi: `gain` = revenue − fees − tax − cost. */
export interface GoodMoney {
  units: number;
  revenue: number;
  /** Komissiya va logistika birga. */
  fees: number;
  /** null — ayrim eski sotuvlarda faqat ikkalasining yig'indisi ma'lum. */
  commission: number | null;
  tax: number;
  cost: number;
  gain: number;
}

/** Bitta kartochka (hamma SKU'si bilan). */
export interface Good {
  key: string;
  shopId: string;
  name: string;
  image: string | null;
  skus: ReportSkuRow[];
  units: number;
  revenue: number;
  money: GoodMoney;
  /** Sotilganlarining bir qismi Uzumdagi tannarx bilan hisoblangan: foyda taxminiy. */
  guess: boolean;
  /** Hozir Uzumda. */
  now: number;
  /** Shu sur'atda necha kunga yetadi; sotilmagan bo'lsa — null. */
  days: number | null;
  /** Sotilgan, lekin hozir tugagan SKU'lar. */
  out: number;
  /** Uzumda turgan tovarga tikilgan pul (tannarxi ma'lumlari). */
  frozen: number;
  frozenGuess: boolean;
  issued: number;
  returned: number;
  causes: Partial<Record<ReturnCause, number>>;
}

const zero = (): GoodMoney => ({ units: 0, revenue: 0, fees: 0, commission: 0, tax: 0, cost: 0, gain: 0 });

/** SKU'larni kartochkalarga yig'adi. `days` — davr necha kun (qoldiq necha kunga yetishi uchun). */
export function goodsOf(rows: readonly ReportSkuRow[], shop: string | null, taxRate: number | null, days: number): Good[] {
  const goods = new Map<string, Good>();
  for (const s of rows) {
    if (shop !== null && s.shopId !== shop) continue;
    if (s.units <= 0 && s.now <= 0 && s.issued <= 0 && s.pricedUnits <= 0) continue;
    const key = `${s.shopId}|${s.name}`;
    let g = goods.get(key);
    if (!g) goods.set(key, (g = { key, shopId: s.shopId, name: s.name, image: null, skus: [], units: 0, revenue: 0, money: zero(), guess: false, now: 0, days: null, out: 0, frozen: 0, frozenGuess: false, issued: 0, returned: 0, causes: {} }));
    g.image ??= s.image;
    g.skus.push(s);
    g.units += s.units;
    g.revenue += s.revenue;
    g.now += s.now;
    g.issued += s.issued;
    g.returned += s.returned;
    if (s.units > 0 && s.now <= 0) g.out += 1;
    for (const [c, n] of Object.entries(s.causes) as [ReturnCause, number][]) g.causes[c] = (g.causes[c] ?? 0) + n;
    if (s.cost !== null && s.now > 0) {
      g.frozen += s.cost * s.now;
      if (s.uzumCost) g.frozenGuess = true;
    }
    if (s.cost === null || s.pricedUnits <= 0) continue;
    if (s.uzumCost) g.guess = true;
    const m = g.money;
    const tax = Math.round((s.revenue * (taxRate ?? 0)) / 100);
    m.units += s.pricedUnits;
    m.revenue += s.revenue;
    m.fees += s.revenue - s.payout;
    m.commission = m.commission === null || s.unsplit > 0 ? null : m.commission + s.commission;
    m.tax += tax;
    m.cost += s.costSum;
    m.gain += s.payout - s.costSum - tax;
  }
  for (const g of goods.values()) g.days = g.units > 0 ? Math.floor(g.now / (g.units / days)) : null;
  return [...goods.values()];
}

/** `out` — tugagan yoki tugayapti, `low` — foydasi kam, `slow` — sekin sotilyapti, `returns` — ko'p qaytarilgan, `cost` — tannarxi aniq emas. */
export type GoodState = 'out' | 'low' | 'slow' | 'returns' | 'cost' | 'fine';

/** Qoldig'i shuncha kundan kamga yetsa — tugayapti, ko'pga yetsa — sekin sotilyapti. */
export const ENDING_DAYS = 14;
export const SLOW_DAYS = 60;
/** Sotuvning shu ulushidan kami qolsa — foydasi kam. */
export const LOW_MARGIN = 0.05;
/** Qaytarish shundan ko'p bo'lsa — ko'p; kam sotilganda foiz hech narsani bildirmaydi. */
export const MANY_RETURNS = 0.2;
export const RETURNS_FROM = 10;

export const manyReturns = (g: Pick<Good, 'issued' | 'returned'>) => g.issued >= RETURNS_FROM && g.returned / g.issued > MANY_RETURNS;

/** Bitta tovar bitta guruhda. Uzumdan olingan taxminiy tannarx bilan "foydasi kam" deyilmaydi: avval tannarx tekshiriladi. */
export function goodState(g: Good): GoodState {
  if (g.units <= 0 || g.days! > SLOW_DAYS) return g.now > 0 ? 'slow' : 'fine';
  const m = g.money;
  // Sotuvning yarmidan ko'pida tannarx yo'q yoki Uzumdagisi sotuv narxidan ham katta.
  if (m.units * 2 < g.units || g.skus.some((s) => s.uzumCost && s.pricedUnits > 0 && s.costSum > s.revenue)) return 'cost';
  if (m.gain < m.revenue * LOW_MARGIN) return g.guess ? 'cost' : 'low';
  if (manyReturns(g)) return 'returns';
  const gone = g.skus.reduce((n, s) => (s.now <= 0 ? n + s.units : n), 0);
  return g.days! < ENDING_DAYS || gone > g.units * 0.3 ? 'out' : 'fine';
}

// ---------- Foyda nega o'zgardi ----------

export type ChangeId = 'units' | 'price' | 'fees' | 'cost' | 'storage' | 'ads' | 'withdrawal' | 'other' | 'own' | 'outside';

export type ChangePart =
  /** `was`, `now`: `units` da — dona, qolganlarida — 1 donaga to'g'ri kelgani. Bir davrda sotilmagan bo'lsa ham faqat `units` da. */
  | { good: Good; sum: number; was: number; now: number }
  | { kind: ChargeKind; shopId: string | null; sum: number; was: number; now: number };

export interface Change {
  id: ChangeId;
  /** Foydani qanchaga o'zgartirgan, butun so'm. */
  sum: number;
  parts: ChangePart[];
}

export interface ProfitChange {
  was: number;
  now: number;
  /** Ta'siri kattasi oldin; yig'indisi aniq `now − was`. */
  changes: Change[];
  /** Uzumda sotilgan dona, ikkala davrda. */
  units: { was: number; now: number };
}

const CHARGE_CAUSE: Record<ChargeKind, ChangeId> = { returns: 'storage', goods: 'storage', stored: 'storage', ads: 'ads', withdrawal: 'withdrawal', other: 'other' };

export function profitChange(before: MoneyReport, after: MoneyReport, shop: string | null, taxRate: number | null): ProfitChange {
  const [a, b] = [before, after].map((r) => ({ view: moneyView(r, shop, taxRate), goods: new Map(goodsOf(r.skus, shop, taxRate, 1).map((g) => [g.key, g])), charges: new Map<string, number>(), r })) as [Side, Side];
  const found = new Map<ChangeId, ChangePart[]>();
  const put = (id: ChangeId, part: ChangePart) => {
    if (part.sum === 0) return;
    const list = found.get(id);
    if (list) list.push(part);
    else found.set(id, [part]);
  };

  for (const key of new Set([...a.goods.keys(), ...b.goods.keys()])) {
    const good = (b.goods.get(key) ?? a.goods.get(key))!;
    const x = a.goods.get(key)?.money ?? zero();
    const y = b.goods.get(key)?.money ?? zero();
    if (x.units <= 0 || y.units <= 0) {
      put('units', { good, sum: y.gain - x.gain, was: x.units, now: y.units });
      continue;
    }
    // Avval faqat son o'zgarganda foyda qancha bo'lardi, qolgani — 1 donadagi o'zgarish.
    const of = (n: (m: GoodMoney) => number, sign: number) => ({ good, sum: sign * (n(y) - (y.units * n(x)) / x.units) });
    const one = (n: (m: GoodMoney) => number) => ({ was: n(x) / x.units, now: n(y) / y.units });
    put('units', { good, sum: ((y.units - x.units) * x.gain) / x.units, was: x.units, now: y.units });
    put('price', { ...of((m) => m.revenue - m.tax, 1), ...one((m) => m.revenue) });
    put('fees', { ...of((m) => m.fees, -1), ...one((m) => m.fees) });
    put('cost', { ...of((m) => m.cost, -1), ...one((m) => m.cost) });
  }

  for (const s of [a, b])
    for (const c of s.r.charges ?? []) {
      if (c.shopId === null ? shop !== null || !s.r.whole : shop !== null && c.shopId !== shop) continue;
      const key = `${c.kind}|${c.shopId ?? ''}`;
      s.charges.set(key, (s.charges.get(key) ?? 0) + c.amount);
    }
  for (const key of new Set([...a.charges.keys(), ...b.charges.keys()])) {
    const [kind, shopId] = key.split('|') as [ChargeKind, string];
    const was = a.charges.get(key) ?? 0;
    const now = b.charges.get(key) ?? 0;
    put(CHARGE_CAUSE[kind], { kind, shopId: shopId || null, sum: was - now, was, now });
  }

  const changes: Change[] = [...found].map(([id, parts]) => ({ id, sum: Math.round(parts.reduce((n, p) => n + p.sum, 0)), parts: parts.sort((p, q) => Math.abs(q.sum) - Math.abs(p.sum)) }));
  if (a.view.outside.gain !== b.view.outside.gain) changes.push({ id: 'outside', sum: b.view.outside.gain - a.view.outside.gain, parts: [] });
  if (a.view.own !== b.view.own) changes.push({ id: 'own', sum: a.view.own - b.view.own, parts: [] });
  changes.sort((p, q) => Math.abs(q.sum) - Math.abs(p.sum));
  const was = a.view.net;
  const now = b.view.net;
  // Yaxlitlash qoldig'i (bir-ikki so'm) eng katta sababga qo'shiladi.
  if (changes.length) changes[0]!.sum += now - was - changes.reduce((n, c) => n + c.sum, 0);
  return { was, now, changes: changes.filter((c) => c.sum !== 0), units: { was: a.view.units - a.view.outside.units, now: b.view.units - b.view.outside.units } };
}

interface Side {
  view: ReturnType<typeof moneyView>;
  goods: Map<string, Good>;
  charges: Map<string, number>;
  r: MoneyReport;
}
