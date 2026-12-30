// Moliya: tushum, sof foyda, Uzum haqlari va sotuvchining o'z xarajatlari bitta hisobda. Sof funksiyalar.
// Asosiy tenglik doim aniq chiqadi: tushum = tannarx + komissiya + logistika + Uzum xizmatlari + o'z xarajatlari + soliq
// + tannarxi yo'q sotuvlardan qolgani + sof foyda. Noma'lum son o'ylab topilmaydi (domain/profit.ts dagi qoida bilan bir xil).
import { addDays, isIsoDate } from './dates.ts';
import type { SaleChannel } from './types.ts';
import type { PayoutPlan } from './payouts.ts';
import { periodProfit, type UzumExpense } from './profit.ts';
import { chartBars, daysBetween, monthLength, type ReportSkuRow, type SaleLine, type SalesReport } from './report.ts';

// ---------- Buyurtmalar ----------

export const ORDER_PLACES = ['FBO', 'FBS', 'DBS'] as const;
export type OrderPlace = (typeof ORDER_PLACES)[number];
/** `unknown` — holati hali yig'ilmagan. */
export type OrderState = 'bought' | 'way' | 'cancelled' | 'returned' | 'unknown';

export interface OrderCount {
  uzumShopId: number;
  place: OrderPlace;
  state: OrderState;
  count: number;
}

/** Xaridor olgan sotuv: `amount` — komissiya va logistikadan keyin sotuvchiga tegadigani. */
export interface TakenSale {
  uzumShopId: number;
  date: string;
  title: string;
  units: number;
  amount: number;
}

// ---------- Uzum haqlari ----------

/** `returns` — olib ketilmagan qaytarishni saqlash, `goods` — tovarni saqlash, `stored` — saqlash, qaysi biri hali ma'lum emas. */
export const CHARGE_KINDS = ['returns', 'goods', 'stored', 'ads', 'withdrawal', 'other'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

/** Bir kunda bitta do'kondan bir xil sabab bilan ushlangani, jami. */
export interface ChargeDay {
  date: string;
  /** null — hamma do'kon uchun umumiy. */
  shopId: string | null;
  kind: ChargeKind;
  /** Qaytarish nakladnoyi raqami yoki (`other`) Uzum yozgan nomi. */
  ref: string | null;
  amount: number;
}

const RETURN_STORAGE = /qaytar\S*\s+saqla|saqla\S*.*qaytar|хран\S*.*возврат|возврат\S*.*хран/i;

export function chargeKind(e: Pick<UzumExpense, 'kind' | 'name'>): ChargeKind {
  if (e.kind !== 'storage') return e.kind;
  return e.name === undefined ? 'stored' : RETURN_STORAGE.test(e.name) ? 'returns' : 'goods';
}

export function chargeDays(list: readonly UzumExpense[], shopOf: (uzumShopId: number) => string | null): ChargeDay[] {
  const days = new Map<string, ChargeDay>();
  for (const e of list) {
    if (e.amount === 0) continue;
    const kind = chargeKind(e);
    const ref = kind === 'returns' ? (/\d{5,}/.exec(e.name ?? '')?.[0] ?? null) : kind === 'other' ? e.name || null : null;
    const shopId = e.uzumShopId === null ? null : shopOf(e.uzumShopId);
    const key = `${e.date}|${shopId}|${kind}|${ref}`;
    const had = days.get(key);
    if (had) had.amount += e.amount;
    else days.set(key, { date: e.date, shopId, kind, ref, amount: e.amount });
  }
  return [...days.values()].filter((d) => d.amount !== 0);
}

/** Olib ketilmagan qaytarish: qaysi nakladnoy, necha kun va oxirgi kuni qancha ushlangan. */
export interface ReturnHold {
  shopId: string | null;
  ref: string | null;
  days: number;
  perDay: number;
  amount: number;
  last: string;
}

export function returnHolds(charges: readonly ChargeDay[]): ReturnHold[] {
  const holds = new Map<string, ReturnHold>();
  for (const c of charges) {
    if (c.kind !== 'returns') continue;
    const key = `${c.shopId}|${c.ref}`;
    const h = holds.get(key) ?? { shopId: c.shopId, ref: c.ref, days: 0, perDay: 0, amount: 0, last: '' };
    h.amount += c.amount;
    if (c.amount > 0) {
      h.days += 1;
      if (c.date >= h.last) [h.last, h.perDay] = [c.date, c.amount];
    }
    holds.set(key, h);
  }
  return [...holds.values()].filter((h) => h.amount > 0).sort((a, b) => b.amount - a.amount);
}

// ---------- Sotuvchining o'z xarajatlari ----------

export const OWN_CATEGORIES = ['rent', 'packing', 'salary', 'ads', 'other'] as const;
export type OwnCategory = (typeof OWN_CATEGORIES)[number];
/** Har oy, bir marta yoki har sotilgan donaga. */
export const OWN_EVERY = ['month', 'once', 'unit'] as const;
export type OwnEvery = (typeof OWN_EVERY)[number];

export interface OwnExpense {
  id: string;
  category: OwnCategory;
  /** So'm. */
  amount: number;
  every: OwnEvery;
  /** null — hamma do'kon uchun. */
  shopId: string | null;
  /** Shu kundan; bir martalikda — o'sha kunning o'zi. */
  from: string;
  /** Shu kun ham kiradi; null — davom etyapti. */
  until: string | null;
}

export const MAX_OWN_EXPENSES = 100;
const MAX_OWN_AMOUNT = 10_000_000_000;

/** Tekshirilgan ro'yxat; birortasi noto'g'ri bo'lsa — null. */
export function parseOwnExpenses(input: unknown): OwnExpense[] | null {
  if (!Array.isArray(input) || input.length > MAX_OWN_EXPENSES) return null;
  const list: OwnExpense[] = [];
  for (const raw of input as Partial<OwnExpense>[]) {
    if (typeof raw !== 'object' || raw === null) return null;
    const { id, category, amount, every, shopId, from, until } = raw;
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || list.some((e) => e.id === id)) return null;
    if (!OWN_CATEGORIES.includes(category!) || !OWN_EVERY.includes(every!)) return null;
    if (!Number.isInteger(amount) || amount! <= 0 || amount! > MAX_OWN_AMOUNT) return null;
    if (shopId !== null && (typeof shopId !== 'string' || shopId.length > 64)) return null;
    if (!isIsoDate(from) || (until !== null && !isIsoDate(until))) return null;
    list.push({ id, category: category!, amount: amount!, every: every!, shopId, from, until });
  }
  return list;
}

