// Ta'minlashlar: Uzumga nimadan nechta jo'natish kerak. Bitta javob (sarlavhada), bitta ro'yxat, bitta asosiy tugma.
// Muddat va qo'lda o'zgartirilgan sonlar brauzerda saqlanadi. Hisob — plan/model.ts.
import { tr } from '../../../domain/i18n.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_PLAN, isLead, MAX_LEAD, MAX_SUPPLY_SKUS, readSupplyLink, todayIso, type PlanSettings } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { InvoiceCta } from './plan/InvoiceCta.tsx';
import { TruckCta } from './plan/TruckCta.tsx';
import { InvoiceDialog } from './plan/InvoiceDialog.tsx';
import {
  buildPlan,
  COVER_OPTIONS,
  daysFact,
  explain,
  ownWarning,
  skuLabel,
  stockFact,
  stockTone,
  type Override,
  type PlanRow,
} from './plan/model.ts';

import { groupBy } from './supply/bits.tsx';
import { CostDialog } from './supply/CostDialog.tsx';
import { SupplyList } from './supply/SupplyList.tsx';
import type { SupplyGroup, TimeState } from './supply/Time.tsx';

const KEY = 'slotbox.plan';
/** Serverga yuborilgan oxirgi muddat: Telegram xabaridagi son ham shu muddat bilan hisoblanadi. */
const SENT_KEY = 'slotbox.plan.sent';
const MAX_QTY = 999_999;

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
      lead: isLead(raw?.lead) ? raw.lead : DEFAULT_PLAN.lead,
      overrides,
    };
  } catch {
    return { ...DEFAULT_PLAN, overrides: {} };
  }
}

