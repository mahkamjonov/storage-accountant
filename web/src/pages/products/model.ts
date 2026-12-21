// Mahsulotlar jadvalining hisob-kitobi: ko'rinishlar, toifalar, ustunlar va qator ko'rsatkichlari (sof funksiyalar).
import {
  MAIN_WAREHOUSE_ID,
  SOON_DAYS,
  URGENT_DAYS,
  type ProductWithStock,
  type VariantWithStock,
  type Warehouse,
} from '../../../../domain/index.ts';
import { num } from '../../format.ts';

/** Jadval ko'rinishi: qoldiq (dona) yoki narx va foyda (so'm). */
export type View = 'stock' | 'money';

/** "Barcha omborlar" yoki bitta ombor id'si. */
export type Scope = 'all' | string;

export type Category = 'all' | 'low' | 'out' | 'transit' | 'nocost';

export const ALL: Scope = 'all';

/** Qoldig'i bor va sotuv sur'atida SOON_DAYS kun ichida tugaydi. */
export const isSoon = (v: VariantWithStock) =>
  v.stock.total > 0 && v.forecast.daysLeft !== null && v.forecast.daysLeft <= SOON_DAYS;

/** SKU qaysi toifaga tushadi. "Tugayapti" — chegaradan kam qolgan yoki sotuv sur'atida 2 haftada tugaydi. */
export const MATCH: Record<Exclude<Category, 'all'>, (v: VariantWithStock) => boolean> = {
  low: (v) => v.stock.total > 0 && (v.low || isSoon(v)),
  out: (v) => v.stock.total === 0,
  transit: (v) => v.transit > 0,
  nocost: (v) => v.pricing.cost === null,
};

export const CATEGORY_LABEL: Record<Category, string> = {
  all: 'Barchasi',
  low: 'Tugayapti',
  out: 'Qolmagan',
  transit: 'Yetkazishda',
  nocost: 'Tannarxsiz',
};

export function categoriesFor(view: View, transit: boolean): Category[] {
  if (view === 'money') return ['all', 'nocost'];
  return transit ? ['all', 'low', 'out', 'transit'] : ['all', 'low', 'out'];
}

export function variantsIn(p: ProductWithStock, category: Category): VariantWithStock[] {
  const active = p.variants.filter((v) => !v.archived);
  return category === 'all' ? active : active.filter(MATCH[category]);
}

// ---------- Omborlar ----------

/** Shu SKU yoki kartochkaning tanlangan ombordagi (yoki barcha omborlarimdagi) soni. */
export function ownIn(x: { stock: { own: number }; warehouses: Record<string, number> }, scope: Scope): number {
  return scope === ALL ? x.stock.own : (x.warehouses[scope] ?? 0);
}

export function warehouseName(list: Warehouse[], id: string): string {
  return list.find((w) => w.id === id)?.name ?? (id === MAIN_WAREHOUSE_ID ? 'Asosiy ombor' : 'Boshqa ombor');
}

// ---------- Ko'rsatkichlar ----------

export interface Range {
  min: number;
  max: number;
}

export interface Metrics {
  own: number;
  transit: number;
  sale: number;
  cost: Range | null;
  price: Range | null;
  profit: Range | null;
  /** Qoldiq qiymati (omborlarim + Uzum) tannarx bo'yicha; tannarxi bor SKU'lar bo'yicha. */
  value: number | null;
  /** Qoldig'i bor, lekin tannarxi yo'q SKU'lar. */
  noCost: number;
}

function range(values: (number | null)[]): Range | null {
  const known = values.filter((x): x is number => x !== null);
  if (known.length === 0) return null;
  return { min: Math.min(...known), max: Math.max(...known) };
}

export function metricsOf(variants: VariantWithStock[], scope: Scope): Metrics {
  let own = 0;
  let transit = 0;
  let sale = 0;
  let value: number | null = null;
  let noCost = 0;
  for (const v of variants) {
    own += ownIn(v, scope);
    transit += v.transit;
    sale += v.stock.uzum - v.transit;
    if (v.stock.total > 0) {
      if (v.pricing.cost === null) noCost += 1;
      else value = (value ?? 0) + v.stock.total * v.pricing.cost;
    }
  }
  return {
    own,
    transit,
    sale,
    cost: range(variants.map((v) => v.pricing.cost)),
    price: range(variants.map((v) => v.pricing.price)),
    profit: range(variants.map((v) => v.pricing.unitProfit)),
    value,
    noCost,
  };
}

// ---------- Ustunlar va saralash ----------

export type ColKey = 'own' | 'transit' | 'sale' | 'cost' | 'price' | 'profit' | 'value';
export type SortKey = 'name' | ColKey;

export interface Column {
  key: ColKey;
  /** Jadval sarlavhasi. */
  head: string;
  /** Tor ekrandagi yorliq. */
  short: string;
  /** Saralash tugmasining to'liq nomi (ekran o'quvchi uchun). */
  full: string;
  /** Ustunlar guruhi (sarlavha ustida bitta yozuv). */
  group?: 'uzum' | 'unit';
  title?: string;
}