/** Oylik summaning `month` boshidan shu kungacha to'g'ri keladigani: kunlar yig'indisi oylikning o'ziga aniq teng chiqadi. */
const monthPart = (amount: number, day: number, length: number) => Math.round((amount * day) / length);

/**
 * Xarajatning shu kunlarga to'g'ri keladigani. `shop` null — hamma do'kon. Hamma do'konga umumiy xarajat bitta do'kon hisobiga
 * qo'shilmaydi (qanday bo'lishni bilmaymiz), donaga yozilgani esa o'sha do'konning sotuvidan aniq chiqadi.
 */
export function ownCost(e: OwnExpense, from: string, to: string, shop: string | null, units: (shop: string | null, from: string, to: string) => number): number {
  if (e.shopId !== null && shop !== null && e.shopId !== shop) return 0;
  const a = e.from > from ? e.from : from;
  const b = e.until !== null && e.until < to ? e.until : to;
  if (e.every === 'unit') return a > b ? 0 : e.amount * units(e.shopId ?? shop, a, b);
  if (shop !== null && e.shopId === null) return 0;
  if (e.every === 'once') return e.from >= from && e.from <= to ? e.amount : 0;
  let sum = 0;
  for (let d = a; d <= b; ) {
    const month = d.slice(0, 7);
    const length = monthLength(month);
    const end = `${month}-${length}` < b ? `${month}-${length}` : b;
    sum += monthPart(e.amount, Number(end.slice(8)), length) - monthPart(e.amount, Number(d.slice(8)) - 1, length);
    d = addDays(end, 1);
  }
  return sum;
}

// ---------- Hisobot ----------

/** Uzumdan tashqari sotuv: komissiya ham, logistika ham yo'q. */
export interface OutsideSale {
  id: string;
  date: string;
  shopId: string;
  title: string;
  channel: SaleChannel;
  units: number;
  revenue: number;
  /** Hamma donasining o'sha kundagi tannarxi; noma'lum bo'lsa — null. */
  cost: number | null;
  /** Tannarxi Uzumdan olingan. */
  guess: boolean;
}

/** Do'konning kunlik sonlari, davr boshidan. */
export interface ShopDays {
  shopId: string;
  units: number[];
  revenue: number[];
  /** Tannarxi ma'lum sotuvlar: summasi va (komissiya, logistika, tannarxdan keyin) qolgani. */
  costed: number[];
  gain: number[];
}

