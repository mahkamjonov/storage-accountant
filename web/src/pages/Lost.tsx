// "Yo'qolgan tovarlar": Uzumda izsiz yo'qolgan tovarlar va ular uchun tayyor ariza. FBO va FBS alohida, davr tanlanadi.
// Sarlavha — javobning o'zi, ostida hisob: qabul qilingan, undan sotilgan, qaytgan, hozir Uzumda va topilmagani.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateLabel, todayIso, type LostReport, type LostScheme, type LostState } from '../../../domain/index.ts';
import { api, ApiError } from '../api.ts';
import { Calc } from '../components/Calc.tsx';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, num, timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { ClaimDialog } from './lost/ClaimDialog.tsx';
import { claimLines } from './lost/claimFile.ts';
import { balanceOf, fullMark, markOf, monthsAgo, move, productsIn, sumOf, unitsIn, viewOf, type ClaimMark, type LostProduct, type LostView } from './lost/model.ts';
import { ReportCta } from './lost/ReportCta.tsx';
import { SettledDialog } from './lost/SettledDialog.tsx';

const TABS: { id: LostState; name: string; empty: string }[] = [
  { id: 'open', name: 'Topilmagan', empty: "Hammasi bo'yicha da'vo yuborilgan yoki hal bo'lgan." },
  { id: 'sent', name: "Da'vo yuborilgan", empty: "Hali da'vo yuborilmagan." },
  { id: 'done', name: "Hal bo'lgan", empty: "Uzum to'lagan yoki topib bergan tovarlar shu yerda turadi." },
];
const SCHEMES: { id: LostScheme; name: string; where: string }[] = [
  { id: 'fbo', name: 'FBO', where: 'Uzum ombori' },
  { id: 'fbs', name: 'FBS', where: 'xaridor qaytargan' },
];
type Period = 'all' | '3' | '6' | '12' | 'date';
const PERIODS: { id: Period; name: string }[] = [
  { id: 'all', name: 'Butun davr' },
  { id: '3', name: 'Oxirgi 3 oy' },
  { id: '6', name: 'Oxirgi 6 oy' },
  { id: '12', name: 'Oxirgi 1 yil' },
  { id: 'date', name: 'Sanadan boshlab…' },
];
/** Oldingi da'volar haqidagi savolga "bo'lmagan" deb javob berilgan (shu brauzerda). */
const NO_OLD_CLAIMS = 'slotbox.lost.noOldClaims';
const readFlag = () => {
  try {
    return localStorage.getItem(NO_OLD_CLAIMS) === '1';
  } catch {
    return false;
  }
};
/** Boshida shuncha kartochka, qolgani tugma bilan. */
const FIRST = 5;
/** Bitta bosishda ko'pi bilan shuncha so'rov (har biri vaqt bilan cheklangan). */
const MAX_ROUNDS = 150;

const about = (n: number) => `≈ ${compactMoney(n)} so'm`;

/** Uzum hujjatlarini o'qish: server vaqti cheklangan, tugaguncha davom ettiriladi. */
function useScan(onDone: () => void) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setScanning(true);
    setError(null);
    try {
      let done = false;
      for (let i = 0; i < MAX_ROUNDS && !done && alive.current; i++) {
        try {
          ({ done } = await api.lostScan());
        } catch (e) {
          // Shu payt Uzumdan oddiy yangilash ketayotgan bo'lsa — kutib, davom etamiz.
          if (!(e instanceof ApiError && e.code === 'SYNC_RUNNING') || i === MAX_ROUNDS - 1) throw e;
          await new Promise((r) => window.setTimeout(r, 5000));
        }
      }
      if (alive.current) onDone();
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      busy.current = false;
      if (alive.current) setScanning(false);
    }
  }, [onDone]);
  return { scanning, error, scan };
}

