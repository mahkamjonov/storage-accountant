// "Ombor" va "Haqiqiy tannarx" sahifalarining hisob-kitobi: tepadagi tugmalar (guruhlar), holat, tartib va qator sonlari (sof funksiyalar).
import { tr } from '../../../../domain/i18n.ts';
import { daysFor, onSale, SOON_DAYS, unitMoney, URGENT_DAYS, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';

/** Qaysi sahifa: Ombor (nechta bor, dona) yoki Haqiqiy tannarx (so'm). */
export type View = 'stock' | 'money';

export type Group = 'all' | 'out' | 'low' | 'transit' | 'loss' | 'guess' | 'nocost';

export { onSale };

/** Hammasi: omborimda, yo'lda va Uzumda. Yo'ldagisi — nakladnoylardagi haqiqiy son (`incoming`), Ta'minlashlardagi bilan bir xil. */
export const totalOf = (v: VariantWithStock) => v.stock.own + v.incoming + onSale(v);

/** Do'kon Uzumga ulanmagan bo'lsa, tugash umumiy qoldiqdan hisoblanadi. */
const shelf = (v: VariantWithStock, uzum: boolean) => (uzum ? onSale(v) : totalOf(v));

/** Necha kundan keyin tugaydi: 0 — tugagan, null — sotilmayapti (prognoz yo'q). */
export function daysOf(v: VariantWithStock, uzum: boolean): number | null {
  const n = shelf(v, uzum);
  if (n <= 0) return 0;
  return daysFor(n, v.forecast);
}

/** 1 dona foydasi (soliq ham ayirilgan); narx yoki tannarx yo'q — null. */
export const profitOf = (v: VariantWithStock, taxRate: number | null) => unitMoney(v.pricing, taxRate)?.profit ?? null;

/** Tannarxi Uzumdan olingan: xato bo'lishi mumkin, shuning uchun foyda ham, zarar ham taxmin. */
export const isGuess = (v: VariantWithStock) => v.pricing.costSource === 'uzum';

/** Foyda faqat sotuvchining o'z tannarxi bo'yicha. Taxminiy tannarxda — null: tartib ham, "zarar" ham unga tayanmaydi. */
export const sureProfitOf = (v: VariantWithStock, taxRate: number | null) => (isGuess(v) ? null : profitOf(v, taxRate));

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
      return v.incoming > 0;
    case 'loss':
      return (sureProfitOf(v, taxRate) ?? 0) < 0;
    case 'guess':
      return isGuess(v);
    case 'nocost':
      return v.pricing.cost === null;
  }
}

/** Tepadagi tugmalar. `uzum` — ro'yxatda Uzumga ulangan do'kon bor. */
export function groupsFor(view: View, uzum: boolean): { id: Group; label: string }[] {
  if (view === 'money') {
    return [
      { id: 'all', label: tr`Hammasi` },
      { id: 'loss', label: tr`Zararga sotilyapti` },
      { id: 'guess', label: tr`Tannarxini tekshiring` },
      { id: 'nocost', label: tr`Tannarxi yo'q` },
    ];
  }
  const list: { id: Group; label: string }[] = [
    { id: 'all', label: tr`Hammasi` },
    { id: 'out', label: uzum ? tr`Uzumda tugagan` : tr`Tugagan` },
    { id: 'low', label: tr`Tez tugaydi` },
  ];
  if (uzum) list.push({ id: 'transit', label: tr`Uzumga yo'lda` });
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
  /** Taxminiy tannarxlisi kirmaydi. */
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
    transit: sum(variants, (v) => v.incoming),
    cost: range(variants.map((v) => v.pricing.cost)),
    price: range(variants.map((v) => v.pricing.price)),
    profit: range(variants.map((v) => sureProfitOf(v, taxRate))),
  };
}

// ---------- Tartib ----------

export type SortId = 'urgent' | 'sold' | 'own' | 'sale' | 'name' | 'profit-low' | 'profit-high';

