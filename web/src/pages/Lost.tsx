// "Yo'qolgan tovarlar": Uzumda izsiz yo'qolgan tovarlar va ular uchun tayyor ariza. FBO va FBS alohida, davr tanlanadi.
// Sarlavha — javobning o'zi, ostida hisob: qabul qilingan, undan sotilgan, qaytgan, hozir Uzumda va topilmagani.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateLabel, daysBetween, todayIso, type LostReport, type LostScheme, type LostState } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { BoxMark } from '../components/Brand.tsx';
import { Calc } from '../components/Calc.tsx';
import { Calendar } from '../components/Calendar.tsx';
import { Pop } from '../components/Pop.tsx';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, num, timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useScan } from '../scan.ts';
import { plansWith, usePackages } from '../packages.ts';
import { useShop } from '../shop.tsx';
import { ClaimDialog } from './lost/ClaimDialog.tsx';
import { claimLines } from './lost/claimFile.ts';
import { balanceOf, fullMark, markOf, monthsAgo, move, pendingFile, priceless, productsIn, sendFile, sentSince, sumOf, unitsIn, viewOf, type ClaimMark, type LostProduct, type LostView } from './lost/model.ts';
import { PriceList } from './lost/PriceList.tsx';
import { ReportCta } from './lost/ReportCta.tsx';
import { SettledDialog } from './lost/SettledDialog.tsx';

const TABS: { id: LostState; name: string; empty: string }[] = [
  { id: 'open', name: tr`Topilmagan`, empty: tr`Hammasi bo'yicha da'vo yuborilgan yoki hal bo'lgan.` },
  { id: 'sent', name: tr`Da'vo yuborilgan`, empty: tr`Hali da'vo yuborilmagan.` },
  { id: 'done', name: tr`Hal bo'lgan`, empty: tr`Uzum to'lagan yoki topib bergan tovarlar shu yerda turadi.` },
];
const SCHEMES: { id: LostScheme; name: string; where: string }[] = [
  { id: 'fbo', name: 'FBO', where: tr`Uzum ombori` },
  { id: 'fbs', name: 'FBS', where: tr`xaridor qaytargan` },
];
/** Necha oy oldindan; `date` — tanlangan kundan. */
type Period = 'all' | '3' | '6' | '12' | 'date';
const PERIODS: { id: Exclude<Period, 'date'>; name: string }[] = [
  { id: 'all', name: tr`Butun davr` },
  { id: '3', name: tr`Oxirgi 3 oy` },
  { id: '6', name: tr`Oxirgi 6 oy` },
  { id: '12', name: tr`Oxirgi 1 yil` },
];

