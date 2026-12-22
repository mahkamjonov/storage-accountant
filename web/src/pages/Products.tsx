// Ombor — asosiy sahifa: har bir mahsulotdan nechta bor (omborimda, Uzumda, yo'lda) yoki narxi va foydasi.
// Tepadagi katta tugmalar ham son, ham filtr. Kartochka bosilsa — SKU'lari ochiladi.
// Qalamchali son bosilsa — shu yerning o'zida yoziladi va "Saqlash" bilan saqlanadi.
// Excel: ro'yxatni yuklab olish va fayldan tannarx, narx, omborimdagi sonni yangilash (./products/ImportDialog.tsx).
// "Omborga qo'shish" — alohida sahifa (./Receive.tsx).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { ProductWithStock, VariantWithStock } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, moneyRange, num, timeAgo, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { useUzumSync } from '../uzumSync.ts';
import { downloadBlob } from '../xlsx.ts';
import { exportProducts } from './products/excel.ts';
import { ImportDialog } from './products/ImportDialog.tsx';
import { ProfitSlip } from './products/ProfitSlip.tsx';
import { TaxLine } from './products/TaxLine.tsx';
import { useDraft } from './receive/draft.ts';
import {
  activeVariants,
  groupsFor,
  inGroup,
  lossStatus,
  metricsOf,
  moneyTotals,
  profitOf,
  SORTS,
  sortBy,
  statusOf,
  type Group,
  type Range,
  type SortId,
  type Status,
  type View,
} from './products/model.ts';

const VIEW_KEY = 'slotbox.products.view';

function storedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'money' ? 'money' : 'stock';
  } catch {
    return 'stock';
  }
}

// ---------- Sahifa ----------