const fullLabel = (r: PlanRow) => [r.product.name, skuLabel(r)].filter(Boolean).join(', ');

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
  const [showRest, setShowRest] = useState(false);
  const [done, setDone] = useState(false);
  // Uzum bilan aloqa bo'lmaganda vaqt sahifasidan "Excel faylini olish" shu yerga qaytaradi.
  const [invoice, setInvoice] = useState((useLocation().state as { excel?: boolean } | null)?.excel === true);
  const [asking, setAsking] = useState<PlanRow[] | null>(null);
  // Tepadagi katta blok ko'rinmay qolsa, tugma panelda (telefonda — pastda) chiqadi.
  const [ctaSeen, setCtaSeen] = useState(true);
  const observer = useRef<IntersectionObserver | null>(null);
  const watchCta = useCallback((el: HTMLButtonElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new IntersectionObserver(([e]) => setCtaSeen(e!.isIntersecting));
    observer.current.observe(el);
  }, []);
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
    () => buildPlan(focus ? picked : products, { cover: stored.cover, lead: stored.lead }, stored.overrides, today),
    [products, picked, focus, stored, today],
  );

  useEffect(() => {
    if (!owner) return;
    const { cover, lead } = stored;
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

  function save(next: Partial<Stored>) {
    setDone(false);
    const v = { ...stored, ...next };
    setStored(v);
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // saqlanmasa ham sahifa ichida ishlaydi
    }
  }

  function setQty(r: PlanRow, qty: number | null) {
    const overrides = { ...stored.overrides };
    if (qty === null) delete overrides[r.variant.id];
    else overrides[r.variant.id] = { qty: Math.max(0, Math.min(MAX_QTY, qty)), transit: r.transit, date: today };
    save({ overrides });
  }

  // "Qo'shish" bosilgan SKU ro'yxatga o'tadi — kursor uning soniga tushadi.
  useEffect(() => {
    if (!added) return;
    const el = document.getElementById(`plan-qty-${added}`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
    setAdded(null);
  }, [added]);

  const loaded = !!state.data;
  const listed = plan.groups.flatMap((g) => g.rows);
  const ship = listed.filter((r) => r.qty > 0);
  // Barcha do'konlar ko'rinishida nakladnoy do'kon bo'yicha alohida.
  const byShop = wide && new Set((focus ? picked : products).map((p) => p.shopId)).size > 1;
  // Yarmidan ko'pida omborimdagi son 0 — hisob yuritilmayapti: bitta umumiy izoh, har qatorda emas.
  const quietZero = plan.noOwn * 2 > listed.length;
  const cover = COVER_OPTIONS.find((c) => c.days === stored.cover)!.label;

  function shopGroups(list: PlanRow[]): [string, PlanRow[]][] {
    const m = new Map<string, PlanRow[]>();
    for (const r of list) {
      const id = byShop ? r.product.shopId : '';
      m.set(id, [...(m.get(id) ?? []), r]);
    }
    return [...m.entries()];
  }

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

  async function copy() {
    const text = [
      [...(byShop ? [tr`Do'kon`] : []), tr`Artikul`, tr`Shtrix-kod`, tr`Mahsulot`, 'SKU', tr`Soni`].join('\t'),
      ...shopGroups(ship).flatMap(([shopId, list]) =>
        list.map((r) =>
          [...(byShop ? [shopName.get(shopId) ?? ''] : []), r.variant.code ?? '', r.variant.barcode ?? '', r.product.name, skuLabel(r), r.qty].join('\t'),
        ),
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ tone: 'ok', message: tr`Nusxalandi. Excel yoki Google Sheets'ga qo'yishingiz mumkin.` });
    } catch {
      toast.show({ tone: 'error', message: tr`Nusxalab bo'lmadi. Nakladnoy faylini yuklab oling.` });
    }
  }

  const showPlan = loaded && plan.hasSales;
  const title = !showPlan ? tr`Ta'minlashlar` : listed.length ? tr`Uzumga ${num(plan.units)} dona jo'nating` : tr`Hozir jo'natish shart emas`;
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
          <h1 className="plan-header__title" aria-live="polite">
            {title}
          </h1>
          {!pick && <ScopePicker />}
          {focus ? (
            <p className="plan-header__sub">
              {listed.length ? tr`Telegram xabaridagi ${num(listed.length)} ta tovar. ` : tr`Xabardagi tovarlar yo'lda yoki yetarli. `}
              <button type="button" className="text-link" onClick={() => setQuery({}, { replace: true })}>{tr`Hammasini ko'rish`}</button>
            </p>
          ) : showPlan && (
            <p className="plan-header__sub">
              {listed.length
                ? tr`Uzumdagi tovaringiz ${cover}ga yetishi uchun. Eng tez tugaydiganlari tepada.`
                : tr`Uzumdagi tovaringiz ${cover}ga yetadi. Kamaya boshlasa, shu yerda ko'rinadi.`}
            </p>
          )}
        </div>
      </header>

      {!loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : !plan.hasSales ? (
        <Empty
          title={tr`Hali sotuv ma'lumoti yo'q`}
          action={
            <Link to="/profil" className="btn btn--secondary btn--sm">{tr`Uzum ulanishini tekshirish`}</Link>
          }
        >{tr`Nechta jo'natish kerakligi Uzumdagi sotuvlardan hisoblanadi. Birinchi sotuvlar kelgach, ro'yxat shu yerda chiqadi.`}</Empty>
      ) : (
        <>
        {ship.length > 0 && (
          <div className="plan-cta">
            {supply ? <TruckCta ref={watchCta} units={plan.units} paused={!ctaSeen} onClick={next} /> : <InvoiceCta ref={watchCta} ship={ship} onClick={next} />}
            {doneNote}
          </div>
        )}
        {supply && <SupplyList products={products} />}
        <div className="plan-layout">
          <aside className="plan-panel" aria-label={tr`Reja sozlamalari`}>
            <h2 className="plan-panel__title" id="plan-cover">{tr`Tovar qancha vaqtga yetsin?`}</h2>
            <div className="plan-cover" role="group" aria-labelledby="plan-cover">
              {COVER_OPTIONS.map((c) => (
                <button key={c.days} type="button" className="plan-cover__option" aria-pressed={stored.cover === c.days} onClick={() => save({ cover: c.days, overrides: {} })}>
                  {c.label}
                </button>
              ))}
            </div>
            <div className="plan-lead">
              <span id="plan-lead">{tr`Uzumga yetib borishi`}</span>
              <span className="plan-lead__control" role="group" aria-labelledby="plan-lead">
                <button type="button" className="plan-step" aria-label={tr`Bir kun kamaytirish`} disabled={stored.lead <= 0} onClick={() => save({ lead: stored.lead - 1 })}>
                  <Icon name="minus" size={16} />
                </button>
                <output className="plan-lead__value">{tr`${num(stored.lead)} kun`}</output>
                <button type="button" className="plan-step" aria-label={tr`Bir kun ko'paytirish`} disabled={stored.lead >= MAX_LEAD} onClick={() => save({ lead: stored.lead + 1 })}>
                  <Icon name="plus" size={16} />
                </button>
              </span>
            </div>
            {quietZero && (
              <p className="plan-note">{tr`Ro'yxatdagi ${num(plan.noOwn)} ta tovar omboringizda 0 ta deb turibdi. Sonini kiritsangiz, yetish-yetmasligini ham aytamiz. `}{can('ombor') && <Link to="/mahsulotlar" state={{ receive: true }}>{tr`Qoldiqni kiritish`}</Link>}
              </p>
            )}
            {listed.length > 0 && (
              <div className="plan-actions">
                <div className="plan-actions__more">
                  <button type="button" className="btn btn--secondary" onClick={copy} disabled={!ship.length}>
                    <Icon name="copy" size={18} />{tr`Nusxalash`}</button>
                  <button type="button" className="btn btn--secondary" onClick={() => window.print()} disabled={!ship.length}>
                    <Icon name="print" size={18} />{tr`Chop etish`}</button>
                </div>
                {supply && ship.length > 0 && (
                  <button type="button" className="text-link supply-file" onClick={() => setInvoice(true)}>{tr`Excel faylini olish`}</button>
                )}
                {!ctaSeen && ship.length > 0 && (
                  <button type="button" className="btn btn--invoice" onClick={next}>
                    {!supply && <Icon name="download" size={18} />}
                    {supply ? tr`Nakladnoy yaratish` : tr`Nakladnoyni olish`}
                  </button>
                )}
              </div>
            )}
          </aside>

          <div className="plan-main">
            {plan.groups.map((g) => (
              <section key={g.product.id} className="plan-card" aria-label={g.product.name}>
                <div className="plan-card__head">
                  <Thumb src={g.product.image} />
                  <div className="plan-card__text">
                    <h2 className="plan-card__name clamp-2" title={g.product.name}>
                      {g.product.name}
                    </h2>
                    {byShop && <span className="plan-card__shop">{shopName.get(g.product.shopId)}</span>}
                  </div>
                  <span className="plan-card__sum">{tr`${num(g.units)} dona`}</span>
                </div>
                {g.rows.map((r) => (
                  <PlanLine
                    key={r.variant.id}
                    row={r}
                    settings={settings}
                    warning={ownWarning(r, quietZero)}
                    open={openWhy === r.variant.id}
                    onToggle={() => setOpenWhy((id) => (id === r.variant.id ? null : r.variant.id))}
                    onQty={(v) => setQty(r, v)}
                  />
                ))}
              </section>
            ))}

            {!focus && plan.rest.length > 0 && (
              <div className="plan-rest">
                <button type="button" className="plan-rest__toggle" aria-expanded={showRest} onClick={() => setShowRest((v) => !v)}>
                  <span>{tr`${num(plan.rest.length)} ta tovarni hozir jo'natish shart emas`}</span>
                  <span className="plan-rest__action">{showRest ? tr`Yopish` : tr`Ko'rish`}</span>
                </button>
                {showRest && (
                  <ul className="plan-rest__list" role="list">
                    {plan.rest.map((r) => (
                      <li key={r.variant.id} className="plan-rest__item">
                        <span className="plan-rest__text">
                          <span className="plan-rest__name">{fullLabel(r)}</span>
                          <span className="plan-fact">{stockFact(r)}</span>
                        </span>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          aria-label={tr`${fullLabel(r)}: ro'yxatga qo'shish`}
                          onClick={() => {
                            setQty(r, 1);
                            setAdded(r.variant.id);
                          }}
                        >{tr`Qo'shish`}</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {ship.length > 0 && !ctaSeen && (
            <div className="plan-bar">
              <div className="plan-bar__row">
                <button type="button" className="btn btn--invoice" onClick={next}>
                  {!supply && <Icon name="download" size={18} />}
                  {supply ? tr`Nakladnoy yaratish` : tr`Nakladnoyni olish`}
                </button>
                <button type="button" className="btn btn--secondary plan-bar__icon" aria-label={tr`Nusxalash`} onClick={copy} disabled={!ship.length}>
                  <Icon name="copy" size={20} />
                </button>
              </div>
            </div>
          )}
        </div>
        </>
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

      {/* Chop etish uchun: faqat yig'ish ro'yxati */}
      <div className="print-only plan-print">
        <h1>{tr`Uzumga jo'natish · ${today}`}</h1>
        {shopGroups(ship).map(([shopId, list]) => (
          <table key={shopId || 'one'}>
            {byShop && <caption>{shopName.get(shopId)}</caption>}
            <thead>
              <tr>
                <th>№</th>
                <th>{tr`Artikul`}</th>
                <th>{tr`Mahsulot`}</th>
                <th>{tr`Soni`}</th>
                <th>✓</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={r.variant.id}>
                  <td>{i + 1}</td>
                  <td>{r.variant.code}</td>
                  <td>{fullLabel(r)}</td>
                  <td>{r.qty}</td>
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{tr`Jami`}</td>
                <td>{list.reduce((s, r) => s + r.qty, 0)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        ))}
      </div>
    </div>
  );
}

function PlanLine({
  row: r,
  settings,
  warning,
  open,
  onToggle,
  onQty,
}: {
  row: PlanRow;
  settings: PlanSettings;
  warning: string | null;
  open: boolean;
  onToggle: () => void;
  onQty: (v: number | null) => void;
}) {
  // Yozish paytida maydon bo'sh bo'lishi mumkin; bo'sh qoldirilsa — tavsiyaga qaytadi.
  const [blank, setBlank] = useState(false);
  const before = useRef<number | null>(null);
  const label = skuLabel(r);
  const tone = stockTone(r);
  const whyId = `plan-why-${r.variant.id}`;
  return (
    <div className="plan-line">
      <div className="plan-line__row">
        <div className="plan-line__text">
          {label && <span className="plan-line__name">{label}</span>}
          <span className={`plan-fact${tone ? ` is-${tone}` : ''}`}>{stockFact(r)}</span>
        </div>
        <button type="button" className="plan-why" aria-expanded={open} aria-controls={whyId} aria-label={tr`${fullLabel(r)}: nega ${num(r.suggested)} ta`} onClick={onToggle}>{tr`Nega?`}</button>
        <div className="plan-stepper">
          <button type="button" className="plan-step" aria-label={tr`${fullLabel(r)}: bitta kamaytirish`} disabled={r.qty <= 0} onClick={() => onQty(r.qty - 1)}>
            <Icon name="minus" size={16} />
          </button>
          <input
            id={`plan-qty-${r.variant.id}`}
            className="plan-stepper__input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={tr`${fullLabel(r)}: nechta jo'natiladi`}
            value={blank ? '' : String(r.qty)}
            onFocus={(e) => {
              before.current = r.overridden || r.need === 0 ? r.qty : null;
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setBlank(digits === '');
              if (digits !== '') onQty(Number(digits));
            }}
            onBlur={() => {
              if (blank) onQty(r.need > 0 ? null : r.qty);
              setBlank(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setBlank(false);
                onQty(before.current);
              }
            }}
          />
          <button type="button" className="plan-step" aria-label={tr`${fullLabel(r)}: bitta ko'paytirish`} onClick={() => onQty(r.qty + 1)}>
            <Icon name="plus" size={16} />
          </button>
        </div>
      </div>
      {open && (
        <p className="plan-explain" id={whyId}>
          {explain(r, settings)}
        </p>
      )}
      {r.overridden && (
        <div className="plan-edited">
          <span>{r.qty === 0 ? tr`Bu safar jo'natilmaydi` : r.daysAfter !== null ? tr`Jo'natsangiz, ${daysFact(r.daysAfter)}` : ''}</span>
          <button type="button" className="plan-link" onClick={() => onQty(null)}>
            {r.need > 0 ? tr`${num(r.suggested)} taga qaytarish` : tr`Ro'yxatdan olish`}
          </button>
        </div>
      )}
      {warning && <p className="plan-warning">{warning}</p>}
    </div>
  );
}