export function LostPage() {
  const { allShops, setAllShops, shops } = useShop();
  const toast = useToast();
  const state = useAsync(() => api.lost({ all: allShops }), [allShops]);
  const { scanning, error: scanError, scan } = useScan(state.reload);
  const [tab, setTab] = useState<LostState>('open');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheme, setScheme] = useState<LostScheme>('fbo');
  const [period, setPeriod] = useState<Period>('all');
  const [fromDay, setFromDay] = useState('');
  const [settling, setSettling] = useState(false);
  const [noOld, setNoOld] = useState(readFlag);
  const today = todayIso();
  const report = state.data?.report;

  // Birinchi marta — o'zi hisoblaydi, tugma izlash shart emas.
  const first = report?.linked === true && report.at === null;
  const started = useRef(false);
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    void scan();
  }, [first, scan]);

  async function mark(items: ClaimMark[], before: ClaimMark[], message: string) {
    if (saving || items.length === 0) return;
    setSaving(true);
    try {
      await api.setLostClaims(items, { all: allShops });
      toast.show({
        tone: 'ok',
        message,
        action: {
          label: 'Qaytarish',
          run: async () => {
            await api.setLostClaims(before, { all: allShops });
            return 'Avvalgi holatga qaytarildi';
          },
        },
      });
    } catch (e) {
      toast.show({ tone: 'error', message: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally {
      setSaving(false);
    }
  }
  const moveUnits = (skus: LostView[], from: LostState, to: LostState, message: string) => mark(move(skus, from, to), skus.map(fullMark), message);

  const ready = report?.at != null;
  const every = report?.skus ?? [];
  const from = period === 'all' ? null : period === 'date' ? fromDay || null : monthsAgo(today, Number(period));
  const whole = viewOf(every, scheme, null);
  const skus = from ? viewOf(every, scheme, from) : whole;
  const otherUnits = sumOf(viewOf(every, scheme === 'fbo' ? 'fbs' : 'fbo', from), 'open').units;
  /** Davrdan oldin ham yo'qolgan bo'lishi mumkin — sanasi aniq emas. */
  const earlier = sumOf(whole, 'open').units - sumOf(skus, 'open').units;
  const askOld = scheme === 'fbo' && !noOld && whole.length > 0 && every.every((s) => s.claim.done === 0);
  const total = balanceOf(whole);
  const sums = { open: sumOf(skus, 'open'), sent: sumOf(skus, 'sent'), done: sumOf(skus, 'done') };
  const missing = sums.open.units + sums.sent.units;
  const main = sums.open.units > 0 ? sums.open : sums.sent;
  const products = productsIn(skus, tab);
  const shown = all ? products : products.slice(0, FIRST);
  const shopName = allShops && shops.length > 1 ? new Map(shops.map((s) => [s.id, s.name])) : null;

  return (
    <div className="page lost-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title" aria-live="polite">
            {!ready ? "Yo'qolgan tovarlar" : missing > 0 ? `${num(missing)} dona tovaringiz topilmadi` : "Yo'qolgan tovar yo'q"}
          </h1>
          {ready && (
            <p className="plan-header__sub">
              {missing > 0
                ? scheme === 'fbs'
                  ? "Xaridor ularni qaytargan, lekin Uzum sizga hali bermagan."
                  : "Uzum ularni qabul qilgan. Lekin ular sotilmagan, sizga qaytmagan va Uzum omborida ham yo'q."
                : skus.length > 0
                  ? "Topilmagan tovarlarning hammasi hal bo'lgan."
                  : from && whole.length > 0
                    ? "Bu davrda yo'qolgani aniq tovar yo'q."
                    : scheme === 'fbs'
                      ? 'Xaridorlar qaytargan FBS tovarlarning hammasi sizga berilgan.'
                      : "Uzum qabul qilgan tovarlarning hammasi joyida: sotilgan, qaytgan yoki Uzum omborida turibdi."}
            </p>
          )}
          <div className="stock-meta">
            <ScopePicker />
            {report?.linked && ready && (
              <button type="button" className="stock-sync" onClick={scan} disabled={scanning} title="Uzum hujjatlaridan qayta hisoblash">
                <Icon name="sync" size={18} className={scanning ? 'spin' : undefined} />
                <span>{scanning ? 'Hisoblanmoqda…' : `${timeAgo(report.at!)} hisoblandi`}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {scanError && <ErrorBox error={scanError} onRetry={scan} />}

      {!report ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={5} />
      ) : !report.linked ? (
        <Empty
          title="Bu do'kon Uzumga ulanmagan"
          action={
            <Link to="/profil" className="btn btn--secondary btn--sm">
              Uzumni ulash
            </Link>
          }
        >
          Yo'qolgan tovarlar Uzumning o'z hujjatlaridan topiladi.
        </Empty>
      ) : !ready ? (
        scanError ? null : (
          <>
            <p className="lost-wait" role="status">
              <span className="spinner" aria-hidden="true" />
              Uzumdagi hamma nakladnoy, sotuv va qaytarishlar o'qilyapti. Birinchi marta bir necha daqiqa olishi mumkin.
            </p>
            <SkeletonList rows={4} />
          </>
        )
      ) : (
        <>
          <div className="lost-filter">
            <div className="segmented" role="radiogroup" aria-label="Sotuv turi">
              {SCHEMES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={scheme === s.id}
                  className={`segmented__option${scheme === s.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setScheme(s.id);
                    setTab('open');
                    setOpen(null);
                    setAll(false);
                  }}
                >
                  {s.name}
                  <span className="lost-filter__where">{s.where}</span>
                  {s.id !== scheme && otherUnits > 0 && <span className="segmented__count">{num(otherUnits)}</span>}
                </button>
              ))}
            </div>
            <label className="lost-filter__period">
              <span>Qachon yo'qolgan</span>
              <select
                className="input"
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value as Period);
                  setOpen(null);
                  setAll(false);
                }}
              >
                {PERIODS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {period === 'date' && <input type="date" className="input lost-filter__day" aria-label="Shu kundan boshlab" max={today} value={fromDay} onChange={(e) => setFromDay(e.target.value)} />}
          </div>
          {from && earlier > 0 && (
            <p className="lost-note">
              {formatDateLabel(from, today)} kunidan keyin yo'qolgani aniq bo'lganlari ko'rsatilyapti. Yana {num(earlier)} donasi undan oldin ham yo'qolgan bo'lishi mumkin: Uzum yo'qolgan kunni aytmaydi.
            </p>
          )}

          {askOld && (
            <div className="calc-todo">
              <p>
                <strong>Oldin Uzumdan pul olganmisiz?</strong> Ko'rsatib qo'ysangiz, o'sha tovarlar qayta sanalmaydi.
              </p>
              <div className="lost-ask">
                <button type="button" className="btn btn--secondary" onClick={() => setSettling(true)}>
                  Ha, ko'rsataman
                </button>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setNoOld(true);
                    try {
                      localStorage.setItem(NO_OLD_CLAIMS, '1');
                    } catch {
                      // Saqlanmasa — keyingi safar yana so'raladi.
                    }
                  }}
                >
                  Olmaganman
                </button>
              </div>
            </div>
          )}

          {skus.length > 0 && (
            <section className="calc-card" aria-labelledby="lost-money">
              <div className="calc-card__top">
                <div>
                  <h2 id="lost-money" className="calc-card__title">
                    {sums.open.units > 0 ? "Uzumdan so'rash mumkin, taxminan" : sums.sent.units > 0 ? "Da'vo yuborilgan, taxminan" : "Hal bo'lgan, taxminan"}
                  </h2>
                  <strong className="calc-card__sum">{compactMoney((missing > 0 ? main : sums.done).money)} so'm</strong>
                </div>
              </div>
              {sums.open.units > 0 && <ReportCta lines={claimLines(skus)} onClick={() => setDialog(true)} />}
              {/* Hisob butun davrniki: qabul va sotuv shundan tenglashadi. */}
              <Calc
                rows={[
                  scheme === 'fbo'
                    ? { name: 'Uzum qabul qilgan', value: num(total.accepted), note: `Shu ${num(whole.length)} ta SKU, dona` }
                    : { name: 'Xaridor qaytargan', value: num(total.accepted), note: `Shu ${num(whole.length)} ta SKU, dona` },
                  ...(scheme === 'fbo' ? [{ name: 'Sotilgan', value: num(total.sold), note: "Yo'ldagilar bilan" }] : []),
                  { name: scheme === 'fbo' ? 'Sizga qaytgan' : 'Sizga berilgan', value: num(total.back), note: scheme === 'fbo' ? 'Brak bilan birga' : 'Qaytarish hujjatlarida' },
                  ...(scheme === 'fbo' ? [{ name: 'Hozir Uzumda', value: num(total.active), note: 'Sotuvda turibdi' }] : []),
                  ...(total.way > 0 ? [{ name: "Kelishi mumkin", value: num(total.way), note: 'Yaqinda qaytgan' }] : []),
                  {
                    name: 'Topilmadi',
                    value: num(total.lost),
                    note: from ? `Shu davrda ${num(missing)} dona` : sums.done.units > 0 ? `${num(sums.done.units)} donasi hal bo'lgan` : "Qayerdaligi noma'lum",
                    tone: 'danger' as const,
                  },
                ]}
              />
              <p className="calc-card__note">
                Uzumning o'z sonlaridan hisoblandi. Yo'qolganini Uzum omborni tekshirib tasdiqlaydi.
                {main.unpriced > 0 && ` ${num(main.unpriced)} donaning narxi noma'lum, summaga kirmagan.`}
              </p>
            </section>
          )}

          {skus.length > 0 && (
            <>
              <div className="lost-tiles" role="group" aria-label="Holati">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`stock-tile stock-tile--${t.id === 'open' ? 'out' : t.id}${sums[t.id].units ? '' : ' is-zero'}`}
                    aria-pressed={tab === t.id}
                    onClick={() => {
                      setTab(t.id);
                      setOpen(null);
                      setAll(false);
                    }}
                  >
                    <span className="stock-tile__name">{t.name}</span>
                    <span className="stock-tile__count">
                      <strong>{num(sums[t.id].units)}</strong> dona
                    </span>
                  </button>
                ))}
              </div>

              {products.length === 0 ? (
                <p className="lost-empty">{TABS.find((t) => t.id === tab)!.empty}</p>
              ) : (
                <ul className="stock-list" role="list">
                  {shown.map((p) => (
                    <LostCard
                      key={p.key}
                      product={p}
                      state={tab}
                      shopName={shopName?.get(p.shopId)}
                      open={open === p.key}
                      busy={saving}
                      onToggle={() => setOpen(open === p.key ? null : p.key)}
                      onMove={(to, message, only) => void moveUnits(only ?? p.skus, tab, to, message).catch(() => {})}
                    />
                  ))}
                </ul>
              )}
              {products.length > shown.length && (
                <button type="button" className="btn btn--secondary lost-more" onClick={() => setAll(true)}>
                  Yana {num(products.length - shown.length)} ta mahsulot
                </button>
              )}
            </>
          )}

          {whole.length > 0 && !askOld && scheme === 'fbo' && (
            <button type="button" className="text-link lost-old" onClick={() => setSettling(true)}>
              Oldin hal bo'lgan da'voni ko'rsatish
            </button>
          )}

          {every.length === 0 && !allShops && shops.filter((s) => s.uzumShopId != null).length > 1 && (
            <div className="lost-empty">
              <p>Bu faqat shu do'kon bo'yicha. Boshqa do'konlaringizni ham tekshiring.</p>
              <button type="button" className="btn btn--secondary" onClick={() => setAllShops(true)}>
                Barcha do'konlarni ko'rish
              </button>
            </div>
          )}

          {scheme === 'fbo' && report.short.length > 0 && <ShortInvoices report={report} shopName={shopName} />}
        </>
      )}

      <ClaimDialog
        open={dialog}
        skus={skus}
        scheme={scheme === 'fbo' ? 'FBO' : 'FBS'}
        date={today}
        onClose={() => setDialog(false)}
        onSent={async () => {
          await moveUnits(skus, 'open', 'sent', "Da'vo yuborilgan deb belgilandi");
          setDialog(false);
          setTab('sent');
        }}
      />
      <SettledDialog
        open={settling}
        skus={every}
        today={today}
        onClose={() => setSettling(false)}
        onSave={async (marks) => {
          const before = every.filter((s) => marks.some((m) => m.skuId === s.skuId && m.scheme === s.scheme)).map(markOf);
          await mark(marks, before, "Hal bo'lgan tovarlar belgilandi");
          setSettling(false);
        }}
      />
    </div>
  );
}