export function shopDays(lines: readonly SaleLine[], shopOf: (sku: string) => string | undefined, from: string, to: string): ShopDays[] {
  const length = Math.max(0, daysBetween(from, to));
  const shops = new Map<string, ShopDays>();
  const zero = () => Array.from({ length }, () => 0);
  for (const l of lines) {
    if (l.date < from || l.date > to) continue;
    const shopId = shopOf(l.sku) ?? '';
    let s = shops.get(shopId);
    if (!s) shops.set(shopId, (s = { shopId, units: zero(), revenue: zero(), costed: zero(), gain: zero() }));
    const i = daysBetween(from, l.date) - 1;
    s.units[i]! += l.units;
    if (!l.sale || l.sale.revenue === null || l.sale.payout === null) continue;
    s.revenue[i]! += l.sale.revenue;
    if (l.cost == null) continue;
    s.costed[i]! += l.sale.revenue;
    s.gain[i]! += l.sale.payout - l.cost * l.units;
  }
  return [...shops.values()];
}

export interface MoneyReport {
  from: string;
  to: string;
  /** Birinchi sotuv sanasi. */
  firstDate: string | null;
  collecting: SalesReport['collecting'];
  skus: ReportSkuRow[];
  days: ShopDays[];
  /** null — Uzum haqlari bu davr uchun hali to'liq yig'ilmagan. */
  charges: ChargeDay[] | null;
  /** Solishtiriladigan davr; `sure` — ikkala davr ham to'liq, foydani solishtirsa bo'ladi. */
  previous: { from: string; to: string; days: ShopDays[]; charges: ChargeDay[] | null; sure: boolean } | null;
  orders: (Omit<OrderCount, 'uzumShopId'> & { shopId: string })[];
  taken: (Omit<TakenSale, 'uzumShopId'> & { shopId: string })[];
  /** Hamma do'konning shu yildagi sotuv summasi; hamma do'kon ko'rinmasa — null. */
  year: { from: string; to: string; revenue: number } | null;
  payouts: PayoutPlan;
  own: OwnExpense[];
  /** Uzumdan tashqari sotuvlar: shu va solishtiriladigan davrniki. */
  outside: OutsideSale[];
  /** Hisobning hamma do'koni ko'rinyapti: umumiy xarajatlar ayiriladi. */
  whole: boolean;
}

export interface MoneyView {
  revenue: number;
  units: number;
  cost: number;
  commission: number;
  logistics: number;
  /** Ayrim eski sotuvlarda komissiya va logistika faqat birga ma'lum: shunda ikkalasi `commission`da. */
  feesMerged: boolean;
  /** null — hali yig'ilmagan. */
  services: Record<ChargeKind, number> | null;
  servicesSum: number;
  /** Bitta do'kon ko'rilganda qo'shilmagan umumiy haqlar. */
  shared: number;
  own: number;
  /** Bitta do'kon ko'rilganda qo'shilmagan umumiy o'z xarajatlari. */
  ownShared: number;
  tax: number;
  net: number;
  /** Tannarxi yo'q sotuvlar: foydaga qo'shilmagan. `left` — ulardan komissiya, logistika va soliqdan keyin qolgani. */
  noCost: { skus: number; units: number; left: number };
  /** Hisobga kirgan, lekin tannarxi Uzumdan olingan dona: foyda taxminiy. */
  guessUnits: number;
  /** Shundan Uzumdan tashqari sotilgani (yuqoridagi sonlarga kirgan). `gain` — tannarx va soliqdan keyin, tannarxi ma'lumlaridan. */
  outside: { units: number; revenue: number; gain: number };
  /** Tannarxi ma'lum sotuv bor yoki sotuvning o'zi yo'q: `net`ni foyda deb ko'rsatsa bo'ladi. */
  known: boolean;
}

const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const taxOf = (sum: number, rate: number | null) => Math.round((sum * (rate ?? 0)) / 100);

/** Kunlik sonlardan `from`–`to` oralig'idagi yig'indi. */
function sumDays(days: readonly ShopDays[], start: string, key: 'units' | 'revenue' | 'costed' | 'gain', shop: string | null, from: string, to: string): number {
  const a = Math.max(0, daysBetween(start, from) - 1);
  const b = daysBetween(start, to);
  return days.reduce((n, s) => (shop === null || s.shopId === shop ? n + total(s[key].slice(a, b)) : n), 0);
}

const inShop = (shop: string | null, whole: boolean) => (c: { shopId: string | null }) => (c.shopId === null ? shop === null && whole : shop === null || c.shopId === shop);

/** Shu kunlardagi Uzumdan tashqari sotuvlar. */
export const outsideIn = (r: Pick<MoneyReport, 'outside'>, shop: string | null, from: string, to: string): OutsideSale[] =>
  r.outside.filter((s) => s.date >= from && s.date <= to && (shop === null || s.shopId === shop));

