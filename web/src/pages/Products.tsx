// Bitta ro'yxat, ikki sahifa: Ombor (`stock`) — nechta bor (omborimda, Uzumda, yo'lda); "Haqiqiy tannarx" (`money`) — tannarx, narx, foyda.
// Tepadagi katta tugmalar ham son, ham filtr. Kartochka bosilsa — SKU'lari ochiladi.
// Tannarx (va qo'lda kiritiladigan narx) joyida yoziladi va o'zi saqlanadi (./products/MoneyField.tsx). Kartochkaniki — hamma SKU'ga.
// Omborimdagi son ham shunday: joyida yoziladi va o'zi saqlanadi ("sanab tuzatish" yozuvi bo'lib).
// Excel: ro'yxatni yuklab olish va fayldan tannarx, narx, omborimdagi sonni yangilash (./products/ImportDialog.tsx).
// "Omborga qo'shish" — oyna (./receive/ReceiveDialog.tsx).
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { todayIso, unitMoney, type ProductWithStock, type VariantWithStock } from '../../../domain/index.ts';
import { api, ApiError, type PriceItem } from '../api.ts';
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
import { History } from './products/History.tsx';
import { ImportDialog } from './products/ImportDialog.tsx';
import { MoneyField } from './products/MoneyField.tsx';
import { PriceDialog } from './products/PriceDialog.tsx';
import { ProfitSlip } from './products/ProfitSlip.tsx';
import { TaxLine } from './products/TaxLine.tsx';
import { useDraft } from './receive/draft.ts';
import { OutsideDialog } from './outside/OutsideDialog.tsx';
import { ReceiveDialog } from './receive/ReceiveDialog.tsx';
import {
  activeVariants,
  badgesOf,
  groupsFor,
  inGroup,
  isGuess,
  metricsOf,
  moneyStatuses,
  sortsFor,
  sortBy,
  type Group,
  type Range,
  type SortId,
  type Status,
  type View,
} from './products/model.ts';

// ---------- Sahifa ----------