function LostCard({
  product: p,
  state,
  shopName,
  open,
  busy,
  onToggle,
  onMove,
}: {
  product: LostProduct;
  state: LostState;
  shopName?: string;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onMove: (to: LostState, message: string, only?: LostView[]) => void;
}) {
  const [why, setWhy] = useState<number | null>(null);
  return (
    <li className="stock-card">
      <button type="button" className="stock-row stock-row--button lost-row" aria-expanded={open} onClick={onToggle}>
        <span className={`stock-row__chevron${open ? ' is-open' : ''}`}>
          <Icon name="expand" size={18} />
        </span>
        <Thumb src={p.image} />
        <span className="stock-row__text">
          <span className="stock-row__name">{p.name}</span>
          <span className="stock-row__meta">{[shopName, `${num(p.skus.length)} ta SKU`].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="lost-row__sum">
          <strong>{num(p.sum.units)} dona</strong>
          <small>{p.sum.money > 0 ? about(p.sum.money) : "narxi noma'lum"}</small>
        </span>
      </button>
      {open && (
        <ul className="lost-skus" role="list">
          {p.skus.map((s) => (
            <li key={s.skuId}>
              <div className="lost-sku">
                <span className="lost-sku__name">{s.label}</span>
                <button type="button" className="text-link" aria-expanded={why === s.skuId} aria-label={`${s.label}: nega topilmadi?`} onClick={() => setWhy(why === s.skuId ? null : s.skuId)}>
                  Nega?
                </button>
                <strong className="lost-sku__units">{num(unitsIn(s, state))} dona</strong>
              </div>
              {why === s.skuId && <Why sku={s} />}
              {why === s.skuId && p.skus.length > 1 && state !== 'done' && (
                <button type="button" className="text-link" disabled={busy} onClick={() => onMove('done', "Hal bo'lganlarga o'tkazildi", [s])}>
                  Faqat shu SKU hal bo'lgan
                </button>
              )}
            </li>
          ))}
          <li className="lost-actions">
            {state === 'done' ? (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('open', "Topilmaganlarga qaytarildi")}>
                Hali hal bo'lmagan
              </button>
            ) : (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('done', "Hal bo'lganlarga o'tkazildi")}>
                Uzum to'ladi yoki topdi
              </button>
            )}
            {state === 'sent' && (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('open', "Topilmaganlarga qaytarildi")}>
                Da'vo yuborilmagan
              </button>
            )}
          </li>
        </ul>
      )}
    </li>
  );
}