const STOCK_SORTS: { id: SortId; label: string }[] = [
  { id: 'urgent', label: tr`Avval tugayotganlari` },
  { id: 'sold', label: tr`Avval ko'p sotilgani` },
  { id: 'own', label: tr`Avval omborimda ko'pi` },
  { id: 'sale', label: tr`Avval Uzumda ko'pi` },
  { id: 'name', label: tr`Nomi bo'yicha` },
];

const MONEY_SORTS: { id: SortId; label: string }[] = [
  { id: 'profit-low', label: tr`Avval foydasi kami` },
  { id: 'profit-high', label: tr`Avval foydasi ko'pi` },
  { id: 'sold', label: tr`Avval ko'p sotilgani` },
  { id: 'name', label: tr`Nomi bo'yicha` },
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
      // Foydasi noma'lum (tannarxi yo'q yoki Uzumning taxmini) — oxirida; teng bo'lsa ko'p sotilgani oldin.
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

/**
 * "Haqiqiy tannarx"dagi belgilar: zarar (faqat o'z tannarxi bo'yicha) va tannarxi ish kutayotganlari.
 * Bitta SKU'da zararning o'zi yakuniy sonda yozilgan, kiritilmagan tannarx esa sariq maydonda — takrorlanmaydi.
 */
export function moneyStatuses(variants: VariantWithStock[], taxRate: number | null): Status[] {
  const count = (g: Group) => variants.filter((v) => inGroup(v, g, true, taxRate)).length;
  const [loss, guess, none] = [count('loss'), count('guess'), count('nocost')];
  if (variants.length === 1) return guess ? [{ tone: 'warn', label: tr`Tannarxini tekshiring` }] : [];
  const list: Status[] = [];
  if (loss) list.push({ tone: 'danger', label: tr`${loss} ta SKU zararga sotilyapti` });
  if (guess || none) {
    list.push({ tone: 'warn', label: guess && none ? tr`${guess} ta SKU tannarxini tekshiring, ${none} tasiga kiriting` : guess ? tr`${guess} ta SKU tannarxini tekshiring` : tr`${none} ta SKU'ga tannarx kiriting` });
  }
  return list;
}

/** Bitta SKU yoki kartochkaning holati oddiy gap bilan — faqat muammo bo'lsa. */
export function statusOf(variants: VariantWithStock[], uzum: boolean): Status | null {
  const out = variants.filter((v) => inGroup(v, 'out', uzum));
  if (variants.length > 0 && out.length === variants.length) return { tone: 'danger', label: uzum ? tr`Uzumda tugagan` : tr`Tugagan` };
  const low = variants.filter((v) => inGroup(v, 'low', uzum));
  const isUrgent = (v: VariantWithStock) => (daysOf(v, uzum) ?? Infinity) <= URGENT_DAYS;
  if (variants.length === 1) {
    const v = variants[0]!;
    if (!low.length) return null;
    const d = daysOf(v, uzum);
    if (d === null || d > SOON_DAYS) return { tone: 'warn', label: tr`Kam qoldi` };
    return { tone: isUrgent(v) ? 'danger' : 'warn', label: d <= 0 ? tr`Bugun tugaydi` : tr`${d} kunda tugaydi` };
  }
  const parts = [out.length ? tr`${out.length} ta SKU tugagan` : '', low.length ? tr`${low.length} ta SKU tez tugaydi` : ''].filter(Boolean);
  if (!parts.length) return null;
  return { tone: out.length || low.some(isUrgent) ? 'danger' : 'warn', label: parts.join(', ') };
}

/** Ombordagi belgilar: tugagani va tez tugaydigani alohida, har biri o'z rangida. */
export function badgesOf(variants: VariantWithStock[], uzum: boolean): Status[] {
  const out = variants.filter((v) => inGroup(v, 'out', uzum));
  const low = variants.filter((v) => inGroup(v, 'low', uzum));
  if (out.length && low.length) return [statusOf(out, uzum), statusOf(low, uzum)].map((s, i) => ({ tone: s!.tone, label: i === 0 ? tr`${out.length} ta SKU tugagan` : tr`${low.length} ta SKU tez tugaydi` }));
  const one = statusOf(variants, uzum);
  return one ? [one] : [];
}
