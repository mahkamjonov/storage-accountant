// Moliya: Uzumdagi pul, sof foyda, tushum qayerga ketgani va o'z xarajatlari bitta sahifada. Hisob — domain/money.ts.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  addDays, balanceOf, daysBetween, monthLength, moneyBars, moneyBefore, moneyBetween, moneyOps, moneyView, MONTHS, ORDER_PLACES, returnHolds, salesProfit, shiftMonth, todayIso, yattUse,
  type MoneyReport, type MoneyView, type OrderPlace, type OwnExpense,
} from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useScan } from '../scan.ts';
import { useShop } from '../shop.tsx';
import { useTax, type Tax } from '../tax.ts';
import { downloadBlob, writeXlsx } from '../xlsx.ts';
import { Drawer } from './money/Drawer.tsx';
import { Ops } from './money/Ops.tsx';
import { CATEGORY, CHARGES, PLACES, STATES, TERMS, type Part, type Term } from './money/terms.ts';
import { periodOf, rangeLabel, readChoice, writeChoice } from './reports/period.ts';
import { dayNum, dayText, monthOf } from './supply/dates.ts';

const CABINET = 'https://seller.uzum.uz';
const capital = (s: string) => s.replace(/^./, (x) => x.toUpperCase());
/** Tor joydagi oy nomi: "yan", "dek"; iyun va iyul farqlansin. */
const shortMonth = (iso: string) => monthOf(iso).replace(/^iyu([nl])$/, 'iy$1').slice(0, 3);
const share = (part: number, whole: number) => (whole > 0 && part !== 0 ? `${(Math.round((part / whole) * 1000) / 10).toString().replace('.', ',').replace('-', '−')}%` : '');

function Tile({ icon, part }: { icon: IconName; part?: string }) {
  return <span className="mb-tile" style={part ? ({ '--c': `var(--color-part-${part})` } as CSSProperties) : undefined}><Icon name={icon} size={21} /></span>;
}

