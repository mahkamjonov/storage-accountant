// Mahsulotlar — asosiy sahifa (boshqaruv paneli):
// tepada umumiy ko'rsatkichlar, ostida qidiruv va holat bo'yicha filtr, keyin jadval — har bir kartochka va SKU qayerda nechta,
// holati (yetarli / tugayapti / qolmagan) va qachon tugashi (oxirgi 30 kunlik sotuv bo'yicha). Shu sahifaning o'zida "Omborga qo'shish" va ombordagi sonni tahrirlash.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  needsRestock,
  SOON_DAYS,
  URGENT_DAYS,
  type Forecast,
  type ProductWithStock,
  type Stock,
  type VariantWithStock,
} from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../components/ui.tsx';
import { num, timeAgo, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { ACTION_LABEL, MAIN_TYPE } from '../movementUi.ts';
import { useShop } from '../shop.tsx';
import { useUzumSync } from '../uzumSync.ts';

type Category = 'all' | 'soon' | 'low' | 'out' | 'transit';

/** Qoldig'i bor va sotuv sur'atida SOON_DAYS kun ichida tugaydi. */
const isSoon = (v: VariantWithStock) => v.stock.total > 0 && v.forecast.daysLeft !== null && v.forecast.daysLeft <= SOON_DAYS;

/** SKU qaysi toifaga tushadi. */
const MATCH: Record<Exclude<Category, 'all'>, (v: VariantWithStock) => boolean> = {
  soon: isSoon,
  low: (v) => v.low && v.stock.total > 0,
  out: (v) => v.stock.total === 0,
  transit: (v) => v.transit > 0,
};

const CATEGORIES: { id: Category; label: string; meta: string }[] = [
  { id: 'all', label: 'Barchasi', meta: '' },
  { id: 'soon', label: `${SOON_DAYS} kunda tugaydi`, meta: `${SOON_DAYS} kunda tugaydi` },
  { id: 'low', label: 'Tugayapti', meta: 'tugayapti' },
  { id: 'out', label: 'Qolmagan', meta: 'qolmagan' },
  { id: 'transit', label: 'Yetkazishda', meta: 'yetkazishda' },
];

type NumKey = 'own' | 'transit' | 'uzum' | 'total';
type SortKey = 'name' | NumKey | 'days';
interface Sort {
  key: SortKey;
  dir: 'desc' | 'asc';
}

/**
 * Ustunlar. `head` — jadval sarlavhasi (Uzum ustunlari "Uzum omborida" guruhi ostida), `short` — tor ekrandagi yorliq.
 * own / transit / uzum — har birining o'z rangi bor: sarlavha ostidagi chiziq va "Jami" yonidagi taqsimot chizig'i bir xil rangda.
 */
const COLUMNS: { key: NumKey; head: string; short: string; full: string }[] = [
  { key: 'own', head: 'Omborimda', short: 'Omborda', full: 'Mening omborimda' },
  { key: 'transit', head: "Yo'lda", short: "Yo'lda", full: "Uzumga yo'lda" },
  { key: 'uzum', head: 'Sotuvda', short: 'Uzumda', full: 'Uzumda sotuvda' },
  { key: 'total', head: 'Jami', short: 'Jami', full: 'Jami' },
];

/** Ustundagi son: "Uzumda" — sotuvdagisi (yetkazishdagisiz). */
function valueOf(x: { stock: Stock; transit: number }, key: NumKey): number {
  if (key === 'transit') return x.transit;
  if (key === 'uzum') return x.stock.uzum - x.transit;
  return x.stock[key];
}

const collator = new Intl.Collator('uz', { sensitivity: 'base', numeric: true });

type Row = { stock: Stock; transit: number; forecast: Forecast };

/** "Tugaydi" ustuni bo'yicha: qoldig'i bor va sotilayotganlar — kun soni; qolganlari har doim oxirida. */
function daysKey(x: Row): number | null {
  return x.stock.total > 0 && x.forecast.daysLeft !== null ? x.forecast.daysLeft : null;
}

function sorted<T extends Row>(list: T[], sort: Sort | null, nameOf: (x: T) => string): T[] {
  if (!sort) return list;
  const sign = sort.dir === 'desc' ? -1 : 1;
  const key = sort.key;
  return [...list].sort((a, b) => {
    if (key === 'name') return sign * collator.compare(nameOf(a), nameOf(b));
    if (key === 'days') {
      const da = daysKey(a);
      const db = daysKey(b);
      if (da === null || db === null) return da === db ? 0 : da === null ? 1 : -1;
      return sign * (da - db);
    }
    return sign * (valueOf(a, key) - valueOf(b, key));
  });
}

// ---------- Prognoz ----------

/** "~6 kun", "2 oy", "1 yil+". */
function daysLabel(d: number): string {
  if (d <= 0) return 'bugun';
  if (d >= 365) return '1 yil+';
  if (d >= 60) return `${Math.round(d / 30)} oy`;
  return `${d} kun`;
}

/** Kunlik sotuv: "0,4/kun", "12/kun". */
function perDayLabel(n: number): string {
  if (n > 0 && n < 0.1) return '<0,1/kun';
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${num(v)}/kun`;
}

function daysTone(d: number | null): Tone {
  if (d === null) return 'ok';
  if (d <= URGENT_DAYS) return 'danger';
  if (d <= SOON_DAYS) return 'warn';
  return 'ok';
}

/** "Tugaydi" katagi: qoldiq necha kunga yetadi va kunlik sotuv. */
function DaysCell({ stock, forecast: f }: { stock: Stock; forecast: Forecast }) {
  const selling = f.perDay > 0;
  const d = stock.total > 0 ? f.daysLeft : null;
  const title = !selling
    ? `Oxirgi ${f.days} kunda sotilmagan`
    : `Oxirgi ${f.days} kunda ${num(f.sold)} ta sotilgan (${perDayLabel(f.perDay)})${d !== null ? ` — qoldiq taxminan ${d} kunga yetadi` : ''}`;
  return (
    <span className={`num-cell num-cell--days num-cell--${daysTone(d)}${d === null ? ' is-zero' : ''}`} title={title}>
      <small>Tugaydi</small>
      <span className="num-cell__value">
        {d !== null ? (
          <>
            <span className="num-cell__approx" aria-hidden="true">
              ~
            </span>
            {daysLabel(d)}
          </>
        ) : (
          <>
            <span aria-hidden="true">—</span>
            <span className="visually-hidden">{selling ? 'qolmagan' : 'sotilmayapti'}</span>
          </>
        )}
      </span>
      {selling && <span className="num-cell__sub">{perDayLabel(f.perDay)}</span>}
    </span>
  );
}

/** Uzum javonida tez tugaydi, omborimda bor — nechta SKU'ni jo'natish kerak. */
function restockCount(variants: VariantWithStock[]): number {
  return variants.filter((v) => !v.archived && needsRestock(v.stock, v.transit, v.forecast)).length;
}

function RestockBadge({ count, single }: { count: number; single: boolean }) {
  if (!count) return null;
  return (
    <span className="status status--info" title="Uzumda bir haftada tugaydi, omboringizda bor — jo'natish vaqti">
      {single ? "Uzumga jo'nating" : `${count} ta Uzumga jo'nating`}
    </span>
  );
}