export function ProductsPage({ view }: { view: View }) {
  const { shop, shops, uzumLinked, allShops, setAllShops, can, cost, owner } = useShop();
  const [query, setQuery] = useState('');
  // Tovarlar tahlilidagi "Tannarxini yozish" to'g'ri kerakli ro'yxatni ochadi.
  const from = useLocation().state as { group?: Group; receive?: boolean } | null;
  // Telegramdagi "zararga sotilyapti" tugmasi: hamma do'konning zararga sotilayotganlari.
  const [link] = useSearchParams();
  const losses = view === 'money' && link.get('guruh') === 'zarar';
  useEffect(() => {
    if (losses) setAllShops(true);
  }, [losses, setAllShops]);
  const [picked, setPicked] = useState<Group>(from?.group ?? (losses ? 'loss' : 'all'));
  const tax = useTax();
  const [sort, setSort] = useState<SortId>(sortsFor(view)[0]!.id);
  // Foydalanuvchi o'zi bosgan kartochkalar (odatdagi holatdan teskarisi).
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  /** Shu ro'yxatda tannarxi yoki soni yozilgan SKU'lar: filtrdan chiqsa ham, ro'yxat almashguncha ko'z oldida turadi. */
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [receiving, setReceiving] = useState(from?.receive === true);
  /** Uzumdan tashqari sotuv oynasi; `first` — tarixdan ochilgan SKU. */
  const [selling, setSelling] = useState<{ first?: string } | null>(null);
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
  const variantsIn = (p: ProductWithStock, g: Group) => activeVariants(p).filter((v) => inGroup(v, g, isUzum(p), tax.rate));
  // Boshqa sahifadan yoki Telegramdan kelgan: aytilgan ro'yxat bo'sh, chunki tannarxlar Uzumdan olingan — tekshiriladiganlari ochiladi.
  const [asked, setAsked] = useState(view === 'money' && picked !== 'all');
  const has = (g: Group) => products.some((p) => variantsIn(p, g).length > 0);
  const group = asked && (picked === 'loss' || picked === 'nocost') && !has(picked) && has('guess') ? 'guess' : groups.some((g) => g.id === picked) ? picked : 'all';

  const listedIn = (p: ProductWithStock) => activeVariants(p).filter((v) => held.has(v.id) || inGroup(v, group, isUzum(p), tax.rate));

  function pick(g: Group) {
    setHeld(new Set());
    setPicked(g);
    setAsked(false);
    setToggled(new Set());
  }

  // Qidiruv boshlanganda yoki tozalanganda ochiq kartochkalar unutiladi: mos SKU'lar doim ko'rinadi.
  function search(text: string) {
    if ((text.trim() === '') !== (query.trim() === '')) setToggled(new Set());
    setHeld(new Set());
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
    products.filter((p) => (group === 'all' || listedIn(p).length > 0) && matchesVariant(p, null, query)),
    sort,
    (p) => ({ name: p.name, variants: activeVariants(p), uzum: isUzum(p) }),
    tax.rate,
  ));
  const skusFor = (p: ProductWithStock) => {
    const list = listedIn(p);
    const found = searching ? list.filter((v) => matchesVariant(p, v, query)) : list;
    return steady(sortBy(found.length ? found : list, sort, (v) => ({ name: variantName(v), variants: [v], uzum: isUzum(p) }), tax.rate));
  };

  // Oynada yozilib, hali saqlanmagan SKU'lar.
  const waiting = products.reduce((n, p) => n + activeVariants(p).filter((v) => draft.lines[v.id]).length, 0);
  const loaded = !(state.loading && !state.data) && !state.error && tax.loaded;
  const uzumStatus = uzum.data;
  const busy = syncing || !!uzumStatus?.running;
  const sorting = (
    <label className="stock-sort">
        <span>{tr`Tartibi`}</span>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortId)}>
        {sortsFor(view).map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className={`page stock-page stock-page--new stock-page--${view}`}>
      <PageHeader
        title={view === 'money' ? tr`Haqiqiy tannarx` : tr`Ombor`}
        subtitle={
          <div className="stock-meta">
            <ScopePicker />
            {uzumStatus?.configured && (
              <>
                {uzumStatus.lastError && !busy && owner && (
                  <Link to="/profil" className="stock-meta__error">{tr`Uzum bilan bog'lanishda muammo`}</Link>
                )}
                <button type="button" className="stock-sync" onClick={sync} disabled={busy} title={tr`Uzumdan hozir yangilash`}>
                  <Icon name="sync" size={18} className={busy ? 'spin' : undefined} />
                  <span>
                    {busy
                      ? tr`Yangilanmoqda…`
                      : uzumStatus.lastError
                        ? tr`Qayta urinish`
                        : uzumStatus.lastSyncAt
                          ? tr`${timeAgo(uzumStatus.lastSyncAt)} yangilandi`
                          : tr`Uzumdan yangilash`}
                  </span>
                </button>
              </>
            )}
          </div>
        }
        actions={
          <ExcelMenu
            cost={cost}
            disabled={!loaded || products.length === 0}
            onExport={() => {
              const { blob, filename } = exportProducts(products, allShops ? (p) => shopName.get(p.shopId) : undefined, tax.rate);
              downloadBlob(blob, filename);
            }}
            onImport={() => setImporting(true)}
          />
        }
      />

      {!loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : products.length === 0 ? (
        uzumLinked || allShops ? (
          <Empty title={tr`Hali mahsulot yo'q`}>{tr`Uzumdagi mahsulotlaringiz bir necha daqiqada o'zi chiqadi.`}</Empty>
        ) : (
          <Empty
            title={tr`Hali mahsulot yo'q`}
            action={
              <Link to="/mahsulotlar/yangi" className="btn btn--primary">
                <Icon name="plus" size={18} />{tr`Mahsulot qo'shish`}</Link>
            }
          >{tr`Kartochka qo'shing va ichida rang, o'lcham kabi SKU'larni yarating.`}</Empty>
        )
      ) : (
        <>
          {view === 'money' && (
            <section className="cost-lead">
              <h2>{tr`Aniq foyda haqiqiy tannarxdan boshlanadi`}</h2>
              <p>{tr`Uzumdagi tannarx xato bo'lishi mumkin. Tovar sizga aslida qanchaga tushganini yozing, shunda foyda va zarar aniqroq hisoblanadi.`}</p>
              <p className="cost-lead__safe"><Icon name="check" size={18} /><span>{tr`Bu yerda yozgan tannarxingiz Uzumdagi tannarxni o'zgartirmaydi. U faqat Sellerbox'dagi hisob-kitob uchun.`}</span></p>
            </section>
          )}
          {view === 'money' && <TaxLine tax={tax} />}
          {/* Omborda qidiruv va ikki asosiy ish ro'yxat surilganda ham tepada turadi. */}
          <div className="stock-bar">
            <SearchInput value={query} onChange={search} placeholder={tr`Mahsulot nomini yozing`} />
            {view === 'stock' && (
              <div className="stock-bar__actions">
                {can('taminot') && (
                  <Link to="/taminot/yangi" className="btn btn--secondary">
                    <Icon name="truck" size={18} />{tr`Nakladnoy yaratish`}</Link>
                )}
                <button type="button" className="btn btn--secondary" onClick={() => setSelling({})}>
                  <Icon name="sold" size={18} />{tr`Uzumdan tashqari sotuv`}</button>
                <button type="button" className="btn btn--primary" onClick={() => setReceiving(true)} title={waiting ? tr`Saqlanmagan kirim bor — davom ettirish` : undefined}>
                  <Icon name="plus" size={18} />{tr`Omborga qo'shish`}{waiting > 0 && <span className="btn__badge">{num(waiting)}</span>}
                </button>
              </div>
            )}
          </div>
          {view === 'stock' && <Total variants={visible.flatMap(filtered ? skusFor : activeVariants)} all={!filtered} uzum={anyUzum} />}
          <div className="stock-body">
          <div className="stock-head">
          <div className="stock-tiles" role="group" aria-label={tr`Qaysi mahsulotlar ko'rinsin`}>
            {groups.map((g) => {
              // Guruhlarda SKU sanaladi: 85 dona tovari bor mahsulotning bitta tugagan SKU'si uni "tugagan" qilib qo'ymasin.
              const n = g.id === 'all' ? products.length : products.reduce((s, p) => s + variantsIn(p, g.id).length, 0);
              return (
                <button key={g.id} type="button" className={`stock-tile stock-tile--${g.id}${n ? '' : ' is-zero'}`} aria-pressed={group === g.id} onClick={() => pick(g.id)}>
                  <span className="stock-tile__name">{g.label}</span>
                  <span className="stock-tile__count">
                    <strong>{num(n)}</strong><span>{g.id === 'all' ? tr` ta mahsulot` : tr` ta SKU`}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {sorting}
          </div>

          {visible.length === 0 ? (
            <Empty
              title={searching ? tr`"${query}" bo'yicha hech narsa topilmadi` : group === 'guess' ? tr`Hamma tannarx o'zingizniki, tekshiradigani yo'q` : group === 'nocost' ? tr`Hamma SKU'ning tannarxi bor` : group === 'loss' ? tr`Zararga sotilayotgan mahsulot yo'q` : tr`Bunday mahsulot yo'q`}
              action={
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => {
                    pick('all');
                    setQuery('');
                  }}
                >{tr`Hammasini ko'rsatish`}</button>
              }
            >
              {searching ? tr`Nomning bir qismini yoki artikulni yozib ko'ring.` : undefined}
            </Empty>
          ) : (
            <>
              {view === 'money' && (
                <div className="stock-note">
                  <p>{tr`1 dona uchun, so'mda. Saqlash va reklama ayirilmagan.`}</p>
                  {visible.some((p) => activeVariants(p).some(isGuess)) && <p>{tr`Sariq: tannarx Uzumdan olingan. Haqiqiysini yozing yoki "To'g'ri"ni bosing.`}</p>}
                </div>
              )}
              {view === 'stock' && <p className="stock-tip">{tr`SKU'ni bossangiz, uning tarixi chiqadi: nima, qachon va nega o'zgargani.`}</p>}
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
                      onSell={(id) => setSelling({ first: id })}
                      onHold={(ids) => setHeld((prev) => new Set([...prev, ...ids]))}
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
          </div>
        </>
      )}

      <ImportDialog open={importing} products={products} onClose={() => setImporting(false)} />
      {view === 'stock' && <ReceiveDialog open={receiving && loaded} products={products} shopName={allShops ? (id) => shopName.get(id) : undefined} onClose={() => setReceiving(false)} />}
      {selling && <OutsideDialog products={products} first={selling.first} shopName={allShops ? (id) => shopName.get(id) : undefined} onClose={() => setSelling(null)} />}
    </div>
  );
}

/** Jami nechta va qayerda: bitta katta son, ostida ulushlar chizig'i. Filtr yoki qidiruvda — ko'rinib turgani. */
function Total({ variants, all, uzum }: { variants: VariantWithStock[]; all: boolean; uzum: boolean }) {
  const m = metricsOf(variants);
  const parts = [
    { id: 'own', label: tr`Omborimda`, n: m.own },
    { id: 'sale', label: tr`Uzumda`, n: m.sale },
    ...(uzum ? [{ id: 'transit', label: tr`Yo'lda`, n: m.transit }] : []),
  ];
  return (
    <section className="stock-total" aria-live="polite">
      <p className="stock-total__sum">
        <strong>{num(parts.reduce((s, x) => s + x.n, 0))}</strong> <span>{all ? tr`dona, jami tovaringiz` : tr`dona, ko'rinib turgani`}</span>
      </p>
      <div className="stock-total__split">
        <div className="stock-total__bar" aria-hidden="true">
          {parts.map((x) => x.n > 0 && <i key={x.id} className={`is-${x.id}`} style={{ flexGrow: x.n }} />)}
        </div>
        <ul className="stock-total__legend" role="list">
          {parts.map((x) => (
            <li key={x.id} className={`is-${x.id}`}>
              {x.label} <b>{num(x.n)}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---------- Mahsulot kartochkasi ----------

type Field = 'cost' | 'price';
const FIELD_NAME: Record<Field, string> = { cost: tr`tannarxi, so'm`, price: tr`sotuv narxi, so'm` };

/**
 * Bugun yozish boshlanmasdan oldingi tannarx. Son yozilayotganda saqlanib turadi: chala yozilgani ("45", keyin "45 000")
 * yoki bugungi tuzatish oldingi sotuvlarning tannarxi bo'lib qolmasin.
 */
const dayStart = new Map<string, { day: string; cost: number | null }>();
function costFrom(id: string, now: number | null): number | null {
  const known = dayStart.get(id);
  if (known?.day === todayIso()) return known.cost;
  dayStart.set(id, { day: todayIso(), cost: now });
  return now;
}

function ProductCard({
  product: p,
  variants,
  open,
  shopName,
  view,
  taxRate,
  uzum,
  transit,
  onSell,
  onHold,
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
  onSell: (variantId: string) => void;
  /** Yozilayotgan SKU'lar filtrdan tushib qolmasin. */
  onHold: (ids: string[]) => void;
  onToggle: () => void;
}) {
  const toast = useToast();
  /** Kartochkaning o'zidagi tannarx yozilyapti: hamma SKU'niki o'zgaradi. */
  const [all, setAll] = useState(false);
  /** Hisobi qatorma-qator ochilgan SKU. */
  const [why, setWhy] = useState<string | null>(null);
  /** Uzumdagi narxi o'zgartirilayotgan SKU. */
  const [pricing, setPricing] = useState<VariantWithStock | null>(null);
  /** Tarixi ochilgan SKU. */
  const [past, setPast] = useState<string | null>(null);
  /** Yozilayotgan sonlar ("cost:<id>"): foyda darrov ko'rinadi, serverdan yangisi kelgach o'chadi. */
  const [typed, setTyped] = useState<Record<string, number | null>>({});
  /** Yozish boshlangandagi qiymatlar — "Qaytarish" uchun. */
  const sessions = useRef(new Map<string, { id: string; was: number | null }[]>());
  /** Omborimdagi son yozilayotganda saqlangan yozuvlar — "Qaytarish" hammasini bekor qiladi. */
  const counts = useRef(new Map<string, string[]>());
  useEffect(() => {
    if (sessions.current.size === 0) setTyped((t) => (Object.keys(t).length ? {} : t));
  }, [p]);
  const live = (v: VariantWithStock): VariantWithStock => {
    const [cost, price, own] = [typed[`cost:${v.id}`], typed[`price:${v.id}`], typed[`own:${v.id}`]];
    if (typeof own === 'number') return { ...v, stock: { ...v.stock, own } };
    return cost === undefined && price === undefined ? v : { ...v, pricing: { ...v.pricing, ...(cost === undefined ? {} : { cost, costSource: cost === null ? null : ('own' as const) }), ...(price === undefined ? {} : { price }) } };
  };
  const active = activeVariants(p).map(live);
  const single = active.length <= 1;
  const only = active[0];
  const shown = !single && open;
  const list = variants.map(live);
  const stock = view === 'stock';
  const status = stock ? badgesOf(active, uzum) : moneyStatuses(active, taxRate);
  const meta = [shopName, single ? [only?.attributes.length ? variantName(only) : '', only?.code].filter(Boolean).join(' · ') : tr`${active.length} ta SKU`]
    .filter(Boolean)
    .join(' · ');

  /** Omborimda nechta: joyida yoziladi, o'zi saqlanadi. */
  function ownField(v: VariantWithStock) {
    const key = `own:${v.id}`;
    const show = (n: number | null) =>
      setTyped(({ [key]: _, ...rest }) => (n === null ? rest : { ...rest, [key]: n }));
    return (
      <MoneyField
        key={key}
        count
        value={v.stock.own}
        label={tr`${single ? p.name : variantName(v)}, omborimda nechta`}
        onStart={() => {
          sessions.current.set(key, []);
          counts.current.set(key, []);
          onHold([v.id]);
        }}
        onType={show}
        onSave={async (n) => {
          try {
            const { movements } = await api.recordBatch({ type: 'adjustment', location: 'own', items: [{ variantId: v.id, counted: n! }] });
            counts.current.get(key)?.push(...movements.map((m) => m.id));
          } catch (err) {
            // Hisobda allaqachon shu son turibdi (masalan, boshqa xodim yozgan).
            if (err instanceof ApiError && err.code === 'NOTHING_TO_SAVE') return;
            toast.show({ tone: 'error', message: tr`Saqlanmadi: ${err instanceof Error ? err.message : String(err)}` });
            throw err;
          }
        }}
        onEnd={(changed, saved) => {
          const ids = counts.current.get(key) ?? [];
          sessions.current.delete(key);
          counts.current.delete(key);
          if (!changed) return show(null);
          toast.show({
            tone: 'ok',
            message: tr`Omboringizda ${num(saved!)} dona`,
            action: ids.length
              ? {
                  label: tr`Qaytarish`,
                  run: async () => {
                    await api.voidBatch([...ids].reverse());
                    show(null);
                    return tr`Avvalgi holatga qaytarildi`;
                  },
                }
              : undefined,
          });
        }}
      />
    );
  }

  /** Joyida yoziladigan so'm: bitta SKU'niki yoki (`whole`) kartochkadagi hamma SKU'niki. */
  function moneyField(f: Field, of: VariantWithStock[], whole = false) {
    const key = `${f}:${whole ? '*' : of[0]!.id}`;
    const column = f === 'cost' ? 'costPrice' : 'salePrice';
    const values = of.map((v) => v.pricing[f]);
    const mixed = values.some((n) => n !== values[0]);
    const known = values.filter((n) => n !== null);
    const show = (n: number | null | undefined) =>
      setTyped((t) => {
        const next = { ...t };
        for (const v of of) {
          if (n === undefined) delete next[`${f}:${v.id}`];
          else next[`${f}:${v.id}`] = n;
        }
        return next;
      });
    const send = (items: { id: string; was: number | null }[], n: number | null) => api.updatePrices(items.map((x): PriceItem => ({ variantId: x.id, [column]: n, ...(f === 'cost' ? { costFrom: costFrom(x.id, x.was) } : {}) })));
    return (
      <MoneyField
        key={key}
        value={mixed ? null : values[0]!}
        own={f === 'cost' && of.some((v) => v.costPrice === null) ? null : mixed ? null : values[0]!}
        mixed={mixed}
        placeholder={mixed ? (known.length < values.length ? tr`Har xil` : moneyRange(Math.min(...known), Math.max(...known))) : undefined}
        label={whole ? tr`${p.name}: hamma ${num(of.length)} ta SKU ${FIELD_NAME[f]}` : `${single ? p.name : variantName(of[0]!)}, ${FIELD_NAME[f]}`}
        onStart={() => {
          sessions.current.set(key, of.map((v) => ({ id: v.id, was: v[column] })));
          onHold(whole ? variants.map((v) => v.id) : [of[0]!.id]);
          if (whole) setAll(true);
        }}
        // Har xil tannarx ustiga hali son yozilmagan — SKU'larniki o'z holicha ko'rinadi.
        onType={(n) => show(n === null && mixed ? undefined : n)}
        onSave={async (n) => {
          try {
            await send(sessions.current.get(key) ?? [], n);
          } catch (err) {
            toast.show({ tone: 'error', message: tr`Saqlanmadi: ${err instanceof Error ? err.message : String(err)}` });
            throw err;
          }
        }}
        onEnd={(changed, saved) => {
          const before = sessions.current.get(key) ?? [];
          sessions.current.delete(key);
          if (whole) setAll(false);
          if (!changed) return show(undefined);
          const undo = {
            label: tr`Qaytarish`,
            run: async () => {
              await api.updatePrices(before.map((x): PriceItem => ({ variantId: x.id, [column]: x.was, ...(f === 'cost' ? { costFrom: costFrom(x.id, x.was) } : {}) })));
              show(undefined);
              return tr`Avvalgi holatga qaytarildi`;
            },
          };
          // Tannarx avval ham bo'lgan: yangisi bugundan. Oldingisi xato bo'lgan bo'lsa — bir bosishda hamma sotuvlarga.
          const recost = f === 'cost' && saved !== null && before.some((x) => ![null, saved].includes(costFrom(x.id, x.was)));
          toast.show({
            tone: 'ok',
            message: `${whole ? tr`${num(of.length)} ta SKU: ` : ''}${saved === null ? (f === 'cost' ? tr`tannarx o'chirildi` : tr`narx o'chirildi`) : f === 'cost' ? tr`tannarx ${money(saved)} so'm${recost ? tr`, bugundan` : ''}` : tr`narx ${money(saved)} so'm`}`.replace(/^./, (x) => x.toUpperCase()),
            action: undo,
            also: recost
              ? {
                  label: tr`Eski sotuvlarga ham`,
                  run: async () => {
                    const past = await api.updatePrices(before.map((x): PriceItem => ({ variantId: x.id, costPrice: saved, costForAll: true })));
                    const starts = before.map((x) => [x.id, dayStart.get(x.id)] as const);
                    for (const x of before) dayStart.set(x.id, { day: todayIso(), cost: saved });
                    return {
                      tone: 'ok',
                      message: tr`Oldingi sotuvlar foydasi ham shu tannarxda hisoblanadi`,
                      action: {
                        label: tr`Qaytarish`,
                        run: async () => {
                          await api.updatePrices(before.map((x): PriceItem => ({ variantId: x.id, costPrice: saved, costHistory: past.costHistory?.[x.id] ?? [] })));
                          for (const [id, start] of starts) if (start) dayStart.set(id, start);
                          return tr`Yangi tannarx faqat bugundan`;
                        },
                      },
                    };
                  },
                }
              : undefined,
          });
        }}
      />
    );
  }

  /** Uzumdan olingan tannarx to'g'ri ekan: bir bosishda sotuvchining o'ziniki bo'ladi. */
  async function confirmCost(v: VariantWithStock) {
    const n = v.pricing.cost!;
    onHold([v.id]);
    try {
      await api.updatePrices([{ variantId: v.id, costPrice: n }]);
    } catch (err) {
      toast.show({ tone: 'error', message: tr`Saqlanmadi: ${err instanceof Error ? err.message : String(err)}` });
      return;
    }
    toast.show({
      tone: 'ok',
      message: tr`Tannarx ${money(n)} so'm, tasdiqlandi`,
      action: {
        label: tr`Qaytarish`,
        run: async () => {
          await api.updatePrices([{ variantId: v.id, costPrice: null }]);
          return tr`Avvalgi holatga qaytarildi`;
        },
      },
    });
  }
  const priceButton = (v: VariantWithStock) => (
    <button type="button" className="stock-edit" aria-haspopup="dialog" aria-label={tr`${single ? p.name : variantName(v)}: narxi ${num(v.pricing.price ?? 0)}. O'zgartirish`} onClick={() => setPricing(v)}>
      {num(v.pricing.price ?? 0)}
      <Icon name="edit" size={15} />
    </button>
  );
  const slip = (v: VariantWithStock | undefined) =>
    view === 'money' && v && why === v.id && v.pricing.price !== null && <ProfitSlip id={`slip-${v.id}`} variant={v} taxRate={taxRate} />;

  /** Bitta SKU'ning hisobi: narx − Uzum oladi − tannarx = sizga qoladi. Sonlar chapdan o'ngga qo'shilib chiqadi. */
  function equation(v: VariantWithStock) {
    const { commission, logistics, cost, price } = v.pricing;
    const name = single ? p.name : variantName(v);
    const linked = v.uzumSkuId !== null;
    const fees = unitMoney({ ...v.pricing, cost: cost ?? 0 }, taxRate);
    const m = unitMoney(v.pricing, taxRate);
    const guess = isGuess(v);
    const unsure = linked && (commission === null || logistics === null);
    const feeName = !fees?.tax ? tr`Uzum oladi` : linked ? tr`Uzum va soliq` : tr`Soliq`;
    const loss = !!m && m.profit < 0;
    const open = why === v.id;
    return (
      <span className="stock-nums stock-nums--money">
        <Num label={tr`Sotuv narxi`}>{v.pricing.priceSource === 'uzum' ? priceButton(v) : moneyField('price', [v])}</Num>
        <Num op="−" label={feeName} after={fees && unsure && <small className="stock-num__from">{commission === null ? tr`komissiyasi noma'lum` : tr`logistikasiz`}</small>}>
          {fees ? (
            <button type="button" className="stock-edit stock-fee" aria-expanded={open} aria-controls={`slip-${v.id}`} aria-label={tr`${name}: ${feeName} ${money(fees.commission + fees.logistics + fees.tax)}. Hisobi`} onClick={() => setWhy(open ? null : v.id)}>
              {money(fees.commission + fees.logistics + fees.tax)}
              <Icon name="expand" size={15} className={open ? 'is-open' : undefined} />
            </button>
          ) : <span className="stock-num__need">{tr`noma'lum`}</span>}
        </Num>
        <Num op="−" label={tr`Haqiqiy tannarx`} after={guess && (
          <small className="stock-num__from">{tr`Uzumdan`}
            <button type="button" className="text-link" aria-label={tr`${name}: tannarx ${money(cost!)}, to'g'ri`} onClick={() => confirmCost(v)}>{tr`To'g'ri`}</button>
          </small>
        )}>{moneyField('cost', [v])}</Num>
        <Num op="=" label={loss ? tr`Zarar` : tr`Sizga qoladi`} after={m && (guess || unsure) && <small className="stock-num__from">{tr`taxminan`}</small>} tone={!m || (unsure && !loss && !guess) ? undefined : guess ? 'guess' : loss ? 'danger' : 'good'}>
          {m ? money(m.profit) : <span className="stock-num__need">{price === null ? tr`Narxni kiriting` : tr`Tannarxni kiriting`}</span>}
        </Num>
      </span>
    );
  }

  /** Bir nechta SKU'li kartochka: narx, hammasiga birdan tannarx va hamma tannarx aniq bo'lsagina bitta donadan qoladigani. */
  function summary(of: VariantWithStock[]) {
    const m = metricsOf(of, taxRate);
    const profit = of.every((v) => !isGuess(v) && v.pricing.cost !== null && v.pricing.price !== null) ? m.profit : null;
    return (
      <span className="stock-nums stock-nums--money stock-nums--sum">
        <Num label={tr`Sotuv narxi`} zero={!m.price}>{rangeText(m.price)}</Num>
        <Num label={all ? tr`${num(of.length)} ta SKU'ga` : tr`Haqiqiy tannarx`}>{moneyField('cost', of, true)}</Num>
        {profit && (
          <Num label={tr`Sizga qoladi`} tone={profit.min < 0 ? 'danger' : 'good'}>
            {profit.min === profit.max ? money(profit.min) : <span className="stock-num__span"><span>{tr`${money(profit.min)} dan`}</span> <span>{tr`${money(profit.max)} gacha`}</span></span>}
          </Num>
        )}
      </span>
    );
  }

  /** Omborda uchta son — har birining ustida nomi. `v` berilsa, omborimdagi son tahrirlanadi. */
  function numbers(of: VariantWithStock[], v: VariantWithStock | null) {
    if (view === 'money') return v ? equation(v) : summary(of);
    const m = metricsOf(of, taxRate);
    return (
      <span className="stock-nums stock-nums--stock">
        <Num label={tr`Omborimda`} zero={!v && m.own === 0}>
          {v ? ownField(v) : num(m.own)}
        </Num>
        <Num label={tr`Uzumda`} zero={m.sale === 0 && !uzum} tone={uzum && m.sale === 0 ? 'danger' : undefined}>
          {num(m.sale)}
        </Num>
        {transit && (
          <Num label={tr`Yo'lda`} zero={m.transit === 0}>
            {num(m.transit)}
          </Num>
        )}
      </span>
    );
  }

  const opened = past ? active.find((v) => v.id === past) : undefined;
  const historyButton = (v: VariantWithStock) => stock && <button type="button" className="stock-row__toggle" aria-haspopup="dialog" aria-label={tr`${single ? p.name : variantName(v)}: tarixi`} onClick={() => setPast(v.id)} />;
  const chevron = (
    <span className={`stock-row__chevron${shown ? ' is-open' : ''}`} aria-hidden="true">
      {!single && <Icon name="expand" size={18} />}
    </span>
  );
  const head = (
    <>
      <Thumb src={p.image} />
      <span className="stock-row__text">
        <span className="stock-row__name clamp-2" title={p.name}>
          {p.name}
        </span>
        <span className="stock-row__line">
          <span className="stock-row__meta">
            {meta}
            {!single && chevron}
          </span>
          <StatusText status={status} />
        </span>
      </span>
      {numbers(active, single && only ? only : null)}
    </>
  );

  return (
    <li className="stock-card">
      {pricing && <PriceDialog product={p} variant={pricing} variants={active} taxRate={taxRate} onClose={() => setPricing(null)} />}
      {opened && <History product={p} variant={opened} uzum={uzum} onSell={() => { setPast(null); onSell(opened.id); }} onClose={() => setPast(null)} />}
      {/* Kartochka bosilsa — SKU'lari ochiladi yoki yopiladi. SKU (bitta SKU'li kartochka ham) bosilsa — tarixi. */}
      {single ? (
        <div className={`stock-row${stock ? ' stock-row--button' : ''}`}>
          {only && historyButton(only)}
          {head}
          {slip(only)}
        </div>
      ) : (
        <div className="stock-row stock-row--button">
          <button type="button" className="stock-row__toggle" onClick={onToggle} aria-expanded={shown} aria-label={tr`${p.name}: ${active.length} ta SKU`} />
          {head}
        </div>
      )}
      {shown && (
        <ul className="stock-skus" role="list">
          {list.map((v) => (
            <li key={v.id} className={`stock-row stock-row--sku${stock ? ' stock-row--button' : ''}`}>
              {historyButton(v)}
              <Thumb src={v.image} />
              <span className="stock-row__text">
                <span className="stock-row__name clamp-2" title={variantName(v)}>
                  {variantName(v)}
                </span>
                <span className="stock-row__line">
                  {v.code && <span className="stock-row__meta">{v.code}</span>}
                  <StatusText status={stock ? badgesOf([v], uzum) : moneyStatuses([v], taxRate)} />
                </span>
              </span>
              {numbers([v], v)}
              {slip(v)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const rangeText = (r: Range | null) => (r ? moneyRange(r.min, r.max) : tr`yo'q`);

/** `op` — hisobdagi oldingi belgi ("−", "="). */
function Num({ label, zero, tone, op, after, children }: { label: string; zero?: boolean; tone?: 'danger' | 'good' | 'guess'; op?: '−' | '='; after?: ReactNode; children: ReactNode }) {
  return (
    <span className={`stock-num${zero ? ' is-zero' : ''}${tone ? ` is-${tone}` : ''}`} data-op={op}>
      <small>{label}</small>
      <span className="stock-num__value">{children}</span>
      {after}
    </span>
  );
}

function StatusText({ status }: { status: Status | Status[] | null }) {
  return [status ?? []].flat().map((s) => (
    <span key={s.label} className={`stock-row__status is-${s.tone}`}>
      {s.label}
    </span>
  ));
}

/** "Excel" tugmasi: ro'yxatni yuklab olish yoki fayldan yangilash. Menyu sahifa ustida (fixed) chiziladi. */
function ExcelMenu({ cost, disabled, onExport, onImport }: { cost: boolean; disabled: boolean; onExport: () => void; onImport: () => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const items: { label: string; hint: string; icon: IconName; run: () => void }[] = [
    { label: tr`Excel'ga yuklab olish`, hint: cost ? tr`Barcha SKU: qoldiq, narx, tannarx` : tr`Barcha SKU: qoldiq va narx`, icon: 'download', run: onExport },
    { label: tr`Excel'dan yuklash`, hint: cost ? tr`Tannarx, narx yoki omborimdagi sonni yangilash` : tr`Omborimdagi sonni yangilash`, icon: 'upload', run: onImport },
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
        <Icon name="sheet" size={18} />{tr`Excel`}</button>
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