export function MoneyPage() {
  const { shops, allShops, shop, owner } = useShop();
  const linked = shops.filter((s) => s.uzumShopId != null);
  const today = todayIso();
  const [query, setQuery] = useSearchParams();
  const asked = readChoice(query, today);
  // Bu sahifada tanlov qisqa: 7 yoki 30 kun, oy va yil.
  const choice = asked.mode === 'd7' || asked.mode === 'd30' ? { ...asked, back: 0 } : asked.mode === 'month' || asked.mode === 'year' ? asked : { ...asked, mode: 'month' as const, back: 0 };
  const period = periodOf(choice, today);
  const key = `${period.from}/${period.to}/${linked.length}`;
  const state = useAsync(() => (linked.length ? api.money(period).then((r) => ({ key, report: r.report })) : Promise.resolve(null)), [key], { keep: true });
  const [own, setOwn] = useState<OwnExpense[] | null>(null);
  const loaded = state.data?.report;
  const report = useMemo(() => loaded && (own ? { ...loaded, own } : loaded), [loaded, own]);
  const fresh = state.data?.key === key;
  const tax = useTax();
  const [term, setTerm] = useState<Term | null>(null);
  const sel = allShops || linked.length <= 1 ? null : (shop?.id ?? null);

  // Ulanishdan oldingi sotuvlar hali yig'ilmagan bo'lsa — o'zi yig'adi.
  const past = useScan(api.collectPast, state.reload, { live: true });
  const collecting = loaded?.collecting ?? null;
  const started = useRef(false);
  const { scan } = past;
  useEffect(() => {
    if (!collecting || started.current) return;
    started.current = true;
    void scan();
  }, [collecting, scan]);

  const go = (mode: 'd7' | 'd30' | 'month' | 'year', back: number) => setQuery(writeChoice({ ...choice, mode, back }), { replace: true });
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = today.slice(0, 7);
  const first = loaded?.firstDate ?? null;
  const gone = (m: string) => (thisYear - Number(m.slice(0, 4))) * 12 + Number(thisMonth.slice(5)) - Number(m.slice(5, 7));
  const months = Array.from({ length: Math.min(24, Math.max(first ? gone(first) : 0, choice.mode === 'month' ? choice.back : 0) + 1) }, (_, i) => i);
  const years = Array.from({ length: Math.min(6, Math.max(first ? thisYear - Number(first.slice(0, 4)) : 0, choice.mode === 'year' ? choice.back : 0) + 1) }, (_, i) => i);
  const monthName = (back: number) => {
    const m = shiftMonth(thisMonth, -back);
    return `${capital(MONTHS[Number(m.slice(5)) - 1]!)}${m.startsWith(String(thisYear)) ? '' : ` ${m.slice(0, 4)}`}`;
  };

  return (
    <div className="page mb">
      <header className="mb-head">
        <h1 className="plan-header__title">{TITLE}</h1>
        {linked.length > 1 && <ScopePicker />}
        <label className="mb-when">
          <Icon name="calendar" size={18} />
          <span className="sr-only">{tr`Davr`}</span>
          <select value={`${choice.mode}:${choice.back}`} onChange={(e) => { const [mode, back] = e.target.value.split(':'); go(mode as 'month', Number(back)); }}>
            <option value="d7:0">{tr`7 kun`}</option>
            <option value="d30:0">{tr`30 kun`}</option>
            <optgroup label={tr`Oy`}>{months.map((i) => <option key={i} value={`month:${i}`}>{monthName(i)}</option>)}</optgroup>
            <optgroup label={tr`Yil`}>{years.map((i) => <option key={i} value={`year:${i}`}>{tr`${thisYear - i}-yil`}</option>)}</optgroup>
          </select>
          <Icon name="expand" size={14} />
        </label>
        {linked.length > 0 && owner && <button type="button" className="btn btn--secondary mb-add" disabled={!report} onClick={() => setTerm('own')}><Icon name="plus" size={18} />{tr`Xarajat`}</button>}
      </header>

      {!linked.length ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`} action={<Link to="/profil" className="btn btn--primary btn--sm">{tr`Uzumni ulash`}</Link>}>{tr`Moliya Uzumdagi sotuvlardan hisoblanadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : !report || !tax.loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : (
        <>
          {state.error && <ErrorBox error={state.error} onRetry={state.reload} />}
          {past.scanning ? (
            <p className="lost-wait" role="status">
              <span className="spinner" aria-hidden="true" />
              {collecting === 'expenses' || past.percent === 100
                ? tr`Eski saqlash va reklama xarajatlari Uzumdan olinyapti. Foyda biroz o'zgarishi mumkin.`
                : tr`Eski sotuvlar Uzumdan olinyapti${past.percent > 0 ? `: ${past.percent}%` : ''}. Sonlar avtomatik ko'payadi.`}
            </p>
          ) : (
            past.error && collecting && <ErrorBox error={past.error} onRetry={() => void scan()} />
          )}
          <div className={`mb-body${fresh ? '' : ' is-loading'}`} aria-busy={!fresh}>
            <Board report={report} shop={sel} tax={tax} today={today} term={term} setTerm={setTerm} onOwn={setOwn} onMonth={(m) => { go('month', gone(m)); window.scrollTo(0, 0); }} />
          </div>
        </>
      )}
    </div>
  );
}

const TITLE = tr`Moliya`;