function variantsIn(p: ProductWithStock, category: Category): VariantWithStock[] {
  return category === 'all' ? p.variants : p.variants.filter(MATCH[category]);
}

// ---------- Holat ----------

type Tone = 'ok' | 'warn' | 'danger';
interface Status {
  tone: Tone;
  label: string;
}

/** SKU yoki kartochkaning holati. Kartochkada — nechta SKU muammoli ekani. */
function statusOf(variants: VariantWithStock[]): Status {
  const out = variants.filter(MATCH.out).length;
  const low = variants.filter(MATCH.low).length;
  if (variants.length > 0 && out === variants.length) return { tone: 'danger', label: 'Qolmagan' };
  if (variants.length <= 1) return low ? { tone: 'warn', label: 'Tugayapti' } : { tone: 'ok', label: 'Yetarli' };
  if (out) return { tone: 'danger', label: `${out} ta qolmagan` };
  if (low) return { tone: 'warn', label: `${low} ta tugayapti` };
  return { tone: 'ok', label: 'Yetarli' };
}

/** Faqat muammo bo'lsa ko'rinadi ("Yetarli" — shovqin, ko'rsatilmaydi). */
function StatusBadge({ status }: { status: Status }) {
  if (status.tone === 'ok') return null;
  return <span className={`status status--${status.tone}`}>{status.label}</span>;
}

