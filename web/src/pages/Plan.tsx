// Ta'minlashlar: Uzumga nimadan nechta jo'natish kerak. Chapda tovarlar, o'ngda doim ko'rinib turadigan muddat, jami va tugma
// (telefonda muddat tepada, jami pastda). Son bo'sh turadi, tavsiya bosilganda yoziladi. Hisob — plan/model.ts.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_PLAN, MAX_SUPPLY_SKUS, readSupplyLink, todayIso, type PlanSettings } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { InvoiceDialog } from './plan/InvoiceDialog.tsx';
import { buildPlan, COVER_OPTIONS, findByCode, groupPlan, inView, isShort, qtyId, type Override, type PlanRow, type PlanView } from './plan/model.ts';
import { PlanBlock } from './plan/PlanTable.tsx';
import { Truck } from './plan/Truck.tsx';
import { useBarcode } from './plan/useBarcode.ts';
import { groupBy } from './supply/bits.tsx';
import { CostDialog } from './supply/CostDialog.tsx';
import { SupplyList } from './supply/SupplyList.tsx';
import type { SupplyGroup, TimeState } from './supply/Time.tsx';

const KEY = 'slotbox.plan';
/** Serverga yuborilgan oxirgi muddat: Telegram xabaridagi son ham shu muddat bilan hisoblanadi. */
const SENT_KEY = 'slotbox.plan.sent';
const MAX_QTY = 999_999;
/** Birinchi ochilishda shuncha kartochka chiziladi. */
const SHOWN = 40;

interface Stored extends PlanSettings {
  overrides: Record<string, Override>;
}

function readStored(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
    const overrides: Stored['overrides'] = {};
    for (const [id, o] of Object.entries(raw?.overrides ?? {})) {
      // Oldingi ko'rinish (faqat son) va buzilgan yozuvlar tashlanadi.
      if (o && typeof o === 'object' && Number.isInteger(o.qty) && o.qty >= 0 && typeof o.date === 'string') overrides[id] = o;
    }
    return {
      cover: COVER_OPTIONS.find((c) => c.days === raw?.cover)?.days ?? DEFAULT_PLAN.cover,
      lead: DEFAULT_PLAN.lead,
      overrides,
    };
  } catch {
    return { ...DEFAULT_PLAN, overrides: {} };
  }
}