const PRICE_FROM = {
  '30': "oxirgi 30 kundagi o'rtacha sotuv narxi",
  '90': "oxirgi 90 kundagi o'rtacha sotuv narxi",
  last: 'oxirgi sotuv narxi',
  current: 'Uzumdagi hozirgi narx',
} as const;

function Why({ sku: s }: { sku: LostView }) {
  const fbs = s.scheme === 'fbs';
  const last = s.since.at(-1);
  const lines: [string, number][] = [
    ['Sotilgan', s.sold],
    ["Yaqinda qaytgan, hali yetib kelmagan bo'lishi mumkin", s.way],
    [fbs ? 'Sizga berilgan' : 'Sizga qaytgan', s.returned],
    ["Shu mahsulotning boshqa SKU'siga yozilgan", s.mixed],
    ['Brak', s.defected],
    ['Hozir Uzumda', s.active],
  ];
  return (
    <div className="slip lost-why">
      <dl className="slip__lines">
        <div>
          <dt>{fbs ? 'Xaridor qaytargan' : 'Uzum qabul qilgan'}</dt>
          <dd>{num(s.accepted)}</dd>
        </div>
        {lines
          .filter(([, n]) => n > 0)
          .map(([name, n]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{num(n)}</dd>
            </div>
          ))}
        <div className="slip__end">
          <dt>Topilmadi</dt>
          <dd>{num(s.full.lost)} dona</dd>
        </div>
      </dl>
      <div className="slip__notes">
        {s.price ? (
          <p>
            <strong>1 donasi uchun {money(s.price.unit)} so'm.</strong> Bu {PRICE_FROM[s.price.from]}, undan Uzum komissiyasi ayirilgan. Uzum shunday hisoblaydi.
          </p>
        ) : (
          <p>Narxi noma'lum: bu SKU sotilmagan va Uzumda narxi yo'q.</p>
        )}
        {last && (
          <p>
            {s.since.length === 1
              ? `Yo'qolgan vaqti: ${formatDateLabel(last[0])} kunidan keyin.`
              : `Yo'qolgan vaqti: birinchisi ${formatDateLabel(s.since[0]![0])} kunidan keyin, oxirgisi ${formatDateLabel(last[0])} kunidan keyin.`}{' '}
            Aniq kunini Uzum aytmaydi.
          </p>
        )}
        <p>SKU: {s.code}</p>
      </div>
    </div>
  );
}