// ---------- Sahifa ----------

export function ProductsPage() {
  const { shop, shops, uzumLinked, allShops } = useShop();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [sort, setSort] = useState<Sort | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Omborga qo'shish rejimi: SKU id → yozilgan son.
  const [adding, setAdding] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const state = useAsync(() => api.products({ all: allShops }), [allShops]);
  const uzum = useAsync(() => (uzumLinked || allShops ? api.uzumStatus() : Promise.resolve(null)), [shop?.id, uzumLinked, allShops]);
  const { syncing, sync } = useUzumSync(() => {
    uzum.reload();
    state.reload();
  });
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const shopName = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);
  // "Yetkazishda" ustuni Uzum do'konlarida (barcha do'konlar ko'rinishida — Uzum do'koni bo'lsa).
  const showTransit = allShops ? shops.some((s) => s.uzumShopId != null) : uzumLinked;
  const columns = COLUMNS.filter((c) => showTransit || c.key !== 'transit');

  const counts = useMemo(() => {
    const c: Record<Category, number> = { all: products.length, soon: 0, low: 0, out: 0, transit: 0 };
    for (const p of products) {
      if (p.variants.some(MATCH.soon)) c.soon += 1;
      if (p.variants.some(MATCH.low)) c.low += 1;
      if (p.variants.some(MATCH.out)) c.out += 1;
      if (p.variants.some(MATCH.transit)) c.transit += 1;
    }
    return c;
  }, [products]);

  const searching = query.trim() !== '';
  const visible = sorted(
    products.filter((p) => variantsIn(p, category).length > 0 && matchesVariant(p, null, query)),
    sort,
    (p) => p.name,
  );
  const categoryMeta = CATEGORIES.find((c) => c.id === category)!.meta;
  const skusFor = (p: ProductWithStock) => {
    const matching = variantsIn(p, category);
    return sorted(
      searching ? matching.filter((v) => matchesVariant(p, v, query) || matchesVariant(p, null, query)) : matching,
      sort,
      (v) => variantName(v),
    );
  };

  const loaded = !(state.loading && !state.data) && !state.error;
  // Ustun sarlavhalari faqat ro'yxat ko'rinishida (qo'shish rejimida ustunlar yo'q).
  const showHead = !adding && loaded && visible.length > 0;

  const filled = Object.entries(qty).filter(([, v]) => Number(v) > 0);
  const addedTotal = filled.reduce((n, [, v]) => n + Number(v), 0);

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Raqamlar: avval ko'pidan; nom — avval A dan; "Tugaydi" — avval eng tez tugaydigani. Uchinchi bosishda saralash o'chadi. */
  function cycleSort(key: SortKey) {
    const first = key === 'name' || key === 'days' ? 'asc' : 'desc';
    const second = first === 'asc' ? 'desc' : 'asc';
    setSort((s) => (s?.key !== key ? { key, dir: first } : s.dir === first ? { key, dir: second } : null));
  }

  function stopAdding() {
    setAdding(false);
    setQty({});
  }

  async function saveAdded() {
    if (!filled.length || saving) return;
    setSaving(true);
    try {
      const result = await api.recordBatch({
        type: 'received',
        items: filled.map(([variantId, v]) => ({ variantId, quantity: Number(v) })),
      });
      const ids = result.movements.map((m) => m.id);
      toast.show({
        tone: 'ok',
        message: `Omborga qo'shildi: ${num(addedTotal)} ta`,
        action: {
          label: 'Bekor qilish',
          run: async () => {
            await api.voidBatch(ids);
            return 'Bekor qilindi';
          },
        },
      });
      stopAdding();
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  const sortIcon = (key: SortKey): IconName => (sort?.key !== key ? 'sort' : sort.dir === 'desc' ? 'sort-desc' : 'sort-asc');
  const uzumStatus = uzum.data;

  return (
    <div className={`page products-page${adding ? ' is-adding' : ''}`}>
      <PageHeader
        title="Mahsulotlar"
        subtitle={
          <div className="page-meta">
            <ScopePicker />
            {uzumStatus?.configured && (
              <span className={`sync-note${uzumStatus.lastError ? ' is-error' : ''}`}>
                {syncing || uzumStatus.running ? (
                  'Uzum: yangilanmoqda…'
                ) : uzumStatus.lastError ? (
                  <Link to="/profil">Uzum bilan bog'lanishda muammo</Link>
                ) : uzumStatus.lastSyncAt ? (
                  `Uzum: ${timeAgo(uzumStatus.lastSyncAt)} yangilandi`
                ) : (
                  'Uzum: hali yangilanmagan'
                )}
              </span>
            )}
          </div>
        }
        actions={
          !adding && (
            <>
              {uzumStatus?.configured && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={sync}
                  disabled={syncing || uzumStatus.running}
                  aria-label="Uzum'dan yangilash"
                >
                  <Icon name="sync" size={16} className={syncing ? 'spin' : undefined} />
                  <span className="btn__label">Yangilash</span>
                </button>
              )}
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setAdding(true)} disabled={products.length === 0}>
                <Icon name="plus" size={16} />
                {ACTION_LABEL[MAIN_TYPE]}
              </button>
            </>
          )
        }
      />

      {loaded && products.length > 0 && !adding && (
        <Overview products={products} transit={showTransit} active={category} onPick={(c) => setCategory((cur) => (cur === c ? 'all' : c))} />
      )}

      {/* Qidiruv, filtr va ustun sarlavhalari — ro'yxat surilganda tepada qoladi. */}
      <div className="products-toolbar">
        <div className="toolbar-row">
          <SearchInput value={query} onChange={setQuery} placeholder="Nom, rang, o'lcham yoki artikul" />
          <div className="segmented" role="tablist" aria-label="Holat bo'yicha">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={`segmented__option segmented__option--${c.id}${category === c.id ? ' is-active' : ''}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
                <span className="segmented__count">{num(counts[c.id])}</span>
              </button>
            ))}
          </div>
        </div>

        {showHead && (
          <div className={`table-head${showTransit ? ' table-head--4' : ''}`} role="toolbar" aria-label="Saralash">
            <button
              type="button"
              className={`sort-btn sort-btn--name${sort?.key === 'name' ? ' is-active' : ''}`}
              onClick={() => cycleSort('name')}
              aria-label="Nomi bo'yicha saralash"
              aria-pressed={sort?.key === 'name'}
            >
              Mahsulot
              <Icon name={sortIcon('name')} size={12} />
            </button>
            {showTransit && <span className="table-head__group">Uzum omborida</span>}
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  className={`sort-btn sort-btn--${c.key}${active ? ' is-active' : ''}`}
                  onClick={() => cycleSort(c.key)}
                  aria-label={`${c.full} bo'yicha saralash`}
                  aria-pressed={active}
                >
                  <Icon name={sortIcon(c.key)} size={12} />
                  <span className="sort-btn__label sort-btn__label--wide">{c.key === 'uzum' && !showTransit ? 'Uzumda' : c.head}</span>
                  <span className="sort-btn__label sort-btn__label--narrow">{c.short}</span>
                </button>
              );
            })}
            <button
              type="button"
              className={`sort-btn sort-btn--days${sort?.key === 'days' ? ' is-active' : ''}`}
              onClick={() => cycleSort('days')}
              aria-label="Qachon tugashi bo'yicha saralash (eng tez tugaydigani birinchi)"
              aria-pressed={sort?.key === 'days'}
              title={`Oxirgi 30 kunlik sotuv bo'yicha: qoldiq necha kunga yetadi`}
            >
              <Icon name={sortIcon('days')} size={12} />
              Tugaydi
            </button>
          </div>
        )}
      </div>

      {state.loading && !state.data ? (
        <SkeletonList rows={6} />
      ) : state.error ? (
        <ErrorBox error={state.error} onRetry={state.reload} />
      ) : products.length === 0 ? (
        uzumLinked || allShops ? (
          <Empty title="Hali mahsulot yo'q">Uzumdagi mahsulotlaringiz bir necha daqiqada o'zi chiqadi.</Empty>
        ) : (
          <Empty
            title="Hali mahsulot yo'q"
            action={
              <Link to="/mahsulotlar/yangi" className="btn btn--primary">
                <Icon name="plus" size={18} />
                Mahsulot qo'shish
              </Link>
            }
          >
            Kartochka qo'shing va ichida rang, o'lcham kabi SKU'larni yarating.
          </Empty>
        )
      ) : visible.length === 0 ? (
        searching ? (
          <Empty title={`"${query}" bo'yicha hech narsa topilmadi`}>Nomning bir qismini yoki artikulni yozib ko'ring.</Empty>
        ) : (
          <Empty
            title="Bu holatda mahsulot yo'q"
            action={
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCategory('all')}>
                Barchasini ko'rsatish
              </button>
            }
          />
        )
      ) : adding ? (
        <ul className="cards" role="list">
          {visible.map((p) => (
            <AddCard key={p.id} product={p} variants={skusFor(p)} shopName={allShops ? shopName.get(p.shopId) : undefined} qty={qty} onQty={setQty} />
          ))}
        </ul>
      ) : (
        <ul className="cards cards--table" role="list">
          {visible.map((p) => {
            const matching = variantsIn(p, category);
            const filtered = category !== 'all' || searching;
            return (
              <ProductCard
                key={p.id}
                product={p}
                variants={skusFor(p)}
                // Toifa yoki qidiruvda mos SKU'lar darrov ko'rinadi.
                open={open.has(p.id) !== (filtered && p.variants.length > 1)}
                shopName={allShops ? shopName.get(p.shopId) : undefined}
                categoryMeta={category !== 'all' && p.variants.length > 1 ? `${matching.length} ta SKU ${categoryMeta}` : undefined}
                transit={showTransit}
                onToggle={() => toggle(p.id)}
              />
            );
          })}
        </ul>
      )}

      {loaded && visible.length > 0 && !adding && (
        <p className="list-foot">
          {visible.length === products.length ? `${num(products.length)} ta kartochka` : `${num(visible.length)} / ${num(products.length)} ta kartochka`}
          {' · '}
          {num(visible.reduce((n, p) => n + p.variants.length, 0))} ta SKU
        </p>
      )}

      {adding && (
        <div className="add-bar" role="region" aria-label="Omborga qo'shish">
          <span className="add-bar__text">
            {filled.length ? (
              <>
                {filled.length} ta SKU · <b>+{num(addedTotal)}</b> dona
              </>
            ) : (
              'Kelgan sonlarni SKU yoniga yozing'
            )}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={stopAdding} disabled={saving}>
            Bekor
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={saveAdded} disabled={!filled.length || saving}>
            <Icon name="check" size={16} />
            {saving ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- Umumiy ko'rsatkichlar ----------

/** Tanlangan do'kon(lar) bo'yicha jami: nechta dona qayerda va nechta SKU e'tibor talab qiladi. */
function Overview({
  products,
  transit,
  active,
  onPick,
}: {
  products: ProductWithStock[];
  transit: boolean;
  active: Category;
  onPick: (c: Category) => void;
}) {
  const t = useMemo(() => {
    let own = 0;
    let moving = 0;
    let onSale = 0;
    let skus = 0;
    let low = 0;
    let out = 0;
    let soon = 0;
    for (const p of products) {
      for (const v of p.variants) {
        skus += 1;
        own += v.stock.own;
        moving += v.transit;
        onSale += v.stock.uzum - v.transit;
        if (MATCH.low(v)) low += 1;
        if (MATCH.out(v)) out += 1;
        if (MATCH.soon(v)) soon += 1;
      }
    }
    return { own, moving, onSale, skus, low, out, soon };
  }, [products]);

  return (
    <section className={`kpis${transit ? ' kpis--4' : ''}`} aria-label="Umumiy ko'rsatkichlar">
      <div className="kpi">
        <span className="kpi__label">Omborimda</span>
        <span className="kpi__value">{num(t.own)}</span>
        <span className="kpi__hint">dona · {num(t.skus)} ta SKU</span>
      </div>
      {transit && (
        <div className="kpi">
          <span className="kpi__label">Yetkazishda</span>
          <span className="kpi__value">{num(t.moving)}</span>
          <span className="kpi__hint">dona · yo'lda</span>
        </div>
      )}
      <div className="kpi">
        <span className="kpi__label">Uzumda sotuvda</span>
        <span className="kpi__value">{num(t.onSale)}</span>
        <span className="kpi__hint">dona · Uzum omborida</span>
      </div>
      <div className="kpi">
        <span className="kpi__label">E'tibor talab</span>
        <span className="kpi__value">
          {num(t.low + t.out)}
          <span className="kpi__unit">SKU</span>
        </span>
        <span className="kpi__links">
          {t.soon > 0 && (
            <button
              type="button"
              className={`kpi__link kpi__link--warn${active === 'soon' ? ' is-active' : ''}`}
              onClick={() => onPick('soon')}
              title={`${SOON_DAYS} kun ichida tugaydigan SKU'lar (oxirgi 30 kunlik sotuv bo'yicha)`}
            >
              {num(t.soon)} tez tugaydi
            </button>
          )}
          <button
            type="button"
            className={`kpi__link kpi__link--warn${active === 'low' ? ' is-active' : ''}`}
            onClick={() => onPick('low')}
            disabled={!t.low}
          >
            {num(t.low)} tugayapti
          </button>
          <button
            type="button"
            className={`kpi__link kpi__link--danger${active === 'out' ? ' is-active' : ''}`}
            onClick={() => onPick('out')}
            disabled={!t.out}
          >
            {num(t.out)} qolmagan
          </button>
        </span>
      </div>
    </section>
  );
}

// ---------- Jadval qatorlari ----------

/** Nol — chiziqcha: ko'zga faqat bor narsa tashlanadi. */
function Value({ n }: { n: number }) {
  if (n !== 0) return <>{num(n)}</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">0</span>
    </>
  );
}

/** Qoldiq qayerda: omborimda / Uzumga yo'lda / Uzumda sotuvda — ulushlari bitta ingichka chiziqda. */
function StockMix({ own, transit, sale }: { own: number; transit: number; sale: number }) {
  const parts = [
    ['own', Math.max(own, 0)],
    ['transit', Math.max(transit, 0)],
    ['uzum', Math.max(sale, 0)],
  ] as const;
  return (
    <span className="mix" aria-hidden="true">
      {parts.map(([key, n]) => n > 0 && <span key={key} className={`mix__part mix__part--${key}`} style={{ flexGrow: n }} />)}
    </span>
  );
}

/**
 * `transit` — "Yo'lda" ustuni (Uzum do'konida); "Uzumda" — sotuvdagisi. `ownSlot` — "Omborimda" o'rnida tahrirlash maydoni.
 * `tone` — "Jami" rangi: qolmagan — qizil, tugayapti — sariq.
 */
function Numbers({
  stock,
  transit,
  tone,
  forecast,
  ownSlot,
}: {
  stock: Stock;
  transit: number | null;
  tone: Tone;
  forecast: Forecast;
  ownSlot?: ReactNode;
}) {
  const sale = stock.uzum - (transit ?? 0);
  const label = (key: NumKey) => {
    const c = COLUMNS.find((x) => x.key === key)!;
    return transit === null && key === 'uzum' ? 'Uzumda' : c.short;
  };
  const cell = (key: Exclude<NumKey, 'total'>, value: number, slot?: ReactNode) => (
    <span className={`num-cell num-cell--${key}${value === 0 && !slot ? ' is-zero' : ''}`}>
      <small>{label(key)}</small>
      <span className="num-cell__value">{slot ?? <Value n={value} />}</span>
    </span>
  );
  return (
    <span className={`product-row__nums${transit !== null ? ' product-row__nums--4' : ''}`}>
      {cell('own', stock.own, ownSlot)}
      {transit !== null && cell('transit', transit)}
      {cell('uzum', sale)}
      <span className={`num-cell num-cell--total num-cell--${tone}`}>
        <small>Jami</small>
        <span className="num-cell__value">{num(stock.total)}</span>
        {stock.total > 0 && <StockMix own={stock.own} transit={transit ?? 0} sale={sale} />}
      </span>
      <DaysCell stock={stock} forecast={forecast} />
    </span>
  );
}

function ProductCard({
  product: p,
  variants,
  open,
  shopName,
  categoryMeta,
  transit,
  onToggle,
}: {
  product: ProductWithStock;
  variants: VariantWithStock[];
  open: boolean;
  /** "Barcha do'konlar" ko'rinishida — qaysi do'kondan. */
  shopName?: string;
  /** Toifa tanlanganda: "2 ta SKU tugayapti". */
  categoryMeta?: string;
  transit: boolean;
  onToggle: () => void;
}) {
  const toast = useToast();
  // Ombordagi sonni shu yerning o'zida tahrirlash: SKU id → yozilgan son.
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const single = p.variants.length <= 1;
  const shown = open || (edit !== null && !single);
  const status = statusOf(p.variants);
  const only = p.variants[0];
  const defaultMeta = single
    ? [only?.attributes.length ? variantName(only) : '', only?.code].filter(Boolean).join(' · ') || null
    : `${p.variants.length} ta SKU`;
  const metaText = [shopName, categoryMeta ?? defaultMeta].filter(Boolean).join(' · ');

  function startEdit(list: VariantWithStock[]) {
    setEdit((e) => ({ ...(e ?? {}), ...Object.fromEntries(list.map((v) => [v.id, String(v.stock.own)])) }));
  }

  const changed = edit ? p.variants.filter((v) => edit[v.id] !== undefined && edit[v.id] !== '' && Number(edit[v.id]) !== v.stock.own) : [];

  async function save() {
    if (saving) return;
    if (!changed.length) {
      setEdit(null);
      return;
    }
    setSaving(true);
    try {
      const result = await api.recordBatch({
        type: 'adjustment',
        location: 'own',
        items: changed.map((v) => ({ variantId: v.id, counted: Number(edit![v.id]) })),
      });
      const ids = result.movements.map((m) => m.id);
      toast.show({
        tone: 'ok',
        message: `Soni yangilandi: ${changed.length} ta SKU`,
        action: {
          label: 'Bekor qilish',
          run: async () => {
            await api.voidBatch(ids);
            return 'Bekor qilindi';
          },
        },
      });
      setEdit(null);
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  function field(v: VariantWithStock) {
    if (!edit || edit[v.id] === undefined) return undefined;
    return (
      <input
        className="own-input"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={`${single ? p.name : variantName(v)}: omborda nechta`}
        value={edit[v.id]}
        autoFocus={Object.keys(edit)[0] === v.id}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void save();
          } else if (e.key === 'Escape') setEdit(null);
        }}
        onChange={(e) => {
          const clean = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);
          setEdit((q) => ({ ...(q ?? {}), [v.id]: clean }));
        }}
      />
    );
  }

  const editItem = (list: VariantWithStock[]) => [{ label: 'Ombordagi sonni tahrirlash', icon: 'edit' as const, run: () => startEdit(list) }];

  const head = (
    <>
      <span className="row__lead">
        <span className={`card-item__chevron${shown ? ' is-open' : ''}`} aria-hidden="true">
          {!single && <Icon name="expand" size={16} />}
        </span>
        <Thumb src={p.image} />
        <span className="row__main">
          <span className="row__title" title={p.name}>
            <span className="clamp-2">{p.name}</span>
          </span>
          <span className="row__meta">
            <StatusBadge status={status} />
            <RestockBadge count={restockCount(p.variants)} single={single} />
            {metaText && <span className="row__meta-text">{metaText}</span>}
          </span>
        </span>
      </span>
      <Numbers
        stock={p.stock}
        transit={transit ? p.transit : null}
        // Ko'p SKU'li kartochkada "Jami" faqat hammasi tugaganda qizil — qisman muammo nom ostida yoziladi.
        tone={single || status.label === 'Qolmagan' ? status.tone : 'ok'}
        forecast={p.forecast}
        ownSlot={single && only ? field(only) : undefined}
      />
    </>
  );

  return (
    <li className={`card-item${edit ? ' is-editing' : ''}${shown && !single ? ' is-open' : ''}`}>
      <div className="card-item__head">
        {/* Kartochka bosilsa — faqat SKU'lari ochiladi/yopiladi. Bitta SKU'li kartochka bosilmaydi. */}
        {single ? (
          <div className="row product-row">{head}</div>
        ) : (
          <button type="button" className="row row--button product-row" onClick={onToggle} aria-expanded={shown}>
            {head}
          </button>
        )}
        <RowMenu label={p.name} items={editItem(p.variants)} />
      </div>
      {shown && !single && (
        <ul className="variant-rows" role="list">
          {variants.map((v) => {
            const vs = statusOf([v]);
            return (
              <li key={v.id} className="variant-rows__item">
                <div className="row product-row variant-row">
                  <span className="row__lead">
                    <Thumb src={v.image} />
                    <span className="row__main">
                      <span className="row__title" title={variantName(v)}>
                        <span className="clamp-2">{variantName(v)}</span>
                      </span>
                      <span className="row__meta">
                        <StatusBadge status={vs} />
                        <RestockBadge count={restockCount([v])} single />
                        {v.code && <span className="row__code">{v.code}</span>}
                      </span>
                    </span>
                  </span>
                  <Numbers stock={v.stock} transit={transit ? v.transit : null} tone={vs.tone} forecast={v.forecast} ownSlot={field(v)} />
                </div>
                <RowMenu label={variantName(v)} items={editItem([v])} />
              </li>
            );
          })}
        </ul>
      )}
      {edit && (
        <div className="card-edit-bar">
          <span className="card-edit-bar__text">
            {changed.length ? `${changed.length} ta SKU o'zgaradi` : 'Ombordagi haqiqiy sonni yozing'}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEdit(null)} disabled={saving}>
            Bekor
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving}>
            <Icon name="check" size={16} />
            {saving ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        </div>
      )}
    </li>
  );
}