export function PlanPage() {
  const { allShops, shops, supply, can, owner } = useShop();
  const navigate = useNavigate();
  const toast = useToast();
  // "Tovar tugayapti" xabaridan kelgan: faqat o'sha tovarlar, o'sha muddat bilan — son xabardagidek chiqadi.
  const [query, setQuery] = useSearchParams();
  const pick = useMemo(() => readSupplyLink(query), [query]);
  const wide = allShops || pick !== null;
  const state = useAsync(() => api.products({ all: wide }), [wide]);
  const [stored, setStored] = useState<Stored>(() => ({ ...readStored(), ...pick?.settings }));
  const [openWhy, setOpenWhy] = useState<string | null>(null);
  const [view, setView] = useState<PlanView>('need');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(SHOWN);
  const [done, setDone] = useState(false);
  // Uzum bilan aloqa bo'lmaganda vaqt sahifasidan "Excel faylini olish" shu yerga qaytaradi.
  const [invoice, setInvoice] = useState((useLocation().state as { excel?: boolean } | null)?.excel === true);
  const [asking, setAsking] = useState<PlanRow[] | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const today = todayIso();
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const picked = useMemo(
    () => (pick ? products.map((p) => ({ ...p, variants: p.variants.filter((v) => pick.has(v.id)) })).filter((p) => p.variants.length > 0) : []),
    [products, pick],
  );
  const focus = picked.length > 0;
  const shopName = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);
  const settings: PlanSettings = { cover: stored.cover, lead: stored.lead };
  const plan = useMemo(
    () => buildPlan(focus ? picked : products, { cover: stored.cover, lead: stored.lead }, stored.overrides, today, focus),
    [products, picked, focus, stored, today],
  );

  useEffect(() => {
    if (!owner) return;
    const { cover } = stored;
    const { lead } = DEFAULT_PLAN;
    const now = `${cover}/${lead}`;
    try {
      if ((localStorage.getItem(SENT_KEY) ?? `${DEFAULT_PLAN.cover}/${DEFAULT_PLAN.lead}`) === now) return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      api.saveNotifications({ cover, lead }).then(
        () => localStorage.setItem(SENT_KEY, now),
        () => undefined, // keyingi safar yana yuboriladi
      );
    }, 800);
    return () => clearTimeout(timer);
  }, [owner, stored]);

  const latest = useRef(stored);
  latest.current = stored;
  function save(next: Partial<Stored>) {
    setDone(false);
    const v = { ...latest.current, ...next };
    latest.current = v;
    setStored(v);
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // saqlanmasa ham sahifa ichida ishlaydi
    }
  }

  function setQty(r: PlanRow, qty: number | null) {
    const overrides = { ...latest.current.overrides };
    // 0 — tanlanmagan. Yozuvi saqlanadigan ikki holat: Telegram xabaridan kelgan (0 tavsiyani bekor qiladi) va
    // "Kerak"da turgan tavsiyasiz SKU (tozalanganda qatori yozayotganda yo'qolib qolmasin).
    if (qty === null || (qty === 0 && !focus && (r.need > 0 || view === 'all'))) delete overrides[r.variant.id];
    else overrides[r.variant.id] = { qty: Math.max(0, Math.min(MAX_QTY, qty)), transit: r.transit, date: today };
    save({ overrides });
  }

  function adviseAll() {
    const before = latest.current.overrides;
    save({ overrides: Object.fromEntries(advised.map((r) => [r.variant.id, { qty: r.suggested, transit: r.transit, date: today }])) });
    toast.show({ tone: 'ok', message: tr`${num(advised.length)} ta SKU'ga tavsiya yozildi`, action: { label: tr`Bekor qilish`, run: async () => save({ overrides: before }) } });
  }
  function clearAll() {
    const before = latest.current.overrides;
    save({ overrides: focus ? Object.fromEntries(ship.map((r) => [r.variant.id, { qty: 0, transit: r.transit, date: today }])) : {} });
    toast.show({ tone: 'ok', message: tr`Sonlar tozalandi`, action: { label: tr`Bekor qilish`, run: async () => save({ overrides: before }) } });
  }

  // Skaner yoki aniq kod: kursor o'sha SKU'ning soniga tushadi, u boshqa filtrda yashiringan bo'lsa ham.
  function jump(code: string): boolean {
    const v = findByCode(products, code);
    if (!v) return false;
    const row = plan.rows.find((r) => r.variant.id === v.id);
    if (!row) setQuery({}, { replace: true });
    if (!row || !inView(row, view)) setView('all');
    setLimit(Infinity);
    setSearch('');
    setAdded(v.id);
    return true;
  }
  useBarcode(
    () => latest.current.overrides,
    (code, before) => {
      save({ overrides: before });
      if (jump(code)) return;
      setSearch('');
      toast.show({ tone: 'error', message: tr`Bu shtrix-kod topilmadi: ${code}` });
    },
  );
  function onSearchKey(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!jump(search)) document.querySelector<HTMLInputElement>('.plan-qty__input')?.focus();
  }

  useEffect(() => {
    if (!added) return;
    const el = document.getElementById(qtyId(added));
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
    setAdded(null);
  }, [added]);

  const loaded = !!state.data;
  const listed = plan.rows.filter((r) => r.listed);
  const ship = plan.rows.filter((r) => r.qty > 0);
  const advised = plan.rows.filter((r) => r.suggested > 0);
  // Barcha do'konlar ko'rinishida nakladnoy do'kon bo'yicha alohida.
  const byShop = wide && new Set((focus ? picked : products).map((p) => p.shopId)).size > 1;
  // Yarmidan ko'pida omborimdagi son 0 — hisob yuritilmayapti: bitta umumiy izoh, har qatorda emas.
  const quietZero = plan.noOwn * 2 > listed.length;
  const noSales = loaded && !plan.hasSales;
  const shown: PlanView = noSales ? 'all' : view;
  const typing = search.trim() !== '';
  const groups = groupPlan(plan.rows.filter((r) => (typing ? matchesVariant(r.product, r.variant, search) : inView(r, shown))));
  const views: { id: PlanView; label: string; count: number }[] = [
    { id: 'need', label: tr`Kerak`, count: listed.length },
    { id: 'short', label: tr`Omborda yetmaydi`, count: plan.rows.filter(isShort).length },
    { id: 'all', label: tr`Hammasi`, count: plan.rows.length },
  ];

  /** Vaqt tanlashga: har do'konga, har 100 ta SKU'ga bittadan nakladnoy. */
  function toTime(rows: PlanRow[]) {
    const groups: SupplyGroup[] = [];
    for (const [shopId, list] of groupBy(rows, (r) => r.product.shopId)) {
      for (let i = 0; i < list.length; i += MAX_SUPPLY_SKUS) {
        groups.push({ shopId, lines: list.slice(i, i + MAX_SUPPLY_SKUS).map((r) => ({ variantId: r.variant.id, quantity: r.qty })) });
      }
    }
    navigate('/taminot/vaqt', { state: { groups, total: groups.length, query: focus ? `?${query}` : undefined } satisfies TimeState });
  }
  function next() {
    if (!supply) return setInvoice(true);
    const noCost = ship.filter((r) => !r.variant.pricing.cost);
    if (noCost.length) setAsking(noCost);
    else toTime(ship);
  }

  const doneNote = done && (
    <p className="plan-done" role="status">
      <Icon name="check" size={20} />
      <span>
        <strong>{tr`Fayl yuklab olindi.`}</strong>{tr` Uni Uzum kabinetida «Ta'minlashlar» bo'limiga yuklang. Nakladnoy yaratilgach, bu tovarlar ro'yxatdan o'zi chiqadi.`}</span>
    </p>
  );

  return (
    <div className="page plan-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Ta'minlashlar`}</h1>
          {!pick && <ScopePicker />}
          {focus && (
            <p className="plan-header__sub">
              {listed.length ? tr`Telegram xabaridagi ${num(listed.length)} ta tovar. ` : tr`Xabardagi tovarlar yo'lda yoki yetarli. `}
              <button type="button" className="text-link" onClick={() => setQuery({}, { replace: true })}>{tr`Hammasini ko'rish`}</button>
            </p>
          )}
        </div>
      </header>

      {!loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : !plan.rows.length ? (
        <Empty
          title={tr`Hali tovar yo'q`}
          action={
            <Link to="/profil" className="btn btn--secondary btn--sm">{tr`Uzum ulanishini tekshirish`}</Link>
          }
        >{tr`Uzumdagi tovarlaringiz ulangach, shu yerda chiqadi.`}</Empty>
      ) : (
        <div className="desk">
          <aside className="desk__side">
            {!noSales && (
              <section className="plan-until">
                <h2 id="plan-until">{tr`Tovar qancha vaqtga yetsin?`}</h2>
                <div className="plan-until__options" role="group" aria-labelledby="plan-until">
                  {COVER_OPTIONS.map((c) => (
                    <button key={c.days} type="button" aria-pressed={stored.cover === c.days} onClick={() => save({ cover: c.days })}>
                      {c.label}
                    </button>
                  ))}
                </div>
                <p>{tr`Tavsiya shu muddatga hisoblanadi.`}</p>
              </section>
            )}
            {supply && <Truck units={plan.units} />}
            <section className="plan-sum" aria-label={tr`Jami`}>
              <p className="plan-sum__text" role="status">
                <strong>{tr`${num(plan.units)} dona`}</strong>
                <span>{ship.length ? tr`${num(ship.length)} ta SKU` : tr`Son yozing`}</span>
              </p>
              <button type="button" className="btn btn--invoice plan-sum__go" disabled={!ship.length} onClick={next}>
                {supply ? tr`Nakladnoy yaratish` : <><Icon name="download" size={18} />{tr`Nakladnoyni olish`}</>}
              </button>
              {supply && (
                <button type="button" className="btn btn--secondary plan-sum__excel" aria-label={tr`Excel faylini olish`} title={tr`Excel faylini olish`} disabled={!ship.length} onClick={() => setInvoice(true)}>
                  <Icon name="sheet" size={18} />
                  <span>{tr`Excel faylini olish`}</span>
                </button>
              )}
              {supply && <p className="plan-sum__note">{tr`Nakladnoy Uzum kabinetida ham o'zi yaratiladi.`}</p>}
            </section>
          </aside>

          <div className="desk__main">
            {doneNote}
            {supply && <SupplyList products={products} />}
            {(noSales || quietZero) && (
              <div className="plan-notes">
                {noSales && <p>{tr`Oxirgi 30 kunda sotuv yo'q, shuning uchun tavsiya chiqmaydi. Nechta jo'natishni o'zingiz yozing.`}</p>}
                {quietZero && (
                  <p>
                    {tr`${num(plan.noOwn)} ta SKU omboringizda 0 ta deb turibdi. `}
                    {can('ombor') && <Link to="/mahsulotlar" state={{ receive: true }}>{tr`Qoldiqni kiritish`}</Link>}
                  </p>
                )}
              </div>
            )}

            <div className="plan-list">
              <div className="plan-list__top">
                {!focus && !noSales ? (
                  <div className="plan-views" role="group" aria-label={tr`Qaysi SKU'lar ko'rinsin`}>
                    {views.map((v) => (
                      <button key={v.id} type="button" className="plan-view" aria-pressed={!typing && shown === v.id} onClick={() => { setSearch(''); setLimit(SHOWN); setView(v.id); }}>
                        {v.label} <b>{num(v.count)}</b>
                      </button>
                    ))}
                  </div>
                ) : <span />}
                {ship.length > 0 ? (
                  <button type="button" className="plan-link" onClick={clearAll}>{tr`Sonlarni tozalash`}</button>
                ) : advised.length > 1 ? (
                  <button type="button" className="plan-link" onClick={adviseAll}>{tr`Hammasiga tavsiyani yozish`}</button>
                ) : null}
              </div>
              <div className="plan-list__bar">
                <div onKeyDown={onSearchKey}>
                  <SearchInput value={search} onChange={setSearch} placeholder={tr`Nomi, artikul yoki shtrix-kod`} />
                </div>
              </div>

              {groups.length > 0 ? (
                <>
                  {groups.slice(0, limit).map((g) => (
                    <PlanBlock
                      key={g.product.id}
                      group={g}
                      shop={byShop ? shopName.get(g.product.shopId) : undefined}
                      settings={settings}
                      quietZero={quietZero}
                      why={openWhy}
                      onWhy={setOpenWhy}
                      onQty={setQty}
                    />
                  ))}
                  {groups.length > limit && (
                    <button type="button" className="btn btn--secondary plan-list__more" onClick={() => setLimit((n) => n + SHOWN)}>{tr`Yana ${num(groups.length - limit)} ta mahsulot`}</button>
                  )}
                </>
              ) : typing ? (
                <Empty title={tr`Hech narsa topilmadi`} action={<button type="button" className="btn btn--secondary btn--sm" onClick={() => setSearch('')}>{tr`Qidiruvni tozalash`}</button>} />
              ) : shown === 'short' ? (
                <Empty title={tr`Omboringizdagi tovar hammasiga yetadi`} />
              ) : (
                <Empty
                  title={tr`Hozir jo'natish shart emas`}
                  action={!focus && <button type="button" className="btn btn--secondary btn--sm" onClick={() => setView('all')}>{tr`Hamma SKU'ni ko'rish`}</button>}
                >{tr`Uzumdagi tovaringiz yetarli. Kamaya boshlasa, shu yerda ko'rinadi.`}</Empty>
              )}
            </div>
          </div>
        </div>
      )}

      {asking && (
        <CostDialog
          rows={asking}
          others={ship.length - asking.length}
          onClose={() => setAsking(null)}
          onReady={(filled) => toTime(ship.filter((r) => r.variant.pricing.cost || filled.has(r.variant.id)))}
        />
      )}
      <InvoiceDialog
        open={invoice}
        ship={ship}
        shopName={(id) => shopName.get(id) ?? tr`Do'kon`}
        date={today}
        onDone={() => setDone(true)}
        onClose={() => setInvoice(false)}
      />
    </div>
  );
}