function ShortInvoices({ report, shopName }: { report: LostReport; shopName: Map<string, string> | null }) {
  const [all, setAll] = useState(false);
  const list = all ? report.short : report.short.slice(0, FIRST);
  const units = report.short.reduce((n, i) => n + i.sent - i.accepted, 0);
  return (
    <section className="calc-card lost-short" aria-labelledby="lost-short">
      <div>
        <h2 id="lost-short" className="lost-short__title">
          Uzum kam qabul qilgan nakladnoylar
        </h2>
        <p className="calc-card__note">Oxirgi 12 oyda {num(units)} dona. Bular yuqoridagi hisobga kirmagan: avval jo'natgan soningizni tekshiring.</p>
      </div>
      <ul role="list">
        {list.map((i) => (
          <li key={i.id}>
            <span className="lost-short__text">
              <strong>{formatDateLabel(i.date)}</strong>
              <span>
                {num(i.sent)} dona jo'natildi, {num(i.accepted)} dona qabul qilindi
              </span>
              <small>{[`№${i.number}`, shopName?.get(i.shopId)].filter(Boolean).join(' · ')}</small>
            </span>
            <strong className="lost-short__diff">{num(i.sent - i.accepted)} dona kam</strong>
          </li>
        ))}
      </ul>
      {report.short.length > list.length && (
        <button type="button" className="text-link" onClick={() => setAll(true)}>
          Yana {num(report.short.length - list.length)} ta nakladnoy
        </button>
      )}
    </section>
  );
}