export function ProductsPage() {
  const { shop, shops, uzumLinked, allShops } = useShop();
  const [query, setQuery] = useState('');
  // Hisobotlardagi "Tannarxni kiritish" to'g'ri kerakli ko'rinishni ochadi.
  const from = useLocation().state as { view?: View; group?: Group } | null;
  const [view, setViewState] = useState<View>(() => from?.view ?? storedView());
  const [picked, setPicked] = useState<Group>(from?.group ?? 'all');
  const tax = useTax();
  const [sort, setSort] = useState<SortId>('urgent');
  // Foydalanuvchi o'zi bosgan kartochkalar (odatdagi holatdan teskarisi).
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const navigate = useNavigate();
  const draft = useDraft();
  const state = useAsync(() => api.products({ all: allShops }), [allShops]);
  const uzum = useAsync(() => (uzumLinked || allShops ? api.uzumStatus() : Promise.resolve(null)), [shop?.id, uzumLinked, allShops]);
  const { syncing, sync } = useUzumSync(() => {
    uzum.reload();
    state.reload();
  });
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const shopName = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);
  const uzumShops = useMemo(() => new Set(shops.filter((s) => s.uzumShopId != null).map((s) => s.id)), [shops]);
  const isUzum = (p: ProductWithStock) => uzumShops.has(p.shopId);
  // "Yo'lda" va "Uzumda tugagan" — Uzum do'konlarida (barcha do'konlar ko'rinishida — Uzum do'koni bo'lsa).
  const anyUzum = allShops ? uzumShops.size > 0 : uzumLinked;
  const groups = groupsFor(view, anyUzum);
  const group = groups.some((g) => g.id === picked) ? picked : 'all';
  const variantsIn = (p: ProductWithStock, g: Group) => activeVariants(p).filter((v) => inGroup(v, g, isUzum(p), tax.rate));

  function setView(v: View) {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // shaxsiy rejimda saqlanmasa ham ishlayveradi
    }
  }

  function pick(g: Group) {
    setPicked(g);
    setToggled(new Set());
  }

  // Qidiruv boshlanganda yoki tozalanganda ochiq kartochkalar unutiladi: mos SKU'lar doim ko'rinadi.
  function search(text: string) {
    if ((text.trim() === '') !== (query.trim() === '')) setToggled(new Set());
    setQuery(text);
  }

  const searching = query.trim() !== '';
  const filtered = group !== 'all' || searching;
  const visible = sortBy(
    products.filter((p) => (group === 'all' || variantsIn(p, group).length > 0) && matchesVariant(p, null, query)),
    sort,
    (p) => ({ name: p.name, variants: activeVariants(p), uzum: isUzum(p) }),
  );
  const skusFor = (p: ProductWithStock) => {
    const list = variantsIn(p, group);
    const found = searching ? list.filter((v) => matchesVariant(p, v, query)) : list;
    return sortBy(found.length ? found : list, sort, (v) => ({ name: variantName(v), variants: [v], uzum: isUzum(p) }));
  };

  const loaded = !(state.loading && !state.data) && !state.error && tax.loaded;
  const uzumStatus = uzum.data;
  const busy = syncing || !!uzumStatus?.running;

  return (
    <div className="page stock-page">
      <PageHeader
        title="Ombor"
        subtitle={
          <div className="stock-meta">
            <ScopePicker />
            {uzumStatus?.configured && (
              <>
                {uzumStatus.lastError && !busy && (
                  <Link to="/profil" className="stock-meta__error">
                    Uzum bilan bog'lanishda muammo
                  </Link>
                )}
                <button type="button" className="stock-sync" onClick={sync} disabled={busy} title="Uzumdan hozir yangilash">
                  <Icon name="sync" size={18} className={busy ? 'spin' : undefined} />
                  <span>
                    {busy
                      ? 'Yangilanmoqda…'
                      : uzumStatus.lastError
                        ? 'Qayta urinish'
                        : uzumStatus.lastSyncAt
                          ? `${timeAgo(uzumStatus.lastSyncAt)} yangilandi`
                          : 'Uzumdan yangilash'}
                  </span>
                </button>
              </>
            )}
          </div>
        }
        actions={
          <>
            <ExcelMenu
              disabled={!loaded || products.length === 0}
              onExport={() => {
                const { blob, filename } = exportProducts(products, allShops ? (p) => shopName.get(p.shopId) : undefined, tax.rate);
                downloadBlob(blob, filename);
              }}
              onImport={() => setImporting(true)}
            />
            <button
              type="button"
              className="btn btn--primary stock-add"
              onClick={() => navigate('/mahsulotlar/kirim')}
              disabled={!loaded || products.length === 0}
              title={draft.order.length ? 'Saqlanmagan kirim bor — davom ettirish' : undefined}
            >
              <Icon name="plus" size={18} />
              Omborga qo'shish
              {draft.order.length > 0 && <span className="btn__badge">{num(draft.order.length)}</span>}
            </button>
          </>
        }
      />

      {!loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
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
      ) : (
        <>
          <div className="stock-tiles" role="group" aria-label="Qaysi mahsulotlar ko'rinsin">
            {groups.map((g) => {
              const n = g.id === 'all' ? products.length : products.filter((p) => variantsIn(p, g.id).length > 0).length;
              return (
                <button key={g.id} type="button" className={`stock-tile stock-tile--${g.id}${n ? '' : ' is-zero'}`} aria-pressed={group === g.id} onClick={() => pick(g.id)}>
                  <span className="stock-tile__name">{g.label}</span>
                  <span className="stock-tile__count">
                    <strong>{num(n)}</strong> ta mahsulot
                  </span>
                </button>
              );
            })}
          </div>

          {/* Qidiruv ro'yxat surilganda tepada qoladi. */}
          <div className="stock-toolbar">
            <SearchInput value={query} onChange={search} placeholder="Mahsulot nomini yozing" />
            <div className="stock-switch" role="group" aria-label="Nimani ko'rsatish">
              {(
                [
                  ['stock', 'Nechta bor'],
                  ['money', 'Narx va foyda'],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {view === 'money' && <TaxLine tax={tax} />}

          {visible.length === 0 ? (
            <Empty
              title={searching ? `"${query}" bo'yicha hech narsa topilmadi` : group === 'nocost' ? "Hamma SKU'da tannarx bor" : group === 'loss' ? "Zararga sotilayotgan mahsulot yo'q" : "Bunday mahsulot yo'q"}
              action={
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => {
                    pick('all');
                    setQuery('');
                  }}
                >
                  Hammasini ko'rsatish
                </button>
              }
            >
              {searching ? "Nomning bir qismini yoki artikulni yozib ko'ring." : undefined}
            </Empty>
          ) : (
            <>
              <div className="stock-summary">
                <Summary view={view} variants={visible.flatMap(activeVariants)} all={visible.length === products.length} uzum={anyUzum} taxRate={tax.rate} />
                <label className="stock-sort">
                  Tartibi
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortId)}>
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <ul className="stock-list" role="list">
                {visible.map((p) => {
                  const multi = activeVariants(p).length > 1;
                  return (
                    <ProductCard
                      key={p.id}
                      product={p}
                      variants={skusFor(p)}
                      // Filtr yoki qidiruvda mos SKU'lar darrov ko'rinadi.
                      open={multi && toggled.has(p.id) !== filtered}
                      shopName={allShops ? shopName.get(p.shopId) : undefined}
                      view={view}
                      taxRate={tax.rate}
                      uzum={isUzum(p)}
                      transit={anyUzum}
                      onToggle={() =>
                        setToggled((prev) => {
                          const next = new Set(prev);
                          if (!next.delete(p.id)) next.add(p.id);
                          return next;
                        })
                      }
                    />
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      <ImportDialog open={importing} products={products} onClose={() => setImporting(false)} />
    </div>
  );
}

/** Jami — oddiy gap bilan. Hisobga kirmagani bo'lsa, ochiq aytiladi. */
function Summary({ view, variants, all, uzum, taxRate }: { view: View; variants: VariantWithStock[]; all: boolean; uzum: boolean; taxRate: number | null }) {
  const lead = all ? 'Hammasi' : "Ko'rinib turgani";
  if (view === 'stock') {
    const m = metricsOf(variants);
    return (
      <p className="stock-summary__text" aria-live="polite">
        {lead}: omboringizda <b>{num(m.own)}</b> dona, Uzumda <b>{num(m.sale)}</b> dona
        {uzum && (
          <>
            , yo'lda <b>{num(m.transit)}</b> dona
          </>
        )}
        .
      </p>
    );
  }
  const t = moneyTotals(variants, taxRate);
  return (
    <div className="stock-summary__text" aria-live="polite">
      <p>
        {t.profit !== null ? (
          <>
            Oxirgi 30 kunda {all ? 'tovarlardan' : "ko'rinib turganlardan"} {t.profit < 0 ? 'zarar' : 'foyda'} <b className="nowrap">{money(Math.abs(t.profit))} so'm</b>.
          </>
        ) : (
          t.noCost > 0 && "Tannarxni kiriting, foyda o'zi hisoblanadi."
        )}
        {t.noCost > 0 && t.profit !== null && ` ${num(t.noCost)} ta SKU'da tannarx yo'q, ular qo'shilmagan.`}
        {t.unknownUnits > 0 && ` ${num(t.unknownUnits)} dona sotuvning summasi hali noma'lum.`}
        {t.worth > 0 && (
          <>
            {' '}
            {all ? 'Tovaringiz' : 'Shu tovarlar'} tannarxi <b className="nowrap">{compactMoney(t.worth)} so'm</b>.
          </>
        )}
      </p>
      <small>
        Pastdagi narxlar 1 dona uchun, so'mda. Foydadan {uzum && 'komissiya, yetkazish'}
        {taxRate ? `${uzum ? ', ' : ''}soliq va tannarx` : `${uzum ? ' va ' : ''}tannarx`} ayirilgan.
        {taxRate === null && ' Soliq hali ayirilmagan.'}
        {uzum && ' Saqlash haqi va reklama Hisobotlardagi oylik foydadan ayiriladi.'}
      </small>
    </div>
  );
}

// ---------- Mahsulot kartochkasi ----------

type Field = 'own' | 'cost' | 'price';
const fieldKey = (v: VariantWithStock, f: Field) => `${v.id}:${f}`;
const current = (v: VariantWithStock, f: Field) => (f === 'own' ? v.stock.own : f === 'cost' ? v.pricing.cost : v.pricing.price);
const digitsOf = (text: string) => text.replace(/\D/g, '');

const FIELD_NAME: Record<Field, string> = { own: 'omborimda nechta', cost: "tannarxi, so'm", price: "sotuv narxi, so'm" };
const FIELD_HINT: Record<Field, string> = {
  own: 'Omboringizdagi haqiqiy sonni yozing.',
  cost: "1 dona sizga necha so'mga tushganini yozing.",
  price: "1 donaning narxini so'mda yozing. Bo'sh qolsa, Uzumdagi narx olinadi.",
};

function ProductCard({
  product: p,
  variants,
  open,
  shopName,
  view,
  taxRate,
  uzum,
  transit,
  onToggle,
}: {
  product: ProductWithStock;
  variants: VariantWithStock[];
  open: boolean;
  /** "Barcha do'konlar" ko'rinishida — qaysi do'kondan. */
  shopName?: string;
  view: View;
  taxRate: number | null;
  uzum: boolean;
  /** "Yo'lda" soni ko'rsatiladi. */
  transit: boolean;
  onToggle: () => void;
}) {
  const toast = useToast();
  // Tahrirlanayotgan maydonlar: "SKU:maydon" → yozilgan matn. Bir nechtasini yozib, birdan saqlash mumkin.
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [last, setLast] = useState<Field>('own');
  const [saving, setSaving] = useState(false);
  /** "Nega?" ochilgan SKU. */
  const [why, setWhy] = useState<string | null>(null);
  const active = activeVariants(p);
  const single = active.length <= 1;
  const only = active[0];
  // Yozib turilgan son yashirinib qolmasin.
  const shown = !single && (open || edit !== null);
  const list = edit ? [...variants, ...active.filter((v) => !variants.includes(v) && Object.keys(edit).some((k) => k.startsWith(`${v.id}:`)))] : variants;
  const status = view === 'stock' ? statusOf(active, uzum) : lossStatus(active, taxRate);
  const meta = [shopName, single ? [only?.attributes.length ? variantName(only) : '', only?.code].filter(Boolean).join(' · ') : `${active.length} ta SKU`]
    .filter(Boolean)
    .join(' · ');

  const changes = edit
    ? active.flatMap((v) =>
        (['own', 'cost', 'price'] as const).flatMap((f) => {
          const text = edit[fieldKey(v, f)];
          if (text === undefined) return [];
          const value = digitsOf(text) === '' ? null : Number(digitsOf(text));
          // Bo'sh son — o'zgarish emas; bo'sh narx yoki tannarx — o'chirish.
          if (value === current(v, f) || (f === 'own' && value === null)) return [];
          return [{ v, f, value }];
        }),
      )
    : [];

  async function save() {
    if (saving || !edit) return;
    if (!changes.length) return setEdit(null);
    setSaving(true);
    try {
      const counts = changes.filter((c) => c.f === 'own');
      const prices = new Map<string, { variantId: string; costPrice?: number | null; salePrice?: number | null }>();
      const before = new Map<string, { variantId: string; costPrice?: number | null; salePrice?: number | null }>();
      for (const { v, f, value } of changes) {
        if (f === 'own') continue;
        const key = f === 'cost' ? 'costPrice' : 'salePrice';
        prices.set(v.id, { ...prices.get(v.id), variantId: v.id, [key]: value });
        before.set(v.id, { ...before.get(v.id), variantId: v.id, [key]: v[key] });
      }
      if (prices.size) await api.updatePrices([...prices.values()]);
      const ids = counts.length
        ? (
            await api.recordBatch({
              type: 'adjustment',
              location: 'own',
              items: counts.map((c) => ({ variantId: c.v.id, counted: c.value! })),
            })
          ).movements.map((m) => m.id)
        : [];
      toast.show({
        tone: 'ok',
        message: 'Saqlandi',
        action: {
          label: 'Qaytarish',
          run: async () => {
            if (ids.length) await api.voidBatch(ids);
            if (before.size) await api.updatePrices([...before.values()]);
            return 'Avvalgi holatga qaytarildi';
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

  function editable(v: VariantWithStock, f: Field) {
    const key = fieldKey(v, f);
    const value = current(v, f);
    const text = edit?.[key];
    const name = `${single ? p.name : variantName(v)}, ${FIELD_NAME[f]}`;
    if (text === undefined) {
      return (
        <button
          type="button"
          className={`stock-edit${value === null ? ' is-empty' : ''}`}
          aria-label={`${name}: ${value === null ? 'kiritilmagan' : num(value)}. O'zgartirish`}
          onClick={() => {
            setLast(f);
            setEdit((e) => ({ ...e, [key]: value === null ? '' : f === 'own' ? String(value) : money(value) }));
          }}
        >
          {value === null ? 'Kiriting' : num(value)}
          <Icon name="edit" size={15} />
        </button>
      );
    }
    return (
      <input
        className="stock-input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={name}
        value={text}
        disabled={saving}
        autoFocus
        onFocus={(e) => {
          setLast(f);
          e.currentTarget.select();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void save();
          } else if (e.key === 'Escape') setEdit(null);
        }}
        onChange={(e) => {
          const d = digitsOf(e.target.value).slice(0, f === 'own' ? 7 : 9);
          setEdit((q) => (q ? { ...q, [key]: d === '' ? '' : f === 'own' ? String(Number(d)) : money(Number(d)) } : q));
        }}
      />
    );
  }

  function whyButton(v: VariantWithStock) {
    const open = why === v.id;
    return (
      <button
        type="button"
        className="text-link stock-why"
        aria-expanded={open}
        aria-controls={`slip-${v.id}`}
        aria-label={`${single ? p.name : variantName(v)}: foyda qanday hisoblangani`}
        onClick={() => setWhy(open ? null : v.id)}
      >
        {open ? 'Yopish' : 'Nega?'}
      </button>
    );
  }
  const slip = (v: VariantWithStock | undefined) =>
    view === 'money' && v && why === v.id && profitOf(v, taxRate) !== null && <ProfitSlip id={`slip-${v.id}`} variant={v} taxRate={taxRate} />;

  /** Uchta son — har birining ustida nomi. `v` berilsa, qalamchali sonlar tahrirlanadi. */
  function numbers(of: VariantWithStock[], v: VariantWithStock | null) {
    const m = metricsOf(of, taxRate);
    const loss = !!m.profit && m.profit.min < 0;
    return (
      <span className={`stock-nums stock-nums--${view}`}>
        {view === 'stock' ? (
          <>
            <Num label="Omborimda" zero={!v && m.own === 0}>
              {v ? editable(v, 'own') : num(m.own)}
            </Num>
            <Num label="Uzumda" zero={m.sale === 0 && !uzum} danger={uzum && m.sale === 0}>
              {num(m.sale)}
            </Num>
            {transit && (
              <Num label="Yo'lda" zero={m.transit === 0}>
                {num(m.transit)}
              </Num>
            )}
          </>
        ) : (
          <>
            <Num label="Tannarxi" zero={!v && !m.cost}>
              {v ? editable(v, 'cost') : rangeText(m.cost)}
            </Num>
            <Num label="Sotuv narxi" zero={!v && !m.price}>
              {v ? editable(v, 'price') : rangeText(m.price)}
            </Num>
            <Num label={loss && m.profit!.max < 0 ? 'Zarar' : 'Foyda'} zero={!m.profit} danger={loss} good={!!m.profit && m.profit.min > 0} after={v && m.profit && whyButton(v)}>
              {rangeText(m.profit)}
            </Num>
          </>
        )}
      </span>
    );
  }

  const head = (
    <>
      <span className={`stock-row__chevron${shown ? ' is-open' : ''}`} aria-hidden="true">
        {!single && <Icon name="expand" size={18} />}
      </span>
      <Thumb src={p.image} />
      <span className="stock-row__text">
        <span className="stock-row__name clamp-2" title={p.name}>
          {p.name}
        </span>
        <StatusText status={status} />
        {meta && <span className="stock-row__meta">{meta}</span>}
      </span>
      {numbers(active, single && only ? only : null)}
    </>
  );

  return (
    <li className="stock-card">
      {/* Kartochka bosilsa — SKU'lari ochiladi yoki yopiladi. Bitta SKU'li kartochkada ochiladigan narsa yo'q. */}
      {single ? (
        <div className="stock-row">
          {head}
          {slip(only)}
        </div>
      ) : (
        <button type="button" className="stock-row stock-row--button" onClick={onToggle} aria-expanded={shown}>
          {head}
        </button>
      )}
      {shown && (
        <ul className="stock-skus" role="list">
          {list.map((v) => (
            <li key={v.id} className="stock-row stock-row--sku">
              <span className="stock-row__chevron" aria-hidden="true" />
              <Thumb src={v.image} />
              <span className="stock-row__text">
                <span className="stock-row__name clamp-2" title={variantName(v)}>
                  {variantName(v)}
                </span>
                <StatusText status={view === 'stock' ? statusOf([v], uzum) : lossStatus([v], taxRate)} />
                {v.code && <span className="stock-row__meta">{v.code}</span>}
              </span>
              {numbers([v], v)}
              {slip(v)}
            </li>
          ))}
        </ul>
      )}
      {edit && (
        <div className="stock-save">
          <span className="stock-save__text">{FIELD_HINT[last]}</span>
          <button type="button" className="btn btn--secondary" onClick={() => setEdit(null)} disabled={saving}>
            Bekor qilish
          </button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={saving}>
            <Icon name="check" size={18} />
            {saving ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        </div>
      )}
    </li>
  );
}

const rangeText = (r: Range | null) => (r ? moneyRange(r.min, r.max) : "yo'q");

function Num({ label, zero, danger, good, after, children }: { label: string; zero?: boolean; danger?: boolean; good?: boolean; after?: ReactNode; children: ReactNode }) {
  return (
    <span className={`stock-num${zero ? ' is-zero' : ''}${danger ? ' is-danger' : ''}${good ? ' is-good' : ''}`}>
      <small>{label}</small>
      <span className="stock-num__value">{children}</span>
      {after}
    </span>
  );
}

function StatusText({ status }: { status: Status | null }) {
  return status && <span className={`stock-row__status is-${status.tone}`}>{status.label}</span>;
}

/** "Excel" tugmasi: ro'yxatni yuklab olish yoki fayldan yangilash. Menyu sahifa ustida (fixed) chiziladi. */
function ExcelMenu({ disabled, onExport, onImport }: { disabled: boolean; onExport: () => void; onImport: () => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const items: { label: string; hint: string; icon: IconName; run: () => void }[] = [
    { label: "Excel'ga yuklab olish", hint: 'Barcha SKU: qoldiq, narx, tannarx', icon: 'download', run: onExport },
    { label: "Excel'dan yuklash", hint: 'Tannarx, narx yoki omborimdagi sonni yangilash', icon: 'upload', run: onImport },
  ];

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
        className="btn btn--secondary stock-excel"
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        disabled={disabled}
        onClick={() => {
          const r = btn.current!.getBoundingClientRect();
          setPos(pos ? null : { top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
        }}
      >
        <Icon name="sheet" size={18} />
        Excel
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
                <span className="menu__text">
                  {it.label}
                  <small>{it.hint}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