function Board({ report: r, shop, tax, today, term, setTerm, onOwn, onMonth }: {
  report: MoneyReport;
  shop: string | null;
  tax: Tax;
  today: string;
  term: Term | null;
  setTerm: (t: Term | null) => void;
  onOwn: (own: OwnExpense[]) => void;
  onMonth: (month: string) => void;
}) {
  const { select, setAllShops, shops } = useShop();
  const toast = useToast();
  const v = useMemo(() => moneyView(r, shop, tax.rate), [r, shop, tax.rate]);
  const before = useMemo(() => moneyBefore(r, shop, tax.rate), [r, shop, tax.rate]);
  const ops = useMemo(() => moneyOps(r, shop, today), [r, shop, today]);
  const label = capital(rangeLabel(r.from, r.to, today));
  const was = r.previous ? rangeLabel(r.previous.from, r.previous.to, today) : '';
  const guess = v.guessUnits > 0;
  const balance = balanceOf(r.payouts, today);
  const kept = v.revenue > 0 ? Math.round((v.net / v.revenue) * 1000) / 10 : 0;
  const quiet = v.revenue === 0 && v.servicesSum === 0 && v.own === 0;

  function excel() {
    const rows: [string, number | null][] = [
      [TERMS.revenue.name, v.revenue], [tr`Sotildi, dona`, v.units], [TERMS.cost.name, v.cost],
      ...(v.feesMerged ? [[tr`Komissiya va logistika`, v.commission] as [string, number]] : [[TERMS.commission.name, v.commission] as [string, number], [TERMS.logistics.name, v.logistics] as [string, number]]),
      ...(Object.keys(CHARGES) as (keyof typeof CHARGES)[]).filter((k) => v.services?.[k]).map((k): [string, number] => [CHARGES[k].name, v.services![k]]),
      [TERMS.own.name, v.own], [TERMS.tax.name, tax.rate === null ? null : v.tax],
      ...(v.noCost.units ? [[TERMS.noCost.name, v.noCost.left] as [string, number]] : []),
      [TERMS.net.name, v.known ? v.net : null],
    ];
    const sum = { header: tr`Summa, so'm`, width: 18 };
    const days = Array.from({ length: daysBetween(r.from, r.to) }, (_, i) => addDays(r.from, i));
    downloadBlob(
      writeXlsx([
        { name: TITLE, columns: [{ header: `${r.from} – ${r.to}`, width: 34 }, sum], rows },
        { name: tr`Kunlar`, columns: [{ header: tr`Sana`, width: 14 }, { header: TERMS.revenue.name, width: 16 }, { header: TERMS.net.name, width: 16 }], rows: days.map((d) => { const x = moneyBetween(r, shop, tax.rate, d, d); return [d, x.revenue, v.known ? x.net : null]; }) },
        { name: TERMS.ops.name, columns: [{ header: tr`Sana`, width: 14 }, { header: tr`Nima`, width: 48 }, { header: tr`Do'kon`, width: 20 }, sum], rows: ops.map((o) => [o.date, o.kind === 'sale' ? o.title : o.kind === 'charge' ? CHARGES[o.charge].name : o.kind === 'own' ? CATEGORY[o.category] : tr`Uzum pul o'tkazdi`, shops.find((s) => s.id === o.shopId)?.name ?? null, o.amount]) },
      ]),
      `sellerbox-moliya-${r.from}-${r.to}.xlsx`,
    );
    toast.show({ tone: 'ok', message: tr`Hisobot yuklab olindi.` });
    setTerm(null);
  }

  return (
    <>
      <div className="mb-top">
        <button type="button" className="mb-card mb-balance" onClick={() => setTerm('balance')}>
          <span className="mb-hd"><Tile icon="wallet" />{TERMS.balance.name}<Icon name="chevron" size={18} /></span>
          <span className="mb-xl">≈ {money(balance.sum)} <small>{tr`so'm`}</small></span>
          <span className="mb-sub">{tr`Uzumda turgan, hali sizga o'tmagan pul.`} {r.whole && shops.length > 1 ? tr`Bugungi holat, hamma do'kon` : tr`Bugungi holat`}</span>
        </button>
        <button type="button" className="mb-card" onClick={() => setTerm('net')}>
          <span className="mb-hd"><Tile icon="chart" part="net" />{TERMS.net.name}<Icon name="chevron" size={18} /></span>
          {v.known ? (
            <>
              <span className={`mb-xl${v.net < 0 && !guess ? ' is-loss' : ''}`}>{guess ? '≈ ' : ''}{money(v.net)} <small>{tr`so'm`}</small></span>
              <Than now={v.net} was={before?.net ?? null} label={was} guess={guess} />
              <span className="mb-sub">
                {quiet ? tr`Bu davrda sotuv ham, xarajat ham yo'q`
                  : v.revenue === 0 ? tr`Sotuv yo'q, xarajat bor`
                  : v.noCost.units > 0 ? tr`${num(v.noCost.units)} dona sotuvning tannarxi yozilmagan, foydaga qo'shilmagan`
                  : kept >= 0 ? tr`Har 100 so'm savdodan ${String(kept).replace('.', ',')} so'm sizga qoldi`
                  : tr`Har 100 so'm savdoda ${String(-kept).replace('.', ',')} so'm zarar`}
              </span>
            </>
          ) : (
            <span className="mb-sub">{tr`Foyda chiqishi uchun tovarlarning tannarxini yozing.`}</span>
          )}
        </button>
        <button type="button" className="mb-card" onClick={() => setTerm('revenue')}>
          <span className="mb-hd"><Tile icon="sold" part="revenue" />{TERMS.revenue.name}<Icon name="chevron" size={18} /></span>
          <span className="mb-xl">{money(v.revenue)} <small>{tr`so'm`}</small></span>
          <Than now={v.revenue} was={before?.revenue ?? null} label={was} />
          <span className="mb-sub">{tr`Xaridorlar shu davrda to'lagan pul, xarajatlar ayrilmagan.`} {tr`${num(v.units)} dona`}</span>
        </button>
      </div>

      <Coming report={r} today={today} />

      <div className="mb-mid">
        <Where view={v} tax={tax} onOpen={setTerm} />
        <Storage report={r} view={v} shop={shop} today={today} />
      </div>
      {!quiet && <Chart report={r} shop={shop} tax={tax} known={v.known} guess={guess} onMonth={onMonth} />}
      {shop === null && <ShopCards report={r} tax={tax} onPick={(id) => { setAllShops(false); select(id); window.scrollTo(0, 0); }} />}
      <div className={`mb-mid${r.year && shop === null ? '' : ' is-one'}`}>
        <Orders report={r} shop={shop} />
        {r.year && shop === null && <Limit year={r.year} />}
      </div>
      <Goods report={r} shop={shop} tax={tax} />
      {ops.length > 0 && (
        <section className="mb-card">
          <div className="mb-bar"><h2>{TERMS.ops.name}</h2>{ops.length > 5 && <button type="button" className="mb-link" onClick={() => setTerm('ops')}>{tr`Hammasini ko'rish`}</button>}</div>
          <Ops list={ops.slice(0, 5)} />
        </section>
      )}
      {term && <Drawer key={term} term={term} onClose={() => setTerm(null)} report={r} view={v} shop={shop} tax={tax} label={label} today={today} ops={ops} onOwn={onOwn} onExcel={excel} />}
    </>
  );
}

