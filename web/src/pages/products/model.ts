// "Ombor" va "Narx va foyda" sahifalarining hisob-kitobi: tepadagi tugmalar (guruhlar), holat, tartib va qator sonlari (sof funksiyalar).
import { SOON_DAYS, unitMoney, URGENT_DAYS, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';

/** Qaysi sahifa: Ombor (nechta bor, dona) yoki Narx va foyda (so'm). */
export type View = 'stock' | 'money';

export type Group = 'all' | 'out' | 'low' | 'transit' | 'loss' | 'nocost';

/**
 * Uzumda sotuvda turgani (yo'ldagisisiz). Uzumning o'z soni bo'lsa — o'sha: Hisobotlar, Ta'minot rejasi va Uzum
 * kabinetidagi bilan bir xil. Ilovadagi hisob undan bir-ikki yangilashga kechikishi mumkin (keyin tenglashtiriladi).
 */
export const onSale = (v: VariantWithStock) => Math.max(0, v.uzumReported ?? v.stock.uzum - v.transit);

/** Hammasi: omborimda, yo'lda va Uzumda. */
export const totalOf = (v: VariantWithStock) => v.stock.own + v.transit + onSale(v);

/** Do'kon Uzumga ulanmagan bo'lsa, tugash umumiy qoldiqdan hisoblanadi. */
const shelf = (v: VariantWithStock, uzum: boolean) => (uzum ? onSale(v) : totalOf(v));

/** Necha kundan keyin tugaydi: 0 — tugagan, null — sotilmayapti (prognoz yo'q). */
export function daysOf(v: VariantWithStock, uzum: boolean): number | null {
  const n = shelf(v, uzum);
  if (n <= 0) return 0;
  return v.forecast.perDay > 0 ? Math.floor(n / v.forecast.perDay) : null;
}

/** 1 dona foydasi (soliq ham ayirilgan); narx yoki tannarx yo'q — null. */
export const profitOf = (v: VariantWithStock, taxRate: number | null) => unitMoney(v.pricing, taxRate)?.profit ?? null;

export function inGroup(v: VariantWithStock, group: Group, uzum: boolean, taxRate: number | null = null): boolean {
  switch (group) {
    case 'all':
      return true;
    case 'out':
      return shelf(v, uzum) <= 0;
    case 'low': {
      if (shelf(v, uzum) <= 0) return false;
      const d = daysOf(v, uzum);
      return (d !== null && d <= SOON_DAYS) || (!uzum && v.low);
    }
    case 'transit':
      return v.transit > 0;
    case 'loss':
      return (profitOf(v, taxRate) ?? 0) < 0;
    case 'nocost':
      return v.pricing.cost === null;
  }
}

/** Tepadagi tugmalar. `uzum` — ro'yxatda Uzumga ulangan do'kon bor. */
export function groupsFor(view: View, uzum: boolean): { id: Group; label: string }[] {
  if (view === 'money') {
    return [
      { id: 'all', label: 'Hammasi' },
      { id: 'loss', label: 'Zararga sotilyapti' },
      { id: 'nocost', label: "Tannarxi yo'q" },
    ];
  }
  const list: { id: Group; label: string }[] = [
    { id: 'all', label: 'Hammasi' },
    { id: 'out', label: uzum ? 'Uzumda tugagan' : 'Tugagan' },
    { id: 'low', label: 'Tez tugaydi' },
  ];
  if (uzum) list.push({ id: 'transit', label: "Uzumga yo'lda" });
  return list;
}

export function activeVariants(p: ProductWithStock): VariantWithStock[] {
  return p.variants.filter((v) => !v.archived);
}

// ---------- Sonlar ----------

export interface Range {
  min: number;
  max: number;
}

export interface Metrics {
  own: number;
  sale: number;
  transit: number;
  cost: Range | null;
  price: Range | null;
  profit: Range | null;
}

function range(values: (number | null)[]): Range | null {
  const known = values.filter((x): x is number => x !== null);
  return known.length === 0 ? null : { min: Math.min(...known), max: Math.max(...known) };
}

const sum = (list: VariantWithStock[], pick: (v: VariantWithStock) => number) => list.reduce((n, v) => n + pick(v), 0);

export function metricsOf(variants: VariantWithStock[], taxRate: number | null = null): Metrics {
  return {
    own: sum(variants, (v) => v.stock.own),
    sale: sum(variants, onSale),
    transit: sum(variants, (v) => v.transit),
    cost: range(variants.map((v) => v.pricing.cost)),
    price: range(variants.map((v) => v.pricing.price)),
    profit: range(variants.map((v) => profitOf(v, taxRate))),
  };
}

export interface MoneyTotals {
  /** Tovar tannarxi (omborim, yo'lda va Uzumda), so'm. */
  worth: number;
  /** Qoldig'i bor, lekin tannarxi yo'q SKU'lar — `worth`ga kirmagan. */
  worthMissing: number;
  /** Oxirgi 30 kundagi foyda (saqlash va reklamasiz); birorta sotuv uchun ham ma'lum bo'lmasa — null. */
  profit: number | null;
  /** Foyda nimadan chiqqani: revenue − commission − logistics − unsplit − cost − tax = profit. */
  units: number;
  revenue: number;
  commission: number;
  logistics: number;
  /** Uzum ushlagan, lekin komissiya va logistikaga bo'linishi noma'lum summa. */
  unsplit: number;
  cost: number;
  tax: number;
  /** Sotilgan, lekin tannarxi yo'q SKU'lar — foydaga qo'shilmagan. */
  noCost: number;
  /** Tannarxi bor, lekin summasi noma'lum sotilgan dona. */
  unknownUnits: number;
}

type Parts = Pick<MoneyTotals, 'units' | 'revenue' | 'commission' | 'logistics' | 'unsplit' | 'cost' | 'tax'>;

function add(t: MoneyTotals, p: Parts) {
  for (const k of ['units', 'revenue', 'commission', 'logistics', 'unsplit', 'cost', 'tax'] as const) t[k] += p[k];
  t.profit = t.revenue - t.commission - t.logistics - t.unsplit - t.cost - t.tax;
}

/**
 * Uzumdagi sotuv — haqiqiy tushgan summadan (komissiya va logistika Uzum ushlaganicha), Hisobotlardagi bilan bir xil.
 * Uzumga ulanmagan SKU — hozirgi narx bo'yicha.
 */
export function moneyTotals(variants: VariantWithStock[], taxRate: number | null = null): MoneyTotals {
  const t: MoneyTotals = { worth: 0, worthMissing: 0, profit: null, units: 0, revenue: 0, commission: 0, logistics: 0, unsplit: 0, cost: 0, tax: 0, noCost: 0, unknownUnits: 0 };
  for (const v of variants) {
    const { pricing, forecast } = v;
    const total = totalOf(v);
    if (total > 0) {
      if (pricing.cost === null) t.worthMissing += 1;
      else t.worth += total * pricing.cost;
    }
    const { recent } = pricing;
    const sold = recent ? recent.units + recent.unknown : forecast.sold;
    if (sold <= 0) continue;
    if (pricing.cost === null) t.noCost += 1;
    else if (recent) {
      t.unknownUnits += recent.unknown;
      if (recent.units > 0) {
        const { units, revenue, commission, logistics } = recent;
        add(t, { units, revenue, commission, logistics, unsplit: revenue - recent.payout - commission - logistics, cost: pricing.cost * units, tax: Math.round((revenue * (taxRate ?? 0)) / 100) });
      }
    } else {
      const one = unitMoney(pricing, taxRate);
      if (one === null) t.unknownUnits += sold;
      else add(t, { units: sold, revenue: one.price * sold, commission: one.commission * sold, logistics: one.logistics * sold, unsplit: 0, cost: one.cost * sold, tax: one.tax * sold });
    }
  }
  return t;
}

// ---------- Tartib ----------

export type SortId = 'urgent' | 'sold' | 'own' | 'sale' | 'name' | 'profit-low' | 'profit-high';

const STOCK_SORTS: { id: SortId; label: string }[] = [
  { id: 'urgent', label: 'Avval tugayotganlari' },
  { id: 'sold', label: "Avval ko'p sotilgani" },
  { id: 'own', label: "Avval omborimda ko'pi" },
  { id: 'sale', label: "Avval Uzumda ko'pi" },
  { id: 'name', label: "Nomi bo'yicha" },
];

const MONEY_SORTS: { id: SortId; label: string }[] = [
  { id: 'profit-low', label: 'Avval foydasi kami' },
  { id: 'profit-high', label: "Avval foydasi ko'pi" },
  { id: 'sold', label: "Avval ko'p sotilgani" },
  { id: 'name', label: "Nomi bo'yicha" },
];

/** Birinchisi — odatdagi tartib. */
export const sortsFor = (view: View) => (view === 'money' ? MONEY_SORTS : STOCK_SORTS);

/** Shoshilinchlik: sotilayotgan va eng tez tugaydigani tepada; sotilmayotganlar oxirida. Kichigi — oldin. */
function urgency(variants: VariantWithStock[], uzum: boolean): [days: number, speed: number] {
  let days = Infinity;
  let speed = 0;
  for (const v of variants) {
    if (v.forecast.perDay <= 0) continue;
    const d = daysOf(v, uzum) ?? Infinity;
    if (d < days) [days, speed] = [d, v.forecast.perDay];
    else if (d === days) speed += v.forecast.perDay;
  }
  return [days, speed];
}

const collator = new Intl.Collator('uz', { sensitivity: 'base', numeric: true });

export function sortBy<T>(list: T[], sort: SortId, of: (x: T) => { name: string; variants: VariantWithStock[]; uzum: boolean }, taxRate: number | null = null): T[] {
  const rows = list.map((item) => {
    const x = of(item);
    let key: [number, number] = [0, 0];
    if (sort === 'urgent') {
      const [days, speed] = urgency(x.variants, x.uzum);
      key = [days, -speed];
    } else if (sort === 'sold') key = [-sum(x.variants, (v) => v.forecast.sold), 0];
    else if (sort === 'profit-low' || sort === 'profit-high') {
      // Foydasi noma'lum (tannarxi yo'q) — oxirida; teng bo'lsa ko'p sotilgani oldin.
      const r = metricsOf(x.variants, taxRate).profit;
      key = [r ? (sort === 'profit-low' ? r.min : -r.max) : Infinity, -sum(x.variants, (v) => v.forecast.sold)];
    } else if (sort === 'own') key = [-sum(x.variants, (v) => v.stock.own), 0];
    else if (sort === 'sale') key = [-sum(x.variants, onSale), 0];
    return { item, name: x.name, key };
  });
  // Infinity − Infinity = NaN bo'lmasligi uchun ayirish emas, solishtirish.
  const cmp = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);
  rows.sort((a, b) => (sort === 'name' ? collator.compare(a.name, b.name) : cmp(a.key[0], b.key[0]) || cmp(a.key[1], b.key[1])));
  return rows.map((r) => r.item);
}

