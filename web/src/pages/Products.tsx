// Bitta ro'yxat, ikki sahifa: Ombor (`stock`) — nechta bor (omborimda, Uzumda, yo'lda); "Narx va foyda" (`money`) — tannarx, narx, foyda.
// Tepadagi katta tugmalar ham son, ham filtr. Kartochka bosilsa — SKU'lari ochiladi.
// Qalamchali son bosilsa — o'sha SKU ostida yozish qatori ochiladi (./products/QuickEdit.tsx).
// Excel: ro'yxatni yuklab olish va fayldan tannarx, narx, omborimdagi sonni yangilash (./products/ImportDialog.tsx).
// "Omborga qo'shish" — oyna (./receive/ReceiveDialog.tsx).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ProductWithStock, VariantWithStock } from '../../../domain/index.ts';
import { api, type PriceItem } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../components/ui.tsx';
import { money, moneyRange, num, timeAgo, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { useUzumSync } from '../uzumSync.ts';
import { downloadBlob } from '../xlsx.ts';
import { exportProducts } from './products/excel.ts';
import { ImportDialog } from './products/ImportDialog.tsx';
import { PriceDialog } from './products/PriceDialog.tsx';
import { ProfitSlip } from './products/ProfitSlip.tsx';
import { editValue, QuickEdit, type Edit, type Field } from './products/QuickEdit.tsx';
import { TaxLine } from './products/TaxLine.tsx';
import { useDraft } from './receive/draft.ts';
import { ReceiveDialog } from './receive/ReceiveDialog.tsx';
import {
  activeVariants,
  groupsFor,
  inGroup,
  lossStatus,
  metricsOf,
  profitOf,
  sortsFor,
  sortBy,
  statusOf,
  type Group,
  type Range,
  type SortId,
  type Status,
  type View,
} from './products/model.ts';

// ---------- Sahifa ----------

export function ProductsPage({ view }: { view: View }) {
  const { shop, shops, uzumLinked, allShops } = useShop();
  const [query, setQuery] = useState('');
  // Hisobotlardagi "Tannarxni kiritish" to'g'ri kerakli ro'yxatni ochadi.
  const from = useLocation().state as { group?: Group; receive?: boolean } | null;
  const [picked, setPicked] = useState<Group>(from?.group ?? 'all');
  const tax = useTax();
  const [sort, setSort] = useState<SortId>(sortsFor(view)[0]!.id);
  // Foydalanuvchi o'zi bosgan kartochkalar (odatdagi holatdan teskarisi).
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [receiving, setReceiving] = useState(from?.receive === true);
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
  // Tannarx yozilganda foyda o'zgaradi — kartochka joyidan sakrab ketmasin: tartib filtr yoki saralash o'zgarguncha turadi.
  const order = useRef<{ key: string; rank: Map<string, number> }>({ key: '', rank: new Map() });
  const orderKey = [sort, group, query, allShops, shop?.id, !!state.data, tax.loaded].join('/');
  if (order.current.key !== orderKey) order.current = { key: orderKey, rank: new Map() };
  const steady = <T extends { id: string }>(list: T[]): T[] => {
    const { rank } = order.current;
    for (const x of list) if (!rank.has(x.id)) rank.set(x.id, rank.size);
    return [...list].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  };
  const visible = steady(sortBy(
    products.filter((p) => (group === 'all' || variantsIn(p, group).length > 0) && matchesVariant(p, null, query)),
    sort,
    (p) => ({ name: p.name, variants: activeVariants(p), uzum: isUzum(p) }),
    tax.rate,
  ));
  const skusFor = (p: ProductWithStock) => {
    const list = variantsIn(p, group);
    const found = searching ? list.filter((v) => matchesVariant(p, v, query)) : list;
    return steady(sortBy(found.length ? found : list, sort, (v) => ({ name: variantName(v), variants: [v], uzum: isUzum(p) }), tax.rate));
  };

  // Oynada yozilib, hali saqlanmagan SKU'lar.
  const waiting = products.reduce((n, p) => n + activeVariants(p).filter((v) => draft.lines[v.id]).length, 0);
  const loaded = !(state.loading && !state.data) && !state.error && tax.loaded;
  const uzumStatus = uzum.data;
  const busy = syncing || !!uzumStatus?.running;

  return (
    <div className="page stock-page">
      <PageHeader
        title={view === 'money' ? 'Narx va foyda' : 'Ombor'}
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
            {view === 'stock' && (
              <button
                type="button"
                className="btn btn--primary stock-add"
                onClick={() => setReceiving(true)}
                disabled={!loaded || products.length === 0}
                title={waiting ? 'Saqlanmagan kirim bor — davom ettirish' : undefined}
              >
                <Icon name="plus" size={18} />
                Omborga qo'shish
                {waiting > 0 && <span className="btn__badge">{num(waiting)}</span>}
              </button>
            )}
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
          {view === 'money' && <TaxLine tax={tax} />}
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
          </div>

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
                {view === 'money' ? (
                  <p className="stock-summary__text">
                    Hammasi 1 dona uchun, so'mda. Saqlash va reklama ayirilmagan, umumiy foyda <Link to="/hisobotlar">Hisobotlarda</Link>.
                  </p>
                ) : (
                  <Summary variants={visible.flatMap(activeVariants)} all={visible.length === products.length} uzum={anyUzum} />
                )}
                <label className="stock-sort">
                  Tartibi
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortId)}>
                    {sortsFor(view).map((s) => (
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
      {view === 'stock' && <ReceiveDialog open={receiving && loaded} products={products} shopName={allShops ? (id) => shopName.get(id) : undefined} onClose={() => setReceiving(false)} />}
    </div>
  );
}

/** Jami — oddiy gap bilan. */
function Summary({ variants, all, uzum }: { variants: VariantWithStock[]; all: boolean; uzum: boolean }) {
  const m = metricsOf(variants);
  return (
    <p className="stock-summary__text" aria-live="polite">
      {all ? 'Hammasi' : "Ko'rinib turgani"}: omboringizda <b>{num(m.own)}</b> dona, Uzumda <b>{num(m.sale)}</b> dona
      {uzum && (
        <>
          , yo'lda <b>{num(m.transit)}</b> dona
        </>
      )}
      .
    </p>
  );
}

// ---------- Mahsulot kartochkasi ----------

const current = (v: VariantWithStock, f: Field) => (f === 'own' ? v.stock.own : f === 'cost' ? v.pricing.cost : v.pricing.price);

const FIELD_NAME: Record<Field, string> = { own: 'omborimda nechta', cost: "tannarxi, so'm", price: "sotuv narxi, so'm" };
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
  /** Ochiq yozish qatori: bir vaqtda bitta. */
  const [edit, setEdit] = useState<Edit | null>(null);
  const [saving, setSaving] = useState(false);
  /** "Narxni sinash" ochilgan SKU. */
  const [why, setWhy] = useState<string | null>(null);
  /** Uzumdagi narxi o'zgartirilayotgan SKU. */
  const [pricing, setPricing] = useState<VariantWithStock | null>(null);
  const active = activeVariants(p);
  const single = active.length <= 1;
  const only = active[0];
  // Yozib turilgan son yashirinib qolmasin.
  const shown = !single && (open || edit !== null);
  const list = edit ? [...variants, ...active.filter((v) => !variants.includes(v) && v.id === edit.id)] : variants;
  const status = view === 'stock' ? statusOf(active, uzum) : lossStatus(active, taxRate);
  const meta = [shopName, single ? [only?.attributes.length ? variantName(only) : '', only?.code].filter(Boolean).join(' · ') : `${active.length} ta SKU`]
    .filter(Boolean)
    .join(' · ');

  const editing = edit && active.find((v) => v.id === edit.id);
  const value = edit && editValue(edit);
  // Bo'sh son — o'zgarish emas; bo'sh narx yoki tannarx — o'chirish.
  const targets =
    !edit || !editing || (edit.field === 'own' && value === null)
      ? []
      : (edit.field === 'cost' && edit.every ? active : [editing]).filter((v) => value !== current(v, edit.field));
  // Tannarx avval ham bo'lgan: yangisi faqat bugundanmi yoki oldingi sotuvlarga hammi — so'raladi.
  const recost = edit?.field === 'cost' && value !== null && targets.some((v) => v.costPrice !== null);

  const openEdit = (v: VariantWithStock, field: Field) => {
    const n = current(v, field);
    setEdit({ id: v.id, field, text: n === null ? '' : field === 'own' ? String(n) : money(n), past: false, every: false });
  };

  /** Saqlaydi. `next` — boshqa qalamcha bosilgan bo'lsa, keyin o'sha ochiladi; bo'lmasa tannarxi yo'q keyingi SKU. */
  async function save(next?: { v: VariantWithStock; field: Field }) {
    if (saving || !edit) return;
    const follow = () => (next ? openEdit(next.v, next.field) : setEdit(null));
    if (!targets.length) return follow();
    const { field } = edit;
    setSaving(true);
    try {
      let undo: () => Promise<unknown>;
      if (field === 'own') {
        const { movements } = await api.recordBatch({ type: 'adjustment', location: 'own', items: targets.map((v) => ({ variantId: v.id, counted: value! })) });
        undo = () => api.voidBatch(movements.map((m) => m.id));
      } else {
        const key = field === 'cost' ? 'costPrice' : 'salePrice';
        const saved = await api.updatePrices(targets.map((v): PriceItem => ({ variantId: v.id, [key]: value, ...(recost && edit.past ? { costForAll: true } : {}) })));
        const before = targets.map((v): PriceItem => {
          const costHistory = saved.costHistory?.[v.id];
          return { variantId: v.id, [key]: v[key], ...(costHistory ? { costHistory } : {}) };
        });
        undo = () => api.updatePrices(before);
      }
      toast.show({
        tone: 'ok',
        message: targets.length > 1 ? `${num(targets.length)} ta SKU saqlandi` : 'Saqlandi',
        action: {
          label: 'Qaytarish',
          run: async () => {
            await undo();
            return 'Avvalgi holatga qaytarildi';
          },
        },
      });
      const i = list.findIndex((v) => v.id === edit.id);
      const empty = field === 'cost' && value !== null && current(editing!, 'cost') === null ? list.slice(i + 1).find((v) => v.pricing.cost === null && !targets.includes(v)) : undefined;
      if (!next && empty) openEdit(empty, 'cost');
      else follow();
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  function editable(v: VariantWithStock, f: Field) {
    const n = current(v, f);
    const open = edit?.id === v.id && edit.field === f;
    const name = `${single ? p.name : variantName(v)}, ${FIELD_NAME[f]}`;
    return (
      <button
        type="button"
        className={`stock-edit${n === null ? ' is-empty' : ''}${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-label={`${name}: ${n === null ? 'kiritilmagan' : num(n)}. O'zgartirish`}
        disabled={saving}
        // Boshqa sonni yozib turib bosilsa, avvalgisi saqlanadi — yozilgan narsa yo'qolmaydi.
        onClick={() => (open ? setEdit(null) : edit ? void save({ v, field: f }) : openEdit(v, f))}
      >
        {n === null ? 'Kiriting' : num(n)}
        <Icon name="edit" size={15} />
      </button>
    );
  }

  const editor = (v: VariantWithStock | undefined) =>
    edit &&
    v?.id === edit.id && (
      <QuickEdit
        key={`${v.id}:${edit.field}`}
        edit={edit}
        variant={v}
        name={`${single ? p.name : variantName(v)}, ${FIELD_NAME[edit.field]}`}
        skus={active.length}
        recost={recost}
        taxRate={taxRate}
        saving={saving}
        onChange={setEdit}
        onSave={() => void save()}
        onClose={() => setEdit(null)}
      />
    );

  function whyButton(v: VariantWithStock) {
    const open = why === v.id;
    return (
      <button
        type="button"
        className="text-link stock-why"
        aria-expanded={open}
        aria-controls={`slip-${v.id}`}
        aria-label={`${single ? p.name : variantName(v)}: hisobi va boshqa narxni sinab ko'rish`}
        onClick={() => setWhy(open ? null : v.id)}
      >
        {open ? 'Yopish' : 'Narxni sinash'}
      </button>
    );
  }
  const priceButton = (v: VariantWithStock) => (
    <button type="button" className="stock-edit" aria-haspopup="dialog" aria-label={`${single ? p.name : variantName(v)}: narxi ${num(v.pricing.price ?? 0)}. O'zgartirish`} onClick={() => setPricing(v)}>
      {num(v.pricing.price ?? 0)}
      <Icon name="edit" size={15} />
    </button>
  );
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
              {!v ? rangeText(m.price) : v.pricing.priceSource === 'uzum' ? priceButton(v) : editable(v, 'price')}
            </Num>
            <Num label={loss && m.profit!.max < 0 ? 'Zarar' : 'Foyda'} zero={!m.profit} danger={loss} good={!!m.profit && m.profit.min > 0} after={v && v.pricing.priceSource !== 'uzum' && m.profit && whyButton(v)}>
              {rangeText(m.profit)}
              {m.margin && <small className={`stock-num__share${m.margin.min === m.margin.max ? '' : ' stock-num__share--range'}`}>{marginText(m.margin)}</small>}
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
      {pricing && <PriceDialog product={p} variant={pricing} variants={active} taxRate={taxRate} onClose={() => setPricing(null)} />}
      {/* Kartochka bosilsa — SKU'lari ochiladi yoki yopiladi. Bitta SKU'li kartochkada ochiladigan narsa yo'q. */}
      {single ? (
        <div className="stock-row">
          {head}
          {editor(only)}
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
              {editor(v)}
              {slip(v)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const marginText = ({ min, max }: Range) => (min === max ? `${num(min)}%` : `${num(min)}${min < 0 ? ' … ' : '–'}${num(max)}%`);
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
