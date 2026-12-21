// Mahsulotlar — asosiy sahifa (boshqaruv paneli):
// tepada to'rtta ko'rsatkich (omborlarimda, Uzumda, qoldiq qiymati, oxirgi 30 kun foydasi), ostida qidiruv, ombor va ko'rinish,
// keyin jadval. Ko'rinishlar: "Qoldiq" — qayerda nechta (omborlarim / Uzumga yo'lda / Uzumda sotuvda);
// "Narx va foyda" — tannarx, narx, bir donadan foyda va qoldiq qiymati (shu yerning o'zida tahrirlanadi).
// "Qachon tugaydi" alohida ustun emas — faqat muammo bo'lsa nom ostida belgi ("~5 kunga yetadi").
// "Omborga qo'shish" va "Ko'chirish" — jadval o'rnida (./products/Entry.tsx).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MAIN_WAREHOUSE_ID, needsRestock, type ProductWithStock, type VariantWithStock } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { WarehousePicker } from '../components/WarehousePicker.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, moneyRange, num, timeAgo, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useUzumSync } from '../uzumSync.ts';
import { Entry, type EntryMode } from './products/Entry.tsx';
import {
  ALL,
  CATEGORY_LABEL,
  categoriesFor,
  columnsFor,
  GROUP_LABEL,
  metricsOf,
  ownIn,
  sortRows,
  statusOf,
  variantsIn,
  warehouseName,
  type Category,
  type Column,
  type Metrics,
  type Range,
  type Scope,
  type Sort,
  type SortKey,
  type Status,
  type View,
} from './products/model.ts';

const VIEW_KEY = 'slotbox.products.view';
const SCOPE_KEY = 'slotbox.products.warehouse';

function stored<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // shaxsiy rejimda saqlanmasa ham ishlayveradi
  }
}

// ---------- Sahifa ----------