function ownSum(r: Pick<MoneyReport, 'whole' | 'outside'>, own: readonly OwnExpense[], days: readonly ShopDays[], start: string, from: string, to: string, shop: string | null): number {
  const units = (s: string | null, a: string, b: string) => sumDays(days, start, 'units', s, a, b) + total(outsideIn(r, s, a, b).map((x) => x.units));
  return own.reduce((n, e) => (shop === null && e.shopId === null && !r.whole && e.every !== 'unit' ? n : n + ownCost(e, from, to, shop, units)), 0);
}

/** Bitta xarajatning shu davrdagi summasi (ro'yxatda ko'rsatish va yozilayotganini oldindan ko'rish uchun). */
export const ownIn = (r: MoneyReport, e: OwnExpense, shop: string | null): number => ownSum(r, [e], r.days, r.from, r.from, r.to, shop);

export function moneyView(r: MoneyReport, shop: string | null, taxRate: number | null, own: readonly OwnExpense[] = r.own): MoneyView {
  const skus = shop === null ? r.skus : r.skus.filter((s) => s.shopId === shop);
  const p = periodProfit({ skus, expenses: null }, taxRate);
  let revenue = 0;
  let units = 0;
  let fees = 0;
  let commission = 0;
  let tax = 0;
  let left = 0;
  let feesMerged = false;
  for (const s of skus) {
    units += s.units;
    if (s.pricedUnits <= 0) continue;
    const t = taxOf(s.revenue, taxRate);
    revenue += s.revenue;
    fees += s.revenue - s.payout;
    commission += s.commission;
    tax += t;
    if (s.unsplit > 0) feesMerged = true;
    if (s.cost === null) left += s.payout - t;
  }
  const outside = { units: 0, revenue: 0, gain: 0 };
  const bare = { skus: 0, units: 0 };
  let cost = 0;
  let guessUnits = 0;
  const sales = outsideIn(r, shop, r.from, r.to);
  for (const s of sales) {
    const t = taxOf(s.revenue, taxRate);
    outside.units += s.units;
    outside.revenue += s.revenue;
    tax += t;
    if (s.cost === null) {
      left += s.revenue - t;
      bare.skus += 1;
      bare.units += s.units;
      continue;
    }
    cost += s.cost;
    outside.gain += s.revenue - s.cost - t;
    if (s.guess) guessUnits += s.units;
  }
  revenue += outside.revenue;
  units += outside.units;
  let services: MoneyView['services'] = null;
  let shared = 0;
  if (r.charges) {
    services = { returns: 0, goods: 0, stored: 0, ads: 0, withdrawal: 0, other: 0 };
    const mine = inShop(shop, r.whole);
    for (const c of r.charges) {
      if (mine(c)) services[c.kind] += c.amount;
      else if (c.shopId === null) shared += c.amount;
    }
  }
  const servicesSum = services ? total(Object.values(services)) : 0;
  const ownTotal = ownSum(r, own, r.days, r.from, r.from, r.to, shop);
  const ownShared = shop === null && r.whole ? 0 : own.reduce((n, e) => (e.shopId === null && e.every !== 'unit' ? n + ownCost(e, r.from, r.to, null, () => 0) : n), 0);
  return {
    revenue,
    units,
    cost: p.cost + cost,
    commission: feesMerged ? fees : commission,
    logistics: feesMerged ? 0 : fees - commission,
    feesMerged,
    services,
    servicesSum,
    shared,
    own: ownTotal,
    ownShared,
    tax,
    net: p.net + outside.gain - servicesSum - ownTotal,
    noCost: { skus: p.noCostSkus + bare.skus, units: p.noCostUnits + bare.units, left },
    guessUnits: p.uzumCostUnits + guessUnits,
    outside,
    known: p.units > 0 || sales.some((s) => s.cost !== null) || revenue === 0,
  };
}

/** Shu kunlardagi tushum va sof foyda (grafik uchun). */
export function moneyBetween(r: MoneyReport, shop: string | null, taxRate: number | null, from: string, to: string): { revenue: number; net: number } {
  const mine = inShop(shop, r.whole);
  const of = (key: 'revenue' | 'costed' | 'gain') => sumDays(r.days, r.from, key, shop, from, to);
  const charges = (r.charges ?? []).reduce((n, c) => (c.date >= from && c.date <= to && mine(c) ? n + c.amount : n), 0);
  let [revenue, costed, gain] = [of('revenue'), of('costed'), of('gain')];
  for (const s of outsideIn(r, shop, from, to)) {
    revenue += s.revenue;
    if (s.cost === null) continue;
    costed += s.revenue;
    gain += s.revenue - s.cost;
  }
  return { revenue, net: gain - taxOf(costed, taxRate) - charges - ownSum(r, r.own, r.days, r.from, from, to, shop) };
}