function SincePicker({ period, day, today, onChange }: { period: Period; day: string; today: string; onChange: (p: Period, day?: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const label = period === 'date' ? tr`${formatDateLabel(day, today)}dan beri` : PERIODS.find((p) => p.id === period)!.name;
  const set = (p: Period, d?: string) => { setOpen(false); onChange(p, d); };
  return (
    <div className="lost-filter__period">
      <span>{tr`Qachon yo'qolgan`}</span>
      <button ref={ref} type="button" className="pd-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={tr`Qachon yo'qolgan: ${label}`} onClick={() => setOpen(true)}><Icon name="calendar" size={18} /><span>{label}</span><Icon name="expand" size={14} /></button>
      {open && (
        <Pop anchor={ref} label={tr`Qachon yo'qolgan`} onClose={() => setOpen(false)}>
          <div className="pd">
            <div className="pd__quick is-two">{PERIODS.map((p) => <button key={p.id} type="button" aria-pressed={p.id === period} onClick={() => set(p.id)}>{p.name}</button>)}</div>
            <p className="pd__hint">{tr`Yoki qaysi kundan boshlab ko'rishni tanlang`}</p>
            <Calendar from={period === 'date' ? day : null} to={period === 'date' ? day : null} max={today} onPick={(d) => set('date', d)} />
          </div>
        </Pop>
      )}
    </div>
  );
}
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
const about = (n: number) => tr`≈ ${compactMoney(n)} so'm`;

export function LostPage() {
  const { allShops, setAllShops, shops } = useShop();
  const toast = useToast();
  const state = useAsync(() => api.lost({ all: allShops }), [allShops]);
  const { scanning, error: scanError, scan } = useScan(api.lostScan, state.reload);
  const [tab, setTab] = useState<LostState>('open');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picked, setScheme] = useState<LostScheme>('fbo');
  const [period, setPeriod] = useState<Period>('all');
  const [fromDay, setFromDay] = useState('');
  const [settling, setSettling] = useState(false);
  const [noOld, setNoOld] = useState(readFlag);
  const [pricing, setPricing] = useState(false);
  /** "Hali yo'q" deyilgan ariza: sahifa qayta ochilguncha so'ralmaydi. */
  const [notYet, setNotYet] = useState<string | null>(null);
  const today = todayIso();
  const report = state.data?.report;
  const closed = state.data?.closed;

  // Birinchi marta — o'zi hisoblaydi, tugma izlash shart emas.
  const known = report ?? closed;
  const first = known?.linked === true && known.at === null;
  const started = useRef(false);
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    void scan();
  }, [first, scan]);

  if (closed) return <LostClosed {...closed} scanning={scanning} />;

  async function mark(items: ClaimMark[], before: ClaimMark[], message: string) {
    if (saving || items.length === 0) return;
    setSaving(true);
    try {
      await api.setLostClaims(items, { all: allShops });
      toast.show({
        tone: 'ok',
        message,
        action: {
          label: tr`Qaytarish`,
          run: async () => {
            await api.setLostClaims(before, { all: allShops });
            return tr`Avvalgi holatga qaytarildi`;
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
  const moveUnits = (skus: LostView[], from: LostState, to: LostState, message: string) => mark(move(skus, from, to, today), skus.map(fullMark), message);

  const ready = report?.at != null;
  const every = report?.skus ?? [];
  /** FBS'da yo'qolgani bo'lmasa, tanlov ham ko'rinmaydi. */
  const hasFbs = every.some((s) => s.scheme === 'fbs');
  const scheme = hasFbs ? picked : 'fbo';
  const from = period === 'all' ? null : period === 'date' ? fromDay || null : monthsAgo(today, Number(period));
  const whole = viewOf(every, scheme, null);
  const skus = from ? viewOf(every, scheme, from) : whole;
  const otherUnits = sumOf(viewOf(every, scheme === 'fbo' ? 'fbs' : 'fbo', from), 'open').units;
  /** Davrdan oldin ham yo'qolgan bo'lishi mumkin — sanasi aniq emas. */
  const earlier = sumOf(whole, 'open').units - sumOf(skus, 'open').units;
  const file = pendingFile(whole, today);
  const askFile = file !== null && file.at !== notYet;
  const askOld = !askFile && scheme === 'fbo' && !noOld && whole.length > 0 && every.every((s) => s.claim.done === 0);
  const total = balanceOf(whole);
  const sums = { open: sumOf(skus, 'open'), sent: sumOf(skus, 'sent'), done: sumOf(skus, 'done') };
  const missing = sums.open.units + sums.sent.units;
  const main = sums.open.units > 0 ? sums.open : sums.sent;
  /** Kartadagi summa va uning izohi bitta to'plamdan. */
  const shownSum = missing > 0 ? main : sums.done;
  const shownState: LostState = sums.open.units > 0 ? 'open' : sums.sent.units > 0 ? 'sent' : 'done';
  const noPrice = priceless(skus, shownState);
  const products = productsIn(skus, tab);
  const shown = all ? products : products.slice(0, FIRST);
  const shopName = allShops && shops.length > 1 ? new Map(shops.map((s) => [s.id, s.name])) : null;

  return (
    <div className="page lost-page stock-page--new">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title" aria-live="polite">
            {!ready ? tr`Yo'qolgan tovarlar` : missing > 0 ? tr`${num(missing)} dona tovaringiz topilmadi` : tr`Yo'qolgan tovar yo'q`}
          </h1>
          {ready && (
            <p className="plan-header__sub">
              {missing > 0
                ? scheme === 'fbs'
                  ? tr`Xaridor ularni qaytargan, lekin Uzum sizga hali bermagan.`
                  : tr`Uzum ularni qabul qilgan. Lekin ular sotilmagan, sizga qaytmagan va Uzum omborida ham yo'q.`
                : skus.length > 0
                  ? tr`Topilmagan tovarlarning hammasi hal bo'lgan.`
                  : from && whole.length > 0
                    ? tr`Bu davrda yo'qolgani aniq tovar yo'q.`
                    : scheme === 'fbs'
                      ? tr`Xaridorlar qaytargan FBS tovarlarning hammasi sizga berilgan.`
                      : tr`Uzum qabul qilgan tovarlarning hammasi joyida: sotilgan, qaytgan yoki Uzum omborida turibdi.`}
            </p>
          )}
          <div className="stock-meta">
            <ScopePicker />
            {report?.linked && ready && (
              <button type="button" className="stock-sync" onClick={scan} disabled={scanning} title={tr`Uzum hujjatlaridan qayta hisoblash`}>
                <Icon name="sync" size={18} className={scanning ? 'spin' : undefined} />
                <span>{scanning ? tr`Hisoblanmoqda…` : tr`${timeAgo(report.at!)} hisoblandi`}</span>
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
          title={tr`Bu do'kon Uzumga ulanmagan`}
          action={
            <Link to="/profil" className="btn btn--secondary btn--sm">{tr`Uzumni ulash`}</Link>
          }
        >{tr`Yo'qolgan tovarlar Uzumning o'z hujjatlaridan topiladi.`}</Empty>
      ) : !ready ? (
        scanError ? null : (
          <>
            <p className="lost-wait" role="status">
              <span className="spinner" aria-hidden="true" />{tr`Uzumdagi hamma nakladnoy, sotuv va qaytarishlar o'qilyapti. Birinchi marta bir necha daqiqa olishi mumkin.`}</p>
            <SkeletonList rows={4} />
          </>
        )
      ) : (
        <>
          <div className="lost-filter">
            {hasFbs && <div className="segmented" role="radiogroup" aria-label={tr`Sotuv turi`}>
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
            </div>}
            <SincePicker period={period} day={fromDay} today={today} onChange={(p, d) => { setPeriod(p); if (d) setFromDay(d); setOpen(null); setAll(false); }} />
          </div>
          {from && earlier > 0 && (
            <p className="lost-note">{tr`${formatDateLabel(from, today)} kunidan keyin yo'qolgani aniq bo'lganlari ko'rsatilyapti. Yana ${num(earlier)} donasi undan oldin ham yo'qolgan bo'lishi mumkin: Uzum yo'qolgan kunni aytmaydi.`}</p>
          )}

          {askFile && (
            <div className="calc-todo" role="status">
              <p>
                <strong>{tr`Arizani Uzumga yubordingizmi?`}</strong>{tr` Unda ${num(file.units)} dona bor, yuklab olingan: ${formatDateLabel(todayIso(new Date(file.at)), today).toLowerCase()}.`}</p>
              <div className="lost-ask">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={saving}
                  onClick={() =>
                    void mark(sendFile(file, today), file.skus.map(fullMark), tr`Da'vo yuborilgan deb belgilandi`)
                      .then(() => setTab('sent'))
                      .catch(() => {})
                  }
                >{tr`Ha, yubordim`}</button>
                <button type="button" className="text-link" onClick={() => setNotYet(file.at)}>{tr`Hali yo'q`}</button>
              </div>
            </div>
          )}

          {askOld && (
            <div className="calc-todo">
              <p>
                <strong>{tr`Oldin Uzumdan pul olganmisiz?`}</strong>{tr` Ko'rsatib qo'ysangiz, o'sha tovarlar qayta sanalmaydi.`}</p>
              <div className="lost-ask">
                <button type="button" className="btn btn--secondary" onClick={() => setSettling(true)}>{tr`Ha, ko'rsataman`}</button>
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
                >{tr`Olmaganman`}</button>
              </div>
            </div>
          )}

          {skus.length > 0 && (
            <section className="calc-card" aria-labelledby="lost-money">
              <div className="calc-card__top">
                <div>
                  <h2 id="lost-money" className="calc-card__title">
                    {sums.open.units > 0 ? tr`Uzumdan so'rash mumkin, taxminan` : sums.sent.units > 0 ? tr`Da'vo yuborilgan, taxminan` : tr`Hal bo'lgan, taxminan`}
                  </h2>
                  <strong className="calc-card__sum">{shownSum.money > 0 ? tr`${compactMoney(shownSum.money)} so'm` : tr`Narxi noma'lum`}</strong>
                  {shownSum.unpriced > 0 && (
                    <p className="lost-part">
                      {shownSum.money > 0
                        ? tr`Bu ${num(shownSum.units)} donadan ${num(shownSum.units - shownSum.unpriced)} tasi uchun. Qolgan ${num(shownSum.unpriced)} donasining narxi Uzumda yo'q.`
                        : tr`${num(shownSum.unpriced)} donaning narxi Uzumda yo'q.`}
                    </p>
                  )}
                </div>
                {noPrice.length > 0 && (
                  <button type="button" className="btn btn--secondary" aria-expanded={pricing} aria-controls="lost-prices" onClick={() => setPricing(!pricing)}>
                    {pricing ? tr`Yopish` : shownSum.unpriced > 0 ? tr`Narxini kiritish` : tr`Siz kiritgan narxlar`}
                  </button>
                )}
              </div>
              {pricing && noPrice.length > 0 && (
                <PriceList
                  skus={noPrice}
                  state={shownState}
                  onSave={async (s, price) => {
                    try {
                      await api.setLostPrices([{ skuId: s.skuId, scheme: s.scheme, price }], { all: allShops });
                    } catch (e) {
                      toast.show({ tone: 'error', message: e instanceof Error ? e.message : String(e) });
                      throw e;
                    }
                  }}
                />
              )}
              {sums.open.units > 0 && <ReportCta lines={claimLines(skus)} onClick={() => setDialog(true)} />}
              {/* Hisob butun davrniki: qabul va sotuv shundan tenglashadi. */}
              <Calc
                rows={[
                  scheme === 'fbo'
                    ? { name: tr`Uzum qabul qilgan`, value: num(total.accepted), note: tr`Shu ${num(whole.length)} ta SKU, dona` }
                    : { name: tr`Xaridor qaytargan`, value: num(total.accepted), note: tr`Shu ${num(whole.length)} ta SKU, dona` },
                  ...(scheme === 'fbo' ? [{ name: tr`Sotilgan`, value: num(total.sold), note: tr`Yo'ldagilar bilan` }] : []),
                  { name: scheme === 'fbo' ? tr`Sizga qaytgan` : tr`Sizga berilgan`, value: num(total.back), note: scheme === 'fbo' ? tr`Brak bilan birga` : tr`Qaytarish hujjatlarida` },
                  ...(scheme === 'fbo' ? [{ name: tr`Hozir Uzumda`, value: num(total.active), note: tr`Sotuvda turibdi` }] : []),
                  ...(total.way > 0 ? [{ name: tr`Kelishi mumkin`, value: num(total.way), note: tr`Yaqinda qaytgan` }] : []),
                  {
                    name: tr`Topilmadi`,
                    value: num(total.lost),
                    note: from ? tr`Shu davrda ${num(missing)} dona` : sums.done.units > 0 ? tr`${num(sums.done.units)} donasi hal bo'lgan` : tr`Qayerdaligi noma'lum`,
                    tone: 'danger' as const,
                  },
                ]}
              />
              <p className="calc-card__note">{tr`Uzumning o'z sonlaridan hisoblandi. Yo'qolganini Uzum omborni tekshirib tasdiqlaydi.`}</p>
            </section>
          )}

          {skus.length > 0 && (
            <div className="stock-body">
              <div className="stock-head">
              <div className="stock-tiles" role="group" aria-label={tr`Holati`}>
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
                      <strong>{num(sums[t.id].units)}</strong>{tr` dona`}</span>
                  </button>
                ))}
              </div>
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
                      today={today}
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
                <button type="button" className="btn btn--secondary lost-more" onClick={() => setAll(true)}>{tr`Yana ${num(products.length - shown.length)} ta mahsulot`}</button>
              )}
            </div>
          )}

          {whole.length > 0 && !askOld && scheme === 'fbo' && (
            <button type="button" className="text-link lost-old" onClick={() => setSettling(true)}>{tr`Oldin hal bo'lgan da'voni ko'rsatish`}</button>
          )}

          {every.length === 0 && !allShops && shops.filter((s) => s.uzumShopId != null).length > 1 && (
            <div className="lost-empty">
              <p>{tr`Bu faqat shu do'kon bo'yicha. Boshqa do'konlaringizni ham tekshiring.`}</p>
              <button type="button" className="btn btn--secondary" onClick={() => setAllShops(true)}>{tr`Barcha do'konlarni ko'rish`}</button>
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
        onDownloaded={async (items) => {
          await api.noteLostFile(items, { all: allShops });
        }}
        onClose={() => setDialog(false)}
        onSent={async () => {
          await moveUnits(skus, 'open', 'sent', tr`Da'vo yuborilgan deb belgilandi`);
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
          await mark(marks, before, tr`Hal bo'lgan tovarlar belgilandi`);
          setSettling(false);
        }}
      />
    </div>
  );
}

function LostCard({
  product: p,
  state,
  today,
  shopName,
  open,
  busy,
  onToggle,
  onMove,
}: {
  product: LostProduct;
  state: LostState;
  today: string;
  shopName?: string;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onMove: (to: LostState, message: string, only?: LostView[]) => void;
}) {
  const [why, setWhy] = useState<number | null>(null);
  const since = state === 'sent' ? sentSince(p.skus) : null;
  const days = since ? daysBetween(since, today) - 1 : 0;
  return (
    <li className="stock-card">
      <button type="button" className="stock-row stock-row--button lost-row" aria-expanded={open} onClick={onToggle}>
        <Thumb src={p.image} />
        <span className="stock-row__text">
          <span className="stock-row__name">{p.name}</span>
          <span className="stock-row__line">
            <span className="stock-row__meta">
              {[shopName, tr`${num(p.skus.length)} ta SKU`].filter(Boolean).join(' · ')}
              <span className={`stock-row__chevron${open ? ' is-open' : ''}`} aria-hidden="true">
                <Icon name="expand" size={18} />
              </span>
            </span>
          </span>
          {since && (
            <span className="lost-row__sent">
              {days > 1 ? tr`Yuborilgan: ${formatDateLabel(since, today)}, ${num(days)} kun oldin` : tr`Yuborilgan: ${formatDateLabel(since, today).toLowerCase()}`}
            </span>
          )}
        </span>
        <span className="lost-row__sum">
          <strong>{tr`${num(p.sum.units)} dona`}</strong>
          <small>{p.sum.money > 0 ? about(p.sum.money) : tr`narxi noma'lum`}</small>
          {p.sum.money > 0 && p.sum.unpriced > 0 && <small>{tr`${num(p.sum.unpriced)} donasi narxsiz`}</small>}
        </span>
      </button>
      {open && (
        <ul className="lost-skus" role="list">
          {p.skus.map((s) => (
            <li key={s.skuId}>
              <div className="lost-sku">
                <span className="lost-sku__name">{s.label}</span>
                <button type="button" className="text-link" aria-expanded={why === s.skuId} aria-label={tr`${s.label}: nega topilmadi?`} onClick={() => setWhy(why === s.skuId ? null : s.skuId)}>{tr`Nega?`}</button>
                <strong className="lost-sku__units">{tr`${num(unitsIn(s, state))} dona`}</strong>
              </div>
              {why === s.skuId && <Why sku={s} />}
              {why === s.skuId && p.skus.length > 1 && state !== 'done' && (
                <button type="button" className="text-link" disabled={busy} onClick={() => onMove('done', tr`Hal bo'lganlarga o'tkazildi`, [s])}>{tr`Faqat shu SKU hal bo'lgan`}</button>
              )}
            </li>
          ))}
          <li className="lost-actions">
            {state === 'done' ? (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('open', tr`Topilmaganlarga qaytarildi`)}>{tr`Hali hal bo'lmagan`}</button>
            ) : (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('done', tr`Hal bo'lganlarga o'tkazildi`)}>{tr`Uzum to'ladi yoki topdi`}</button>
            )}
            {state === 'sent' && (
              <button type="button" className="text-link" disabled={busy} onClick={() => onMove('open', tr`Topilmaganlarga qaytarildi`)}>{tr`Da'vo yuborilmagan`}</button>
            )}
          </li>
        </ul>
      )}
    </li>
  );
}

const PRICE_FROM = {
  '30': tr`oxirgi 30 kundagi o'rtacha sotuv narxi`,
  '90': tr`oxirgi 90 kundagi o'rtacha sotuv narxi`,
  last: tr`oxirgi sotuv narxi`,
  current: tr`Uzumdagi hozirgi narx`,
} as const;

function Why({ sku: s }: { sku: LostView }) {
  const fbs = s.scheme === 'fbs';
  const last = s.since.at(-1);
  const lines: [string, number][] = [
    [tr`Sotilgan`, s.sold],
    [tr`Yaqinda qaytgan, hali yetib kelmagan bo'lishi mumkin`, s.way],
    [fbs ? tr`Sizga berilgan` : tr`Sizga qaytgan`, s.returned],
    [tr`Shu mahsulotning boshqa SKU'siga yozilgan`, s.mixed],
    [tr`Brak`, s.defected],
    [tr`Hozir Uzumda`, s.active],
  ];
  return (
    <div className="slip lost-why">
      <dl className="slip__lines">
        <div>
          <dt>{fbs ? tr`Xaridor qaytargan` : tr`Uzum qabul qilgan`}</dt>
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
          <dt>{tr`Topilmadi`}</dt>
          <dd>{tr`${num(s.full.lost)} dona`}</dd>
        </div>
      </dl>
      <div className="slip__notes">
        {s.price ? (
          <p>
            <strong>{tr`1 donasi uchun ${money(s.price.unit)} so'm.`}</strong>{s.price.from === 'own' ? tr` Bu narxni siz kiritgansiz.` : tr` Bu ${PRICE_FROM[s.price.from]}, undan Uzum komissiyasi ayirilgan. Uzum shunday hisoblaydi.`}</p>
        ) : (
          <p>{tr`Narxi noma'lum: bu SKU sotilmagan va Uzumda narxi yo'q.`}</p>
        )}
        {last && (
          <p>{tr`${s.since.length === 1
              ? tr`Yo'qolgan vaqti: ${formatDateLabel(last[0])} kunidan keyin.`
              : tr`Yo'qolgan vaqti: birinchisi ${formatDateLabel(s.since[0]![0])} kunidan keyin, oxirgisi ${formatDateLabel(last[0])} kunidan keyin.`} Aniq kunini Uzum aytmaydi.`}</p>
        )}
        <p>{tr`SKU: ${s.code}`}</p>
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
        <h2 id="lost-short" className="lost-short__title">{tr`Uzum kam qabul qilgan nakladnoylar`}</h2>
        <p className="calc-card__note">{tr`Oxirgi 12 oyda ${num(units)} dona. Bular yuqoridagi hisobga kirmagan: avval jo'natgan soningizni tekshiring.`}</p>
      </div>
      <ul role="list">
        {list.map((i) => (
          <li key={i.id}>
            <span className="lost-short__text">
              <strong>{formatDateLabel(i.date)}</strong>
              <span>{tr`${num(i.sent)} dona jo'natildi, ${num(i.accepted)} dona qabul qilindi`}</span>
              <small>{[`№${i.number}`, shopName?.get(i.shopId)].filter(Boolean).join(' · ')}</small>
            </span>
            <strong className="lost-short__diff">{tr`${num(i.sent - i.accepted)} dona kam`}</strong>
          </li>
        ))}
      </ul>
      {report.short.length > list.length && (
        <button type="button" className="text-link" onClick={() => setAll(true)}>{tr`Yana ${num(report.short.length - list.length)} ta nakladnoy`}</button>
      )}
    </section>
  );
}

/** Obunada yo'q: nechta topilmagani ko'rinadi, ro'yxat va ariza — obunada (odatda Biznesda). Obunani egasi oladi. */
function LostClosed({ linked, at, units, scanning }: { linked: boolean; at: string | null; units: number; scanning: boolean }) {
  const { owner } = useShop();
  const { packages } = usePackages();
  const found = linked && at !== null && units > 0;
  const plans = plansWith(packages, (p) => p.lost);
  return (
    <div className="page lost-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{found ? tr`${num(units)} dona tovaringiz topilmadi` : tr`Yo'qolgan tovarlar`}</h1>
          <div className="stock-meta"><ScopePicker /></div>
        </div>
      </header>
      <section className="lost-closed sb-night">
        <BoxMark size={56} />
        <div>
          <h2>{found && plans ? tr`Qaysi tovarlar ekani ${plans} obunasida ko'rinadi` : tr`Uzumda yo'qolgan tovar e'tiborsiz qolmasin`}</h2>
          <p>{scanning ? tr`Uzum hujjatlari o'qilmoqda, topilmaganlar soni shu yerda chiqadi.` : tr`Har bir tovar rasmi, soni va summasi bilan chiqadi. Uzumga yuboriladigan ariza ham tayyor bo'ladi.`}</p>
        </div>
        {owner ? <Link to="/obuna" className="btn">{tr`Obunalarni ko'rish`}</Link> : <p>{tr`Obunani do'kon egasi tanlaydi.`}</p>}
      </section>
    </div>
  );
}