export function ProductsPage() {
  const { shop, shops, uzumLinked, allShops } = useShop();
  const [query, setQuery] = useState('');
  const [view, setViewState] = useState<View>(() => (stored<string>(VIEW_KEY, 'stock') === 'money' ? 'money' : 'stock'));
  const [category, setCategory] = useState<Category>('all');
  const [sort, setSort] = useState<Sort | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [scope, setScopeState] = useState<Scope>(() => stored(SCOPE_KEY, ALL));
  const [entry, setEntry] = useState<EntryMode | null>(null);
  const state = useAsync(() => api.products({ all: allShops }), [allShops]);
  const whState = useAsync(() => api.warehouses(), []);
  const uzum = useAsync(() => (uzumLinked || allShops ? api.uzumStatus() : Promise.resolve(null)), [shop?.id, uzumLinked, allShops]);
  const { syncing, sync } = useUzumSync(() => {
    uzum.reload();
    state.reload();
  });
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const allWarehouses = useMemo(() => whState.data?.warehouses ?? [], [whState.data]);
  const warehouses = useMemo(() => allWarehouses.filter((w) => !w.archived), [allWarehouses]);
  const shopName = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);
  // "Yetkazishda" ustuni Uzum do'konlarida (barcha do'konlar ko'rinishida — Uzum do'koni bo'lsa).
  const showTransit = allShops ? shops.some((s) => s.uzumShopId != null) : uzumLinked;
  // Tanlangan ombor yopilgan yoki bitta ombor qolgan bo'lsa — "barchasi".
  const effectiveScope: Scope = scope !== ALL && warehouses.length > 1 && warehouses.some((w) => w.id === scope) ? scope : ALL;
  const ownLabel = effectiveScope !== ALL ? warehouseName(allWarehouses, effectiveScope) : warehouses.length > 1 ? 'Omborlarimda' : 'Omborimda';
  const columns = columnsFor(view, { transit: showTransit, ownLabel });
  const categories = categoriesFor(view, showTransit);
  const activeCategory = categories.includes(category) ? category : 'all';

  function setView(v: View) {
    setViewState(v);
    remember(VIEW_KEY, v);
    setSort(null);
  }

  function setScope(s: Scope) {
    setScopeState(s);
    remember(SCOPE_KEY, s);
  }

  const counts = useMemo(() => {
    const c: Record<Category, number> = { all: products.length, low: 0, out: 0, transit: 0, nocost: 0 };
    for (const p of products) {
      for (const k of ['low', 'out', 'transit', 'nocost'] as const) if (variantsIn(p, k).length) c[k] += 1;
    }
    return c;
  }, [products]);

  const warehouseCounts = useMemo(() => {
    const c: Record<string, number> = { all: 0 };
    for (const p of products) {
      c.all! += p.stock.own;
      for (const [id, n] of Object.entries(p.warehouses)) c[id] = (c[id] ?? 0) + n;
    }
    return c;
  }, [products]);

  const searching = query.trim() !== '';
  const productMetrics = useMemo(() => {
    const m = new Map<string, Metrics>();
    for (const p of products) m.set(p.id, metricsOf(p.variants.filter((v) => !v.archived), effectiveScope));
    return m;
  }, [products, effectiveScope]);

  const visible = sortRows(
    products.filter((p) => variantsIn(p, activeCategory).length > 0 && matchesVariant(p, null, query)),
    sort,
    (p) => p.name,
    (p) => productMetrics.get(p.id)!,
  );
  const skusFor = (p: ProductWithStock) => {
    const matching = variantsIn(p, activeCategory);
    return sortRows(
      searching ? matching.filter((v) => matchesVariant(p, v, query) || matchesVariant(p, null, query)) : matching,
      sort,
      (v) => variantName(v),
      (v) => metricsOf([v], effectiveScope),
    );
  };

  const loaded = !(state.loading && !state.data) && !state.error;
  const showHead = loaded && visible.length > 0;

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Raqamlar: avval ko'pidan; nom — avval A dan. Uchinchi bosishda saralash o'chadi. */
  function cycleSort(key: SortKey) {
    const first = key === 'name' ? 'asc' : 'desc';
    const second = first === 'asc' ? 'desc' : 'asc';
    setSort((s) => (s?.key !== key ? { key, dir: first } : s.dir === first ? { key, dir: second } : null));
  }

  const sortIcon = (key: SortKey): IconName => (sort?.key !== key ? 'sort' : sort.dir === 'desc' ? 'sort-desc' : 'sort-asc');
  const uzumStatus = uzum.data;
  const tableStyle = { '--n': columns.length } as CSSProperties;

  // ---------- Omborga qo'shish / Ko'chirish ----------
  if (entry && loaded) {
    const initial = effectiveScope !== ALL ? effectiveScope : MAIN_WAREHOUSE_ID;
    return (
      <div className="page products-page is-adding">
        <PageHeader
          title={entry === 'transfer' ? "Omborlar orasida ko'chirish" : "Omborga qo'shish"}
          back={() => setEntry(null)}
          subtitle={
            <div className="page-meta">
              <ScopePicker />
            </div>
          }
        />
        <Entry
          mode={entry}
          products={products}
          warehouses={warehouses.length ? warehouses : [{ id: MAIN_WAREHOUSE_ID, name: 'Asosiy ombor', archived: false }]}
          initialWarehouse={initial}
          shopName={allShops ? (p) => shopName.get(p.shopId) : undefined}
          onDone={() => setEntry(null)}
        />
      </div>
    );
  }

  return (
    <div className="page products-page" style={tableStyle}>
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
          <>
            {uzumStatus?.configured && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={sync}
                disabled={syncing || uzumStatus.running}
                aria-label="Uzum'dan yangilash"
                title="Uzum'dan yangilash"
              >
                <Icon name="sync" size={16} className={syncing ? 'spin' : undefined} />
                <span className="btn__label">Yangilash</span>
              </button>
            )}
            {warehouses.length > 1 && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setEntry('transfer')}
                disabled={!loaded || products.length === 0}
                aria-label="Omborlar orasida ko'chirish"
                title="Omborlar orasida ko'chirish"
              >
                <Icon name="transfer" size={16} />
                <span className="btn__label">Ko'chirish</span>
              </button>
            )}
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setEntry('received')} disabled={!loaded || products.length === 0}>
              <Icon name="plus" size={16} />
              Omborga qo'shish
            </button>
          </>
        }
      />

      {loaded && products.length > 0 && (
        <Overview
          products={products}
          scope={effectiveScope}
          ownLabel={ownLabel}
          warehouseCount={warehouses.length}
          onShowCosts={() => {
            setView('money');
            setCategory('nocost');
          }}
        />
      )}

      {/* Qidiruv, ko'rinish, filtr va ustun sarlavhalari — ro'yxat surilganda tepada qoladi. */}
      <div className="products-toolbar">
        <div className="toolbar-row">
          <SearchInput value={query} onChange={setQuery} placeholder="Nom, rang, o'lcham yoki artikul" />
          <WarehousePicker warehouses={warehouses} scope={effectiveScope} counts={warehouseCounts} onScope={setScope} />
        </div>
        <div className="toolbar-row toolbar-row--tabs">
          <div className="view-tabs" role="tablist" aria-label="Ko'rinish">
            {(
              [
                ['stock', 'Qoldiq', 'box'],
                ['money', 'Narx va foyda', 'coins'],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                className={`view-tabs__tab${view === id ? ' is-active' : ''}`}
                onClick={() => setView(id)}
              >
                <Icon name={icon} size={16} />
                {label}
              </button>
            ))}
          </div>
          <div className="segmented" role="tablist" aria-label="Holat bo'yicha">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={activeCategory === c}
                className={`segmented__option segmented__option--${c}${activeCategory === c ? ' is-active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {CATEGORY_LABEL[c]}
                <span className="segmented__count">{num(counts[c])}</span>
              </button>
            ))}
          </div>
        </div>

        {showHead && <TableHead columns={columns} view={view} sort={sort} sortIcon={sortIcon} onSort={cycleSort} />}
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
            title={activeCategory === 'nocost' ? "Hamma SKU'da tannarx bor" : 'Bu holatda mahsulot yo\'q'}
            action={
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCategory('all')}>
                Barchasini ko'rsatish
              </button>
            }
          />
        )
      ) : (
        <ul className="cards cards--table" role="list">
          {visible.map((p) => {
            const filtered = activeCategory !== 'all' || searching;
            const multi = p.variants.filter((v) => !v.archived).length > 1;
            return (
              <ProductCard
                key={p.id}
                product={p}
                variants={skusFor(p)}
                metrics={productMetrics.get(p.id)!}
                // Toifa yoki qidiruvda mos SKU'lar darrov ko'rinadi.
                open={open.has(p.id) !== (filtered && multi)}
                shopName={allShops ? shopName.get(p.shopId) : undefined}
                categoryMeta={activeCategory !== 'all' && multi ? `${variantsIn(p, activeCategory).length} ta SKU` : undefined}
                view={view}
                columns={columns}
                scope={effectiveScope}
                warehouses={warehouses}
                onToggle={() => toggle(p.id)}
                onMoney={() => setView('money')}
              />
            );
          })}
        </ul>
      )}

      {loaded && visible.length > 0 && (
        <p className="list-foot">
          {visible.length === products.length ? `${num(products.length)} ta kartochka` : `${num(visible.length)} / ${num(products.length)} ta kartochka`}
          {' · '}
          {num(visible.reduce((n, p) => n + p.variants.filter((v) => !v.archived).length, 0))} ta SKU
          {view === 'money' && " · narxlar so'mda, bitta dona uchun"}
        </p>
      )}
    </div>
  );
}

// ---------- Umumiy ko'rsatkichlar ----------

/** Pul qiymati — "12,4 mln so'm". */
function MoneyValue({ n }: { n: number }) {
  return (
    <>
      {compactMoney(n)}
      <span className="kpi__unit">so'm</span>
    </>
  );
}

function Overview({
  products,
  scope,
  ownLabel,
  warehouseCount,
  onShowCosts,
}: {
  products: ProductWithStock[];
  scope: Scope;
  ownLabel: string;
  warehouseCount: number;
  onShowCosts: () => void;
}) {
  const t = useMemo(() => {
    let own = 0;
    let moving = 0;
    let onSale = 0;
    let skus = 0;
    let value = 0;
    let saleValue = 0;
    let noCost = 0;
    let sold = 0;
    let profit = 0;
    let profitKnown = false;
    let soldUnknown = 0;
    for (const p of products) {
      for (const v of p.variants) {
        if (v.archived) continue;
        skus += 1;
        own += ownIn(v, scope);
        moving += v.transit;
        onSale += v.stock.uzum - v.transit;
        if (v.stock.total > 0) {
          if (v.pricing.cost === null) noCost += 1;
          else value += v.stock.total * v.pricing.cost;
          if (v.pricing.price !== null) saleValue += v.stock.total * v.pricing.price;
        }
        sold += v.forecast.sold;
        if (v.forecast.sold > 0) {
          if (v.pricing.unitProfit === null) soldUnknown += v.forecast.sold;
          else {
            profit += v.forecast.sold * v.pricing.unitProfit;
            profitKnown = true;
          }
        }
      }
    }
    return { own, moving, onSale, skus, value, saleValue, noCost, sold, profit, profitKnown, soldUnknown };
  }, [products, scope]);

  return (
    <section className="kpis kpis--4" aria-label="Umumiy ko'rsatkichlar">
      <div className="kpi">
        <span className="kpi__label">{ownLabel}</span>
        <span className="kpi__value">
          {num(t.own)}
          <span className="kpi__unit">dona</span>
        </span>
        <span className="kpi__hint">
          {num(t.skus)} ta SKU{scope === ALL && warehouseCount > 1 ? ` · ${warehouseCount} ta omborda` : ''}
        </span>
      </div>
      <div className="kpi">
        <span className="kpi__label">Uzumda sotuvda</span>
        <span className="kpi__value">
          {num(t.onSale)}
          <span className="kpi__unit">dona</span>
        </span>
        <span className="kpi__hint">{t.moving > 0 ? `yana ${num(t.moving)} dona yo'lda` : 'Uzum omborida'}</span>
      </div>
      <div className="kpi">
        <span className="kpi__label">Qoldiq qiymati</span>
        <span className="kpi__value">{t.value > 0 ? <MoneyValue n={t.value} /> : '—'}</span>
        {t.noCost > 0 ? (
          <button type="button" className="kpi__link kpi__link--warn" onClick={onShowCosts}>
            {t.value > 0 ? `${num(t.noCost)} SKU'da tannarx yo'q` : 'Tannarxni kiriting'}
          </button>
        ) : (
          <span className="kpi__hint">
            tannarx bo'yicha{t.saleValue > 0 ? ` · sotuv narxida ${compactMoney(t.saleValue)}` : ''}
          </span>
        )}
      </div>
      <div className="kpi">
        <span className="kpi__label">Foyda · 30 kun</span>
        <span className={`kpi__value${t.profit < 0 ? ' is-negative' : ''}`}>{t.profitKnown ? <MoneyValue n={t.profit} /> : '—'}</span>
        <span className="kpi__hint" title="Oxirgi 30 kunda sotilgan dona × (narx − Uzum komissiyasi − tannarx)">
          {t.sold > 0
            ? `${num(t.sold)} dona sotildi${t.soldUnknown > 0 && t.profitKnown ? ` · ${num(t.soldUnknown)} tasi narxsiz` : ''}`
            : 'sotuv yo\'q'}
          {t.sold > 0 && !t.profitKnown && ' · narx va tannarx kerak'}
        </span>
      </div>
    </section>
  );
}