export function moneyBars(r: MoneyReport, shop: string | null, taxRate: number | null) {
  return chartBars(r.from, Array.from({ length: Math.max(0, daysBetween(r.from, r.to)) }, () => 0)).map(({ from, to }) => ({ from, to, ...moneyBetween(r, shop, taxRate, from, to) }));
}

/** Oldingi davr; `net` null — to'liq solishtirib bo'lmaydi. */
export function moneyBefore(r: MoneyReport, shop: string | null, taxRate: number | null): { revenue: number; net: number | null } | null {
  const p = r.previous;
  if (!p) return null;
  const now = { ...r, from: p.from, to: p.to, days: p.days, charges: p.charges };
  const { revenue, net } = moneyBetween(now, shop, taxRate, p.from, p.to);
  return revenue > 0 ? { revenue, net: p.sure ? net : null } : null;
}

// ---------- Balans ----------

/** Uzumda turgan pul: hali o'tkazilmagan to'lovlar (yechish haqi ayirilmagan) va yo'ldagi buyurtmalar. */
export function balanceOf(plan: PayoutPlan, today: string) {
  const coming = plan.payouts.filter((p) => p.date >= today && !p.exact);
  return { coming, sum: coming.reduce((n, p) => n + p.net + p.fee, 0) + plan.waiting.sum };
}

// ---------- YATT limiti ----------

/** Yillik aylanma shundan oshsa, YATT umumiy soliq tartibiga (QQS) o'tadi: BHM (412 000 so'm, 2026-yil 1-iyundan) × 12 000. */
export const YATT_LIMIT = 12_000 * 412_000;

/** Shu yilgi savdo limitning necha foizi va shu sur'atda qaysi kuni tugashi (yil ichida tugamasa — null). */
export function yattUse(year: { from: string; to: string; revenue: number }): { share: number; left: number; ends: string | null } {
  const passed = daysBetween(year.from, year.to);
  const days = year.revenue > 0 ? Math.ceil((YATT_LIMIT * passed) / year.revenue) : Infinity;
  const ends = days <= 366 ? addDays(year.from, days - 1) : null;
  return { share: year.revenue / YATT_LIMIT, left: Math.max(0, YATT_LIMIT - year.revenue), ends: ends?.slice(0, 4) === year.from.slice(0, 4) ? ends : null };
}

// ---------- Operatsiyalar ----------

export type MoneyOp = { date: string; shopId: string | null; amount: number } & (
  | { kind: 'sale'; title: string; units: number }
  | { kind: 'outside'; title: string; units: number; channel: SaleChannel }
  | { kind: 'charge'; charge: ChargeKind; ref: string | null }
  | { kind: 'payout'; from: string; to: string; exact: boolean }
  | { kind: 'own'; category: OwnCategory }
);

/** Pul harakatlari, yangisi tepada. Balansdan chiqqan pul (to'lov ham) — manfiy. */
export function moneyOps(r: MoneyReport, shop: string | null, today: string): MoneyOp[] {
  const mine = inShop(shop, r.whole);
  const list: MoneyOp[] = [
    ...r.payouts.payouts.flatMap((p): MoneyOp[] => (shop === null && p.date < today && p.date >= r.from && p.date <= r.to ? [{ kind: 'payout', date: p.date, shopId: null, amount: -p.net, from: p.from, to: p.to, exact: p.exact }] : [])),
    ...(r.charges ?? []).filter(mine).map((c): MoneyOp => ({ kind: 'charge', date: c.date, shopId: c.shopId, amount: -c.amount, charge: c.kind, ref: c.ref })),
    ...r.own.flatMap((e): MoneyOp[] => (e.every === 'once' && mine(e) && e.from >= r.from && e.from <= r.to ? [{ kind: 'own', date: e.from, shopId: e.shopId, amount: -e.amount, category: e.category }] : [])),
    ...outsideIn(r, shop, r.from, r.to).map((s): MoneyOp => ({ kind: 'outside', date: s.date, shopId: s.shopId, amount: s.revenue, title: s.title, units: s.units, channel: s.channel })),
    ...r.taken.filter(mine).map((t): MoneyOp => ({ kind: 'sale', date: t.date, shopId: t.shopId, amount: t.amount, title: t.title, units: t.units })),
  ];
  return list.sort((a, b) => b.date.localeCompare(a.date));
}