// ---------- Holat ----------

export interface Status {
  tone: 'warn' | 'danger';
  label: string;
}

/** "Narx va foyda"da: faqat zararga sotilayotgani aytiladi. */
export function lossStatus(variants: VariantWithStock[], taxRate: number | null): Status | null {
  const n = variants.filter((v) => inGroup(v, 'loss', true, taxRate)).length;
  if (n === 0) return null;
  return { tone: 'danger', label: variants.length === 1 ? 'Zararga sotilyapti' : `${n} ta SKU zararga sotilyapti` };
}

/** Bitta SKU yoki kartochkaning holati oddiy gap bilan — faqat muammo bo'lsa. */
export function statusOf(variants: VariantWithStock[], uzum: boolean): Status | null {
  const out = variants.filter((v) => inGroup(v, 'out', uzum));
  if (variants.length > 0 && out.length === variants.length) return { tone: 'danger', label: uzum ? 'Uzumda tugagan' : 'Tugagan' };
  const low = variants.filter((v) => inGroup(v, 'low', uzum));
  const isUrgent = (v: VariantWithStock) => (daysOf(v, uzum) ?? Infinity) <= URGENT_DAYS;
  if (variants.length === 1) {
    const v = variants[0]!;
    if (!low.length) return null;
    const d = daysOf(v, uzum);
    if (d === null || d > SOON_DAYS) return { tone: 'warn', label: 'Kam qoldi' };
    return { tone: isUrgent(v) ? 'danger' : 'warn', label: d <= 0 ? 'Bugun tugaydi' : `${d} kunda tugaydi` };
  }
  const parts = [out.length ? `${out.length} ta SKU tugagan` : '', low.length ? `${low.length} ta SKU tez tugaydi` : ''].filter(Boolean);
  if (!parts.length) return null;
  return { tone: out.length || low.some(isUrgent) ? 'danger' : 'warn', label: parts.join(', ') };
}