/** "1–29-noyabrdan 57% kam". Taxminiy foydada yashil yoki qizil ishlatilmaydi. */
function Than({ now, was, label, guess }: { now: number; was: number | null; label: string; guess?: boolean }) {
  if (was === null || was === 0) return null;
  const change = Math.round(((now - was) / Math.abs(was)) * 100);
  const text = was < 0 ? (now > 0 ? tr`${label}: zarar edi` : null)
    : now < 0 ? tr`${label}: foyda edi`
    : change === 0 ? tr`${label} bilan teng`
    : change > 0 ? tr`${label}dan ${num(change)}% ko'p` : tr`${label}dan ${num(-change)}% kam`;
  if (!text) return null;
  return <span><span className={`mb-pill${guess ? ' is-guess' : now < was ? ' is-down' : ''}`}>{text}</span></span>;
}

function Coming({ report: r, today }: { report: MoneyReport; today: string }) {
  const { closed } = useShop();
  const coming = balanceOf(r.payouts, today).coming.filter((p) => p.net > 0);
  const { waiting } = r.payouts;
  if (!coming.length && waiting.sum <= 0) return null;
  const next = coming.slice(0, 2);
  const more = coming.slice(2).reduce((n, p) => n + p.net, 0);
  return (
    <section className="mb-card">
      <div className="mb-bar">
        <h2>{tr`Kutilayotgan to'lovlar`}</h2>
        {!closed.includes('tolovlar') && <Link to="/tolovlar" className="btn mb-soft"><Icon name="calendar" size={18} />{tr`To'lovlar kalendari`}</Link>}
      </div>
      <ul className="mb-pays" role="list">
        {next.map((p) => (
          <li key={p.date}>
            <span className="mb-day"><b>{dayNum(p.date)}</b>{shortMonth(p.date)}</span>
            <span><b className="mb-num">≈ {tr`${money(p.net)} so'm`}</b><small>{p.open ? tr`${dayText(p.from)}dan beri xaridor olganlari, yana qo'shiladi` : tr`${rangeLabel(p.from, p.to, today)} kunlari xaridor olgan buyurtmalar`}</small></span>
          </li>
        ))}
        {waiting.sum > 0 && (
          <li>
            <span className="mb-day"><Icon name="truck" size={22} /></span>
            <span><b className="mb-num">{tr`${money(waiting.sum)} so'm`}</b><small>{tr`Yo'ldagi buyurtmalar. Sanasi xaridor olgach chiqadi`}</small></span>
          </li>
        )}
      </ul>
      {more > 0 && <p className="mb-sub mb-after">{tr`Keyingi to'lovlarda yana ≈ ${money(more)} so'm.`}</p>}
    </section>
  );
}