// ---------- Jadval sarlavhasi ----------

function TableHead({
  columns,
  view,
  sort,
  sortIcon,
  onSort,
}: {
  columns: Column[];
  view: View;
  sort: Sort | null;
  sortIcon: (k: SortKey) => IconName;
  onSort: (k: SortKey) => void;
}) {
  // Guruh sarlavhasi ("Uzum omborida", "Bir dona, so'm") — o'z ustunlari ustida.
  const groups: { key: 'uzum' | 'unit'; start: number; span: number }[] = [];
  columns.forEach((c, i) => {
    if (!c.group) return;
    const last = groups[groups.length - 1];
    if (last && last.key === c.group && last.start + last.span === i + 2) last.span += 1;
    else groups.push({ key: c.group, start: i + 2, span: 1 });
  });
  return (
    <div className={`table-head table-head--${view}`} role="toolbar" aria-label="Saralash">
      <button
        type="button"
        className={`sort-btn sort-btn--name${sort?.key === 'name' ? ' is-active' : ''}`}
        onClick={() => onSort('name')}
        aria-label="Nomi bo'yicha saralash"
        aria-pressed={sort?.key === 'name'}
      >
        Mahsulot
        <Icon name={sortIcon('name')} size={12} />
      </button>
      {groups.map((g) => (
        <span key={g.key} className="table-head__group" style={{ gridColumn: `${g.start} / span ${g.span}` }}>
          {GROUP_LABEL[g.key]}
        </span>
      ))}
      {columns.map((c) => {
        const active = sort?.key === c.key;
        return (
          <button
            key={c.key}
            type="button"
            className={`sort-btn sort-btn--${c.key}${active ? ' is-active' : ''}${c.group ? '' : ' sort-btn--solo'}`}
            onClick={() => onSort(c.key)}
            aria-label={`${c.full} bo'yicha saralash`}
            aria-pressed={active}
            title={c.title}
          >
            <Icon name={sortIcon(c.key)} size={12} />
            <span className="sort-btn__label sort-btn__label--wide">{c.head}</span>
            <span className="sort-btn__label sort-btn__label--narrow">{c.short}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- Jadval qatorlari ----------

/** Nol — chiziqcha: ko'zga faqat bor narsa tashlanadi. */
function Dash({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">{label}</span>
    </>
  );
}

function Count({ n }: { n: number }) {
  return n !== 0 ? <>{num(n)}</> : <Dash label="0" />;
}

function RangeValue({ r, signedTone }: { r: Range | null; signedTone?: boolean }) {
  if (!r) return <Dash label="kiritilmagan" />;
  return <span className={signedTone && r.max < 0 ? 'is-negative' : undefined}>{moneyRange(r.min, r.max)}</span>;
}

/** Holat belgisi — faqat muammo bo'lsa. */
function StatusBadge({ status }: { status: Status | null }) {
  if (!status) return null;
  return (
    <span className={`status status--${status.tone}`} title={status.title}>
      {status.label}
    </span>
  );
}

/** Uzum javonida tez tugaydi, omborimda bor — nechta SKU'ni jo'natish kerak. */
function RestockBadge({ variants, single }: { variants: VariantWithStock[]; single: boolean }) {
  const count = variants.filter((v) => !v.archived && needsRestock(v.stock, v.transit, v.forecast)).length;
  if (!count) return null;
  return (
    <span className="status status--info" title="Uzumda bir haftada tugaydi, omboringizda bor — jo'natish vaqti">
      {single ? "Uzumga jo'nating" : `${count} ta Uzumga jo'nating`}
    </span>
  );
}

interface CellOpts {
  view: View;
  columns: Column[];
  metrics: Metrics;
  /** Bitta SKU bo'lsa — narxlarni shu yerda tahrirlash mumkin. */
  variant: VariantWithStock | null;
  ownSlot?: ReactNode;
}

function Cells({ view, columns, metrics: m, variant, ownSlot }: CellOpts) {
  return (
    <span className="product-row__nums">
      {columns.map((c) => {
        let content: ReactNode;
        let zero = false;
        let tone = '';
        switch (c.key) {
          case 'own':
            content = ownSlot ?? <Count n={m.own} />;
            zero = !ownSlot && m.own === 0;
            break;
          case 'transit':
            content = <Count n={m.transit} />;
            zero = m.transit === 0;
            break;
          case 'sale':
            content = <Count n={m.sale} />;
            zero = m.sale === 0;
            break;
          case 'cost':
            content = variant ? <PriceField variant={variant} field="costPrice" /> : <RangeValue r={m.cost} />;
            zero = !variant && !m.cost;
            break;
          case 'price':
            content = variant ? <PriceField variant={variant} field="salePrice" /> : <RangeValue r={m.price} />;
            zero = !variant && !m.price;
            break;
          case 'profit':
            content = <RangeValue r={m.profit} signedTone />;
            zero = !m.profit;
            tone = m.profit && m.profit.max < 0 ? ' num-cell--danger' : '';
            break;
          case 'value':
            content =
              m.value !== null ? (
                <span title={m.noCost ? `${m.noCost} ta SKU'da tannarx yo'q — ular hisobga kirmadi` : undefined}>
                  {compactMoney(m.value)}
                  {m.noCost > 0 && <span className="num-cell__flag">*</span>}
                </span>
              ) : (
                <Dash label="tannarx kiritilmagan" />
              );
            zero = m.value === null;
            break;
        }
        return (
          <span key={c.key} className={`num-cell num-cell--${c.key}${zero ? ' is-zero' : ''}${tone}${view === 'money' ? ' num-cell--money' : ''}`}>
            <small>{c.short}</small>
            <span className="num-cell__value">{content}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Tannarx yoki narx — joyida tahrirlanadi. Bosiladi → maydon; Enter yoki boshqa joyga bosish — saqlash; Esc — bekor. */
function PriceField({ variant: v, field }: { variant: VariantWithStock; field: 'costPrice' | 'salePrice' }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const value = field === 'costPrice' ? v.pricing.cost : v.pricing.price;
  const fromUzum = field === 'salePrice' ? v.pricing.priceSource === 'uzum' : v.costPrice === null && v.pricing.cost !== null;
  const label = field === 'costPrice' ? 'Tannarx' : 'Sotuv narxi';

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  async function commit() {
    const digits = text.replace(/\D/g, '');
    const next = digits === '' ? null : Number(digits);
    setEditing(false);
    if (next === (field === 'costPrice' ? v.costPrice : v.salePrice)) return;
    setSaving(true);
    try {
      await api.updateVariant(v.id, { [field]: next });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <input
        ref={input}
        className="own-input price-input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={`${variantName(v)}: ${label.toLowerCase()}, so'm`}
        value={text}
        placeholder="so'm"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, '').slice(0, 10);
          setText(d ? money(Number(d)) : '');
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`price-btn${value === null ? ' is-empty' : ''}${saving ? ' is-saving' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        setText(field === 'costPrice' ? (v.costPrice !== null ? money(v.costPrice) : '') : v.salePrice !== null ? money(v.salePrice) : '');
        setEditing(true);
      }}
      aria-label={`${label}: ${value !== null ? `${money(value)} so'm` : 'kiritilmagan'}. O'zgartirish`}
      title={fromUzum ? `${label} Uzumdan olingan. Bosib, o'zingiznikini yozing` : `${label}ni o'zgartirish`}
    >
      {value !== null ? (
        <>
          {money(value)}
          {fromUzum && <span className="price-btn__src">Uzum</span>}
        </>
      ) : (
        <span className="price-btn__add">
          <Icon name="plus" size={12} />
          Kiritish
        </span>
      )}
    </button>
  );
}

function ProductCard({
  product: p,
  variants,
  metrics,
  open,
  shopName,
  categoryMeta,
  view,
  columns,
  scope,
  warehouses,
  onToggle,
  onMoney,
}: {
  product: ProductWithStock;
  variants: VariantWithStock[];
  metrics: Metrics;
  open: boolean;
  /** "Barcha do'konlar" ko'rinishida — qaysi do'kondan. */
  shopName?: string;
  /** Toifa tanlanganda: "2 ta SKU". */
  categoryMeta?: string;
  view: View;
  columns: Column[];
  scope: Scope;
  /** Ochiq omborlar. */
  warehouses: { id: string; name: string }[];
  onToggle: () => void;
  onMoney: () => void;
}) {
  const toast = useToast();
  // Ombordagi sonni shu yerning o'zida tahrirlash: qaysi ombor va SKU id → yozilgan son.
  const [edit, setEdit] = useState<{ wh: string; values: Record<string, string> } | null>(null);
  const [saving, setSaving] = useState(false);
  const active = p.variants.filter((v) => !v.archived);
  const single = active.length <= 1;
  const only = active[0] ?? p.variants[0];
  const shown = open || (edit !== null && !single);
  const defaultMeta = single
    ? [only?.attributes.length ? variantName(only) : '', only?.code].filter(Boolean).join(' · ') || null
    : `${active.length} ta SKU`;
  const metaText = [shopName, categoryMeta ?? defaultMeta].filter(Boolean).join(' · ');
  const whName = (id: string) => warehouses.find((w) => w.id === id)?.name ?? 'Asosiy ombor';

  function startEdit(list: VariantWithStock[], wh: string) {
    setEdit((e) => ({
      wh,
      values: { ...(e && e.wh === wh ? e.values : {}), ...Object.fromEntries(list.map((v) => [v.id, String(v.warehouses[wh] ?? 0)])) },
    }));
  }

  const changed = edit
    ? active.filter((v) => edit.values[v.id] !== undefined && edit.values[v.id] !== '' && Number(edit.values[v.id]) !== (v.warehouses[edit.wh] ?? 0))
    : [];

  async function save() {
    if (saving || !edit) return;
    if (!changed.length) {
      setEdit(null);
      return;
    }
    setSaving(true);
    try {
      const result = await api.recordBatch({
        type: 'adjustment',
        location: 'own',
        warehouseId: edit.wh,
        items: changed.map((v) => ({ variantId: v.id, counted: Number(edit.values[v.id]) })),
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
    if (view !== 'stock' || !edit || edit.values[v.id] === undefined) return undefined;
    return (
      <input
        className="own-input"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={`${single ? p.name : variantName(v)}: ${whName(edit.wh)}da nechta`}
        value={edit.values[v.id]}
        autoFocus={Object.keys(edit.values)[0] === v.id}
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
          setEdit((q) => (q ? { ...q, values: { ...q.values, [v.id]: clean } } : q));
        }}
      />
    );
  }

  /** "⋮" menyusi: sonni tahrirlash (bir nechta ombor bo'lsa — har biri alohida) va narxlar. */
  const menuItems = (list: VariantWithStock[]) => {
    if (view === 'money') return [];
    const targets = scope !== ALL ? [scope] : warehouses.length > 1 ? warehouses.map((w) => w.id) : [warehouses[0]?.id ?? MAIN_WAREHOUSE_ID];
    const items: { label: string; icon: IconName; run: () => void }[] = targets.map((wh) => ({
      label: targets.length > 1 || scope !== ALL ? `Sonni tahrirlash: ${whName(wh)}` : 'Ombordagi sonni tahrirlash',
      icon: 'edit',
      run: () => startEdit(list, wh),
    }));
    items.push({ label: 'Tannarx va narx', icon: 'coins', run: onMoney });
    return items;
  };

  const lead = (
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
          <StatusBadge status={statusOf(p.variants)} />
          <RestockBadge variants={p.variants} single={single} />
          {metaText && <span className="row__meta-text">{metaText}</span>}
        </span>
      </span>
    </span>
  );

  const cells = (
    <Cells
      view={view}
      columns={columns}
      metrics={metrics}
      variant={single && view === 'money' ? (only ?? null) : null}
      ownSlot={single && only ? field(only) : undefined}
    />
  );
  const items = menuItems(active);

  return (
    <li className={`card-item${edit ? ' is-editing' : ''}${shown && !single ? ' is-open' : ''}`}>
      <div className="card-item__head">
        {/* Kartochka bosilsa — faqat SKU'lari ochiladi/yopiladi. Bitta SKU'li kartochka bosilmaydi. */}
        {single ? (
          <div className="row product-row">
            {lead}
            {cells}
          </div>
        ) : (
          // Ko'p SKU'li kartochka qatorida tahrirlanadigan maydon yo'q — butun qator bitta tugma.
          <button type="button" className="row row--button product-row" onClick={onToggle} aria-expanded={shown}>
            {lead}
            {cells}
          </button>
        )}
        {items.length > 0 ? <RowMenu label={p.name} items={items} /> : <span className="row-menu-spacer" aria-hidden="true" />}
      </div>
      {shown && !single && (
        <ul className="variant-rows" role="list">
          {variants.map((v) => {
            const vItems = menuItems([v]);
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
                        <StatusBadge status={statusOf([v])} />
                        <RestockBadge variants={[v]} single />
                        {v.code && <span className="row__code">{v.code}</span>}
                      </span>
                    </span>
                  </span>
                  <Cells view={view} columns={columns} metrics={metricsOf([v], scope)} variant={view === 'money' ? v : null} ownSlot={field(v)} />
                </div>
                {vItems.length > 0 ? <RowMenu label={variantName(v)} items={vItems} /> : <span className="row-menu-spacer" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
      {edit && view === 'stock' && (
        <div className="card-edit-bar">
          <span className="card-edit-bar__text">
            {changed.length ? `${changed.length} ta SKU o'zgaradi` : `«${whName(edit.wh)}» omboridagi haqiqiy sonni yozing`}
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
            {items.map((it, i) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className="menu__item"
                autoFocus={i === 0}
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