export const GROUP_LABEL = { uzum: 'Uzum omborida', unit: "Bir dona, so'm" } as const;

export function columnsFor(view: View, opts: { transit: boolean; ownLabel: string }): Column[] {
  if (view === 'money') {
    return [
      { key: 'cost', head: 'Tannarx', short: 'Tannarx', full: 'Tannarx', group: 'unit', title: 'Bitta dona sizga necha so\'mga tushadi' },
      { key: 'price', head: 'Narx', short: 'Narx', full: 'Sotuv narxi', group: 'unit', title: "Sotuv narxi: o'zingiz kiritgan yoki Uzumdagi" },
      { key: 'profit', head: 'Foyda', short: 'Foyda', full: 'Bir donadan foyda', group: 'unit', title: 'Narx − Uzum komissiyasi (ma\'lum bo\'lsa) − tannarx' },
      { key: 'value', head: 'Qoldiq qiymati', short: 'Qiymati', full: 'Qoldiq qiymati', title: "Omborlarim va Uzumdagi qoldiq × tannarx, so'm" },
    ];
  }
  const cols: Column[] = [{ key: 'own', head: opts.ownLabel, short: 'Omborda', full: opts.ownLabel }];
  if (opts.transit) {
    cols.push({ key: 'transit', head: "Yo'lda", short: "Yo'lda", full: "Uzumga yo'lda", group: 'uzum' });
    cols.push({ key: 'sale', head: 'Sotuvda', short: 'Uzumda', full: 'Uzumda sotuvda', group: 'uzum' });
  } else {
    cols.push({ key: 'sale', head: 'Uzumda', short: 'Uzumda', full: 'Uzumda' });
  }
  return cols;
}

export interface Sort {
  key: SortKey;
  dir: 'desc' | 'asc';
}

export function sortValue(m: Metrics, key: ColKey): number | null {
  switch (key) {
    case 'own':
    case 'transit':
    case 'sale':
      return m[key];
    case 'cost':
    case 'price':
    case 'profit':
      return m[key]?.min ?? null;
    case 'value':
      return m.value;
  }
}

const collator = new Intl.Collator('uz', { sensitivity: 'base', numeric: true });

/** Saralash: noma'lum qiymatlar (narxsiz) har doim oxirida. */
export function sortRows<T>(list: T[], sort: Sort | null, nameOf: (x: T) => string, metrics: (x: T) => Metrics): T[] {
  if (!sort) return list;
  const sign = sort.dir === 'desc' ? -1 : 1;
  const key = sort.key;
  return [...list].sort((a, b) => {
    if (key === 'name') return sign * collator.compare(nameOf(a), nameOf(b));
    const va = sortValue(metrics(a), key);
    const vb = sortValue(metrics(b), key);
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    return sign * (va - vb);
  });
}

// ---------- Holat ----------

export type Tone = 'ok' | 'warn' | 'danger';
export interface Status {
  tone: Tone;
  label: string;
  title?: string;
}

/** "~6 kun", "2 oy". */
export function daysLabel(d: number): string {
  if (d <= 0) return 'bugun';
  if (d >= 60) return `${Math.round(d / 30)} oy`;
  return `${d} kun`;
}

/** Kunlik sotuv: "0,4/kun". */
export function perDayLabel(n: number): string {
  if (n > 0 && n < 0.1) return '<0,1/kun';
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${num(v)}/kun`;
}

function soonStatus(v: VariantWithStock): Status {
  const d = v.forecast.daysLeft!;
  return {
    tone: d <= URGENT_DAYS ? 'danger' : 'warn',
    label: d <= 0 ? 'Bugun tugaydi' : `~${daysLabel(d)}ga yetadi`,
    title: `Oxirgi ${v.forecast.days} kunda ${num(v.forecast.sold)} ta sotilgan (${perDayLabel(v.forecast.perDay)}) — qoldiq taxminan ${daysLabel(d)}ga yetadi`,
  };
}

/**
 * SKU yoki kartochkaning holati — faqat muammo bo'lsa. Bitta SKU'da: qancha kunga yetishi (sotuv sur'atida) yoki "Tugayapti";
 * kartochkada — nechta SKU muammoli ekani.
 */
export function statusOf(variants: VariantWithStock[]): Status | null {
  const active = variants.filter((v) => !v.archived);
  const out = active.filter(MATCH.out).length;
  const low = active.filter(MATCH.low);
  if (active.length > 0 && out === active.length) return { tone: 'danger', label: 'Qolmagan' };
  if (active.length === 1) {
    const v = active[0]!;
    if (isSoon(v)) return soonStatus(v);
    return low.length ? { tone: 'warn', label: 'Tugayapti', title: "Qoldiq siz belgilagan chegaradan kam" } : null;
  }
  if (out) return { tone: 'danger', label: `${out} ta qolmagan` };
  if (low.length) {
    const urgent = low.some((v) => v.forecast.daysLeft !== null && v.forecast.daysLeft <= URGENT_DAYS);
    return { tone: urgent ? 'danger' : 'warn', label: `${low.length} ta tugayapti` };
  }
  return null;
}