/** "⋮" tugmasi va kichik menyu. Menyu sahifa ustida (fixed) chiziladi — kartochka chegarasida kesilmasin. */
function RowMenu({ label, items }: { label: string; items: { label: string; icon: IconName; run: () => void }[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="icon-btn row-menu-btn"
        aria-label={`${label}: amallar`}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        onClick={() => {
          const r = btn.current!.getBoundingClientRect();
          setPos(pos ? null : { top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
      >
        <Icon name="more" size={18} />
      </button>
      {pos && (
        <>
          <div className="menu-backdrop" onClick={() => setPos(null)} />
          <div className="menu" role="menu" style={{ top: pos.top, right: pos.right }}>
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className="menu__item"
                autoFocus
                onClick={() => {
                  setPos(null);
                  it.run();
                }}
              >
                <Icon name={it.icon} size={16} />
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Enter — keyingi SKU maydoniga o'tish. */
function nextField(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const all = [...document.querySelectorAll<HTMLInputElement>('.add-row__input')];
  all[all.indexOf(e.currentTarget) + 1]?.focus();
}

/** Omborga qo'shish rejimidagi kartochka: har bir SKU yonida son maydoni. */
function AddCard({
  product: p,
  variants,
  shopName,
  qty,
  onQty,
}: {
  product: ProductWithStock;
  variants: VariantWithStock[];
  shopName?: string;
  qty: Record<string, string>;
  onQty: (fn: (q: Record<string, string>) => Record<string, string>) => void;
}) {
  const single = p.variants.length <= 1;
  return (
    <li className="card-item add-card">
      <div className="add-card__head">
        <Thumb src={p.image} />
        <span className="row__main">
          <span className="row__title" title={p.name}>
            <span className="clamp-2">{p.name}</span>
          </span>
          {shopName && <span className="row__meta">{shopName}</span>}
        </span>
      </div>
      <ul className="add-card__rows" role="list">
        {variants.map((v) => {
          const value = qty[v.id] ?? '';
          const label = single && !v.attributes.length ? 'Soni' : variantName(v);
          return (
            <li key={v.id}>
              <label className={`add-row${Number(value) > 0 ? ' is-filled' : ''}`}>
                {!single && <Thumb src={v.image} />}
                <span className="add-row__text">
                  <span className="add-row__name">{label}</span>
                  <span className="add-row__now">
                    Hozir omborda: {num(v.stock.own)}
                    {v.code ? ` · ${v.code}` : ''}
                  </span>
                </span>
                <input
                  className="add-row__input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="0"
                  aria-label={`${p.name}, ${label}: nechta keldi`}
                  value={value}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={nextField}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);
                    onQty((q) => {
                      const next = { ...q };
                      if (clean && clean !== '0') next[v.id] = clean;
                      else delete next[v.id];
                      return next;
                    });
                  }}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