function Where({ view: v, tax, onOpen }: { view: MoneyView; tax: Tax; onOpen: (t: Term) => void }) {
  const [hot, setHot] = useState<Part | null>(null);
  const guess = v.guessUnits > 0;
  const loss = v.net < 0;
  const parts: { id: Part; n: number; show?: boolean }[] = [
    { id: 'cost', n: v.cost },
    { id: 'commission', n: v.commission },
    { id: 'logistics', n: v.logistics },
    { id: 'services', n: v.servicesSum, show: !v.services },
    { id: 'own', n: v.own, show: true },
    { id: 'tax', n: v.tax, show: tax.rate === null },
    { id: 'noCost', n: v.noCost.left, show: v.noCost.units > 0 },
    ...(v.known ? [{ id: 'net' as const, n: v.net, show: true }] : []),
  ];
  const slices = parts.filter((p) => p.n > 0);
  const total = slices.reduce((n, p) => n + p.n, 0);
  if (!total)
    return (
      <section className="mb-card">
        <h2>{tr`Pulingiz qayerga ketdi`}</h2>
        <p className="mb-none">{tr`Bu davrda sotuv ham, xarajat ham bo'lmagan.`}</p>
      </section>
    );
  const ring = 2 * Math.PI * 42;
  let at = 0;
  return (
    <section className="mb-card">
      <h2>{v.revenue > 0 ? tr`${compactMoney(v.revenue)} so'm qayerga ketdi` : tr`Nimaga pul ketdi`}</h2>
      <div className="mb-where">
        <div className="mb-donut">
          <svg viewBox="0 0 100 100" aria-hidden="true" className={hot ? 'has-hot' : undefined}>
            {slices.map(({ id, n }) => {
              const length = (n / total) * ring;
              const gap = slices.length > 1 ? Math.min(1.6, length * 0.4) : 0;
              const offset = -at;
              at += length;
              return <circle key={id} cx="50" cy="50" r="42" className={hot === id ? 'is-hot' : undefined} style={{ stroke: `var(--color-part-${id})` }} strokeDasharray={`${Math.max(0.6, length - gap)} ${ring}`} strokeDashoffset={offset} onPointerEnter={() => setHot(id)} onPointerLeave={() => setHot(null)} onClick={() => onOpen(id)} />;
            })}
          </svg>
          <div>
            {v.known ? (
              <><span>{loss ? (guess ? tr`Taxminan zarar` : tr`Zarar`) : guess ? tr`Sizga taxminan qoldi` : tr`Sizga qoldi`}</span><b className={`mb-num${loss && !guess ? ' is-loss' : ''}`}>{money(Math.abs(v.net))}</b><span>{tr`so'm`}</span></>
            ) : (
              <span>{tr`Foyda uchun tannarx kerak`}</span>
            )}
          </div>
        </div>
        <ul className="mb-parts" role="list">
          {parts.filter((p) => p.n !== 0 || p.show).map(({ id, n }) => {
            const wait = id === 'services' && !v.services;
            const noTax = id === 'tax' && tax.rate === null;
            const tone = id !== 'net' ? '' : guess ? ' is-net is-guess' : loss ? ' is-net is-down' : ' is-net';
            return (
              <li key={id}>
                <button type="button" className={`${hot === id ? 'is-hot' : ''}${tone}`} onPointerEnter={() => setHot(id)} onPointerLeave={() => setHot(null)} onClick={() => onOpen(id)}>
                  <Tile icon={TERMS[id].icon} part={id === 'net' ? (guess ? 'guess' : loss ? 'loss' : 'net') : id} />
                  <span>
                    <b>{id === 'commission' && v.feesMerged ? tr`Komissiya va logistika` : TERMS[id].name}</b>
                    <small>{id === 'tax' ? (noTax ? tr`Foizini tanlang` : tr`Tushumning ${String(tax.rate).replace('.', ',')} foizi`) : id === 'noCost' ? tr`${num(v.noCost.units)} dona, foydaga qo'shilmagan` : id === 'net' && guess ? tr`Taxminiy, tannarx Uzumdan olingan` : TERMS[id].hint}</small>
                  </span>
                  <span className="mb-num mb-parts__n">{wait ? <small>{tr`yig'ilmoqda`}</small> : noTax ? '' : <>{money(n)}<small>{share(n, v.revenue)}</small></>}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Storage({ report: r, view: v, shop, today }: { report: MoneyReport; view: MoneyView; shop: string | null; today: string }) {
  const { shops } = useShop();
  const holds = useMemo(() => returnHolds((r.charges ?? []).filter((c) => shop === null || c.shopId === shop)), [r.charges, shop]);
  if (!v.services)
    return (
      <section className="mb-card mb-calm">
        <span className="mb-hd"><Tile icon="box" />{CHARGES.stored.name}</span>
        <p className="mb-sub">{tr`Uzum haqlari hali yig'ilmoqda. Bir ozdan keyin shu yerda chiqadi.`}</p>
      </section>
    );
  const { returns, goods, stored } = v.services;
  const sum = returns + goods + stored;
  if (sum <= 0 && returns <= 0)
    return (
      <section className="mb-card mb-clear">
        <Tile icon="check" part="net" />
        <h2>{tr`Pullik saqlash yo'q`}</h2>
        <p className="mb-sub">{tr`Bu davrda Uzum saqlash uchun pul olmagan.`}</p>
      </section>
    );
  // Uzum xarajatni bir kun kechikib yozadi: oxirgi kunlarda ushlangan bo'lsa, qaytarish hali o'sha yerda.
  const here = (last: string) => last >= addDays(today, -3);
  return (
    <section className={`mb-card ${returns > 0 ? 'mb-storage' : 'mb-calm'}`}>
      <span className="mb-hd"><Tile icon="box" />{CHARGES.stored.name}</span>
      <span className={`mb-xl${returns > 0 ? ' is-loss' : ''}`}>{money(sum)} <small>{tr`so'm`}</small></span>
      {returns > 0 && goods > 0 && <div className="mb-split" aria-hidden="true"><i style={{ flex: returns }} /><i style={{ flex: goods }} /></div>}
      <ul role="list">
        {returns > 0 && (
          <li>
            <div><b>{CHARGES.returns.name}</b><b className="mb-num">{money(returns)}</b></div>
            {holds.slice(0, 3).map((h) => (
              <p key={`${h.shopId}${h.ref}`}>
                {shop === null && shops.length > 1 && h.shopId && `${shops.find((s) => s.id === h.shopId)?.name ?? ''}. `}
                {h.ref && tr`Qaytarish №${h.ref}. `}
                {here(h.last)
                  ? tr`Olib ketilmagan: shu davrda ${num(h.days)} kun, hozir har kuni ${money(h.perDay)} so'm ushlanyapti.`
                  : tr`Shu davrda ${num(h.days)} kun uchun ${money(h.amount)} so'm ushlangan.`}
              </p>
            ))}
            {holds.some((h) => here(h.last)) && <a className="btn" href={CABINET} target="_blank" rel="noopener noreferrer">{tr`Uzumda olib ketish`}</a>}
          </li>
        )}
        {goods !== 0 && <li className="is-goods"><div><b>{CHARGES.goods.name}</b><b className="mb-num">{money(goods)}</b></div><p>{goods < 0 ? tr`Uzum ortiqcha ushlaganini qaytargan.` : tr`Uzum omborida turgan tovarlaringiz uchun.`}</p></li>}
        {stored !== 0 && <li className="is-goods"><p>{tr`${money(stored)} so'm qaytarish va tovarga hali ajratilmagan, keyingi yangilanishda chiqadi.`}</p></li>}
      </ul>
    </section>
  );
}

/** Bitta grafik: ustun — tushum, uning pastki qismi — undan sizga qolgan sof foyda. Zarar nol chizig'idan pastda. */
function Chart({ report: r, shop, tax, known, guess, onMonth }: { report: MoneyReport; shop: string | null; tax: Tax; known: boolean; guess: boolean; onMonth: (month: string) => void }) {
  const [over, setOver] = useState<number | null>(null);
  const bars = useMemo(() => moneyBars(r, shop, tax.rate), [r, shop, tax.rate]);
  const values = bars.flatMap((b) => (known ? [b.revenue, b.net] : [b.revenue]));
  const top = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const size = top - low || 1;
  const zero = (-low / size) * 100;
  const best = bars.findIndex((b) => b.revenue === Math.max(...bars.map((x) => x.revenue)));
  const at = over !== null && over < bars.length ? over : best;
  const daily = bars.every((b) => b.from === b.to);
  const months = !daily && daysBetween(r.from, r.to) > 124;
  const name = (b: { from: string; to: string }) => (months ? `${capital(monthOf(b.from))}` : b.from === b.to ? dayText(b.from) : rangeLabel(b.from, b.to, todayIso()));
  if (bars.length < 2 || !values.some(Boolean)) return null;
  const shown = bars[at]!;
  const p = ((at + 0.5) / bars.length) * 100;
  const revenueText = (b: { revenue: number }) => tr`${money(b.revenue)} so'm`;
  const netText = (b: { net: number }) => `${guess ? '≈ ' : ''}${tr`${money(b.net)} so'm`}`;
  const bar = (n: number, kind: string) => {
    const height = `${Math.max(0.6, (Math.abs(n) / size) * 100)}%`;
    return <i className={`is-${kind}${n < 0 ? ' is-under' : ''}`} style={n < 0 ? { top: `${100 - zero}%`, height } : { bottom: `${zero}%`, height }} />;
  };
  return (
    <section className="mb-card">
      <div className="mb-bar">
        <h2>{months ? tr`Oylar bo'yicha` : daily ? tr`Kunlar bo'yicha` : tr`Haftalar bo'yicha`}</h2>
        {known && <p className="mb-key" aria-hidden="true"><span className="is-revenue">{TERMS.revenue.name}</span><span className={guess ? 'is-guess' : 'is-net'}>{TERMS.net.name}</span>{!guess && low < 0 && <span className="is-loss">{tr`Zarar`}</span>}</p>}
      </div>
      <div className="mb-plot" onPointerLeave={() => setOver(null)}>
        <div className="mb-tip" style={{ left: `${p}%`, transform: `translateX(-${p}%)` }}>
          <span>{name(shown)}</span>
          <span>{TERMS.revenue.name} <b className="mb-num">{revenueText(shown)}</b></span>
          {known && <span>{TERMS.net.name} <b className="mb-num">{netText(shown)}</b></span>}
        </div>
        <div className={`mb-bars${bars.length > 14 ? ' is-many' : ''}`}>
          {bars.map((b, i) => (
            <button key={b.from} type="button" className={i === at ? 'is-at' : undefined} aria-label={`${name(b)}. ${TERMS.revenue.name}: ${revenueText(b)}${known ? `, ${TERMS.net.name}: ${netText(b)}` : ''}`} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onClick={() => (months && monthLength(b.from.slice(0, 7)) ? onMonth(b.from.slice(0, 7)) : setOver(i))}>
              <span>
                {bar(b.revenue, 'revenue')}
                {known && b.net !== 0 && bar(b.net, guess ? 'guess' : 'net')}
              </span>
              <small>{months ? shortMonth(b.from) : dayNum(b.from)}</small>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function ShopCards({ report: r, tax, onPick }: { report: MoneyReport; tax: Tax; onPick: (id: string) => void }) {
  const { shops } = useShop();
  const list = useMemo(() => shops.filter((s) => s.uzumShopId != null).map((s) => ({ s, v: moneyView(r, s.id, tax.rate) })).filter((x) => x.v.revenue > 0 || x.v.servicesSum > 0).sort((a, b) => b.v.revenue - a.v.revenue), [shops, r, tax.rate]);
  if (list.length < 2) return null;
  return (
    <section className="mb-shops">
      <h2>{tr`Do'konlar`}</h2>
      <div>
        {list.map(({ s, v }) => {
          const guess = v.guessUnits > 0;
          return (
            <button key={s.id} type="button" className="mb-card" onClick={() => onPick(s.id)}>
              <span className="mb-hd"><span className="mb-ava" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span><span className="mb-cut">{s.name}</span><Icon name="chevron" size={18} /></span>
              <span>
                <span className="mb-sub">{!v.known ? TERMS.net.name : v.net < 0 ? (guess ? tr`Taxminan zarar` : tr`Zarar`) : guess ? tr`Taxminan foyda` : TERMS.net.name}</span>
                <span className={`mb-lg mb-num${v.known && v.net < 0 && !guess ? ' is-loss' : ''}`}>{v.known ? tr`${money(Math.abs(v.net))} so'm` : tr`tannarx kerak`}</span>
              </span>
              <span className="mb-line"><span>{TERMS.revenue.name}</span><span className="mb-num">{tr`${money(v.revenue)} so'm`}</span></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Orders({ report: r, shop }: { report: MoneyReport; shop: string | null }) {
  const mine = r.orders.filter((o) => shop === null || o.shopId === shop);
  const count = (place: OrderPlace, state?: string) => mine.reduce((n, o) => (o.place === place && (!state || o.state === state) ? n + o.count : n), 0);
  const [picked, setPicked] = useState<OrderPlace | null>(null);
  const place = picked ?? ORDER_PLACES.find((p) => count(p) > 0) ?? 'FBO';
  const total = count(place);
  const unknown = count(place, 'unknown');
  return (
    <section className="mb-card">
      <h2>{tr`Buyurtmalar`}</h2>
      <div className="mb-places" role="group" aria-label={tr`Sotuv turi`}>
        {ORDER_PLACES.map((p) => <button key={p} type="button" aria-pressed={place === p} onClick={() => setPicked(p)}><span>{p}</span><b className="mb-num">{tr`${num(count(p))} ta`}</b><small>{PLACES[p]}</small></button>)}
      </div>
      <div className="mb-orders">
        {(Object.keys(STATES) as (keyof typeof STATES)[]).map((s) => <div key={s} className={`is-${s}`}><b>{num(count(place, s))}</b><span>{STATES[s]}</span><small>{share(count(place, s), total)}</small></div>)}
      </div>
      {unknown > 0 && <p className="mb-sub mb-after">{tr`Yana ${num(unknown)} ta buyurtmaning holati hali yig'ilmoqda.`}</p>}
    </section>
  );
}

function Limit({ year }: { year: NonNullable<MoneyReport['year']> }) {
  const { share: used, left, ends } = yattUse(year);
  const ring = 2 * Math.PI * 42;
  const percent = used * 100;
  return (
    <section className="mb-card mb-limit">
      <div className="mb-ring">
        <svg viewBox="0 0 100 100" fill="none" strokeWidth="13" aria-hidden="true">
          <circle cx="50" cy="50" r="42" stroke="var(--color-track)" />
          {used > 0 && <circle cx="50" cy="50" r="42" stroke={`var(--color-part-${ends ? 'commission' : 'cost'})`} strokeLinecap="round" strokeDasharray={`${Math.min(1, used) * ring} ${ring}`} />}
        </svg>
        <b className="mb-num">{percent > 0 && percent < 1 ? '<1' : Math.floor(percent)}%</b>
      </div>
      <div>
        <h2>{TERMS.yatt.name}</h2>
        <p className="mb-sub">
          {left > 0 ? tr`Bu yil yana ${compactMoney(left)} so'mlik savdo qilsangiz bo'ladi.` : tr`Yillik savdo limitdan oshgan: endi QQS to'lanadi.`}{' '}
          {left > 0 && (ends ? tr`Shu sur'atda limit ${dayText(ends)} kuni tugaydi.` : tr`Shu sur'atda bu yil limit tugamaydi.`)}
        </p>
      </div>
    </section>
  );
}

function Goods({ report: r, shop, tax }: { report: MoneyReport; shop: string | null; tax: Tax }) {
  const list = useMemo(() => {
    const goods = new Map<string, { key: string; name: string; image: string | null; units: number; gain: number; guess: boolean }>();
    for (const s of r.skus) {
      const gain = shop === null || s.shopId === shop ? salesProfit(s, tax.rate) : null;
      if (gain === null) continue;
      const key = `${s.shopId}|${s.name}`;
      const g = goods.get(key) ?? { key, name: s.name, image: null, units: 0, gain: 0, guess: false };
      goods.set(key, { ...g, image: g.image ?? s.image, units: g.units + s.units, gain: g.gain + gain, guess: g.guess || s.uzumCost });
    }
    return [...goods.values()].filter((g) => g.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 6);
  }, [r.skus, shop, tax.rate]);
  if (list.length < 3) return null;
  return (
    <section className="mb-card">
      <h2>{tr`Eng ko'p foyda keltirgan tovarlar`}</h2>
      <p className="mb-sub">{tr`Saqlash, reklama va o'z xarajatlaringizdan oldingi foyda`}</p>
      <ul className="mb-goods" role="list">
        {list.map((g) => <li key={g.key}><Thumb src={g.image} size="lg" /><b className="mb-num">{g.guess ? '≈ ' : ''}{tr`${money(g.gain)} so'm`}</b><span>{g.name}</span><small>{tr`${num(g.units)} dona`}</small></li>)}
      </ul>
    </section>
  );
}
