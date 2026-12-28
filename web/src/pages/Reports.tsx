// Hisobotlar: tanlangan muddatda qancha foyda qoldi, pul nimaga ketdi, qaysi SKU yaxshi va qaysi biri yomon. Hisob — domain/report.ts.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, chartBars, formatDateLabel, MONTHS, periodProfit, returnRate, salesProfit, todayIso, type ReportSkuRow, type SalesReport } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../format.ts';
import { useAsync, useMediaQuery } from '../hooks.ts';
import { useScan } from '../scan.ts';
import { useShop } from '../shop.tsx';
import { useTax, type Tax } from '../tax.ts';
import { downloadBlob, writeXlsx } from '../xlsx.ts';
import { CostCheck } from './reports/CostCheck.tsx';
import { netWithoutOdd, previousProfit } from './reports/model.ts';
import { periodOf, rangeLabel, readChoice, writeChoice, type Choice } from './reports/period.ts';
import { PeriodPicker } from './reports/PeriodPicker.tsx';
import { MoneyFlow } from './reports/Profit.tsx';
import { CAUSE, causeRows, Returns } from './reports/Returns.tsx';
import { SkuBoard } from './reports/SkuBoard.tsx';

const skuName = (s: ReportSkuRow) => (s.attributes.length ? variantName(s) : '');

export function ReportsPage() {
  const { allShops, shop, can } = useShop();
  const phone = useMediaQuery('(max-width: 759.98px)');
  const short = phone ? 3 : 5;
  const toast = useToast();
  const today = todayIso();
  const [query, setQuery] = useSearchParams();
  const choice = readChoice(query, today);
  const period = periodOf(choice, today);
  const [picked, setPicked] = useState<number | null>(null);
  const key = `${period.from}/${period.to}/${period.by}/${allShops}/${shop?.id}`;
  // Javob qaysi muddatniki ekani birga saqlanadi: yangisi kelguncha eski sonlar yangi nom ostida ko'rinmaydi.
  const state = useAsync(() => api.salesReport({ ...period, all: allShops }).then((r) => ({ key, report: r.report })), [key], { keep: true });
  const report = state.data?.report;
  const fresh = state.data?.key === key;
  const tax = useTax();

  // Sellerbox'dan oldingi sotuvlar hali yig'ilmagan bo'lsa — o'zi yig'adi, tugma bosish shart emas.
  const past = useScan(api.collectPast, state.reload, { live: true });
  const collecting = report?.collecting ?? null;
  const started = useRef(false);
  const { scan } = past;
  useEffect(() => {
    if (!collecting || started.current) return;
    started.current = true;
    void scan();
  }, [collecting, scan]);

  function choose(c: Choice) {
    setPicked(null);
    setQuery(writeChoice(c), { replace: true });
  }

  function exportExcel() {
    if (!report) return;
    const rate = returnRate(report);
    const m = periodProfit(report, tax.rate);
    const profit = m.units > 0;
    const skus = [...report.skus].sort((a, b) => b.units - a.units || b.now - a.now);
    downloadBlob(
      writeXlsx([
        {
          name: tr`Davr`,
          columns: [{ header: `${report.from} – ${report.to}`, width: 38 }, { header: tr`Qiymat`, width: 18 }],
          rows: [
            [tr`Sotildi, dona`, report.units],
            [tr`Sotuv summasi, so'm`, report.pricedUnits > 0 ? report.revenue : null],
            [tr`Komissiya va logistikadan keyin, so'm`, report.pricedUnits > 0 ? report.payout : null],
            [tr`Summasi ma'lum dona`, report.pricedUnits],
            [tr`Xaridorga berildi, dona`, report.known > 0 ? report.issued : null],
            [tr`Qaytdi, dona`, report.known > 0 ? report.returned : null],
            [tr`Qaytarishlar, %`, rate === null ? null : Math.round(rate * 10) / 10],
            ...causeRows(report.causes).map(({ id, n }): [string, number] => [tr`Qaytish sababi: ${CAUSE[id].label}, dona`, n]),
            [tr`FOYDA (tannarxi bor SKU'lar)`, null],
            [tr`Hisobga kirgan dona`, m.units],
            [tr`Sotuv, so'm`, profit ? m.revenue : null],
            [tr`Tovar tannarxi, so'm`, profit ? m.cost : null],
            [tr`Uzum komissiyasi va logistika, so'm`, profit ? m.fees : null],
            [tr`Saqlash, so'm`, m.expenses?.storage ?? null],
            [tr`Reklama, so'm`, m.expenses?.ads ?? null],
            [tr`Haftalik pul yechish haqi, so'm`, m.expenses?.withdrawal ?? null],
            [tr`Boshqa Uzum xizmatlari, so'm`, m.expenses?.other ?? null],
            [tr`Soliq${tax.rate === null ? tr` (kiritilmagan)` : ''}, so'm`, profit && tax.rate !== null ? m.tax : null],
            [tr`Sizga qoladi, so'm`, profit ? m.net : null],
            [tr`Tannarxi Uzumdan olingan, dona`, m.uzumCostUnits],
            [tr`Tannarxi yo'q, hisobga kirmagan SKU`, m.noCostSkus],
          ],
        },
        {
          name: tr`Kunlar`,
          columns: [{ header: tr`Sana`, width: 14 }, { header: tr`Sotildi, dona`, width: 14 }, { header: tr`Summa, so'm`, width: 16 }],
          rows: report.days.map((n, i) => [addDays(report.from, i), n, report.pricedUnits > 0 ? report.dayRevenue[i]! : null]),
        },
        {
          name: tr`SKU'lar`,
          columns: [
            { header: tr`Mahsulot`, width: 48 },
            { header: 'SKU', width: 28 },
            { header: tr`Artikul`, width: 28 },
            { header: tr`Sotildi, dona`, width: 14 },
            { header: tr`Summa, so'm`, width: 16 },
            { header: tr`Komissiya va logistikadan keyin, so'm`, width: 34 },
            { header: tr`Hozirgi tannarx (1 dona)`, width: 24 },
            { header: tr`Foyda, so'm`, width: 14 },
            { header: tr`Xaridorga berildi`, width: 18 },
            { header: tr`Qaytdi`, width: 10 },
            { header: tr`Qaytarish, %`, width: 14 },
            { header: tr`Hozir Uzumda`, width: 14 },
          ],
          rows: skus.map((s) => {
            const r = returnRate(s);
            const priced = s.pricedUnits > 0 || s.units === 0;
            const known = s.known > 0 || s.units === 0;
            return [s.name, skuName(s) || null, s.code, s.units, priced ? s.revenue : null, priced ? s.payout : null, s.cost, salesProfit(s, tax.rate), known ? s.issued : null, known ? s.returned : null, r === null ? null : Math.round(r * 10) / 10, s.now];
          }),
        },
      ]),
      `sellerbox-hisobot-${report.from}-${report.to}.xlsx`,
    );
    toast.show({ tone: 'ok', message: tr`Hisobot yuklab olindi: jami, kunlar va hamma SKU'lar.` });
  }

  const hasSales = !!report && (report.units > 0 || report.issued > 0);
  const m = report && periodProfit(report, tax.rate);
  const label = report ? rangeLabel(report.from, report.to, today) : '';

  const excel = hasSales && (
    <button type="button" className="btn btn--secondary report-controls__export" onClick={exportExcel} disabled={!fresh}>
      <Icon name="download" size={18} />{tr`Excelga yuklab olish`}</button>
  );

  return (
    <div className="page report-page">
      <div className="report-controls">
        <h1 className="plan-header__title">{tr`Hisobotlar`}</h1>
        <ScopePicker />
        {!phone && excel}
      </div>
      <PeriodPicker choice={choice} firstDate={report?.firstDate ?? null} today={today} onChange={choose} />

      {!report || !m || !tax.loaded ? (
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
          <div className={`report-body${fresh ? '' : ' is-loading'}`} aria-busy={!fresh}>
            {!hasSales && collecting === 'sales' && !past.error ? (
              <SkeletonList rows={4} />
            ) : !hasSales && collecting === 'sales' ? null : !hasSales ? (
              <Empty
                title={report.firstDate ? tr`Bu davrda sotuv yo'q` : tr`Hali sotuv ma'lumoti yo'q`}
                action={
                  report.firstDate ? undefined : (
                    <Link to="/profil" className="btn btn--secondary btn--sm">{tr`Uzum ulanishini tekshirish`}</Link>
                  )
                }
              >
                {report.firstDate ? tr`Birinchi sotuv: ${formatDateLabel(report.firstDate, today)}. Boshqa muddatni tanlang.` : tr`Birinchi sotuvdan keyin hisobot shu yerda chiqadi.`}
              </Empty>
            ) : (
              <>
                <section className="report-card report-card--wide lead" aria-labelledby="report-answer">
                  <Answer report={report} tax={tax} label={label} today={today} />
                  <SalesChart report={report} today={today} picked={picked} onPick={setPicked} />
                </section>
                {can('narx') && <CostCheck key={`cost/${key}`} skus={report.skus} without={netWithoutOdd(m.net, report.skus, tax.rate)} short={phone ? 3 : 6} onSaved={state.reload} />}
                <MoneyFlow report={report} tax={tax} />
                <SkuBoard key={key} report={report} tax={tax} short={phone ? 3 : 6} />
                <Returns report={report} short={short} />
                {phone && excel}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Sahifaning javobi: shu davrda sizga qancha qoldi va oldingi davrga nisbatan qanday. */
function Answer({ report: r, tax, label, today }: { report: SalesReport; tax: Tax; label: string; today: string }) {
  const m = periodProfit(r, tax.rate);
  const known = m.units > 0;
  const loss = m.net < 0;
  /** Tannarxning bir qismi Uzumdan: son taxminiy, qizil yoki yashil bilan tasdiqlanmaydi. */
  const guess = m.uzumCostUnits > 0;
  const prev = r.previous;
  const prevLabel = prev ? rangeLabel(prev.from, prev.to, today) : '';
  const before = known ? previousProfit(r, tax.rate) : null;
  const than = (now: number, was: number, show: (n: number) => string) => {
    const gap = show(Math.abs(now - was));
    return now === was ? tr`teng` : now > was ? tr`${gap} ko'p` : tr`${gap} kam`;
  };

  return (
    <div className="lead__answer">
      <h2 id="report-answer" className="report-card__title">
        {label[0]!.toUpperCase() + label.slice(1)}: {known ? (guess ? (loss ? tr`taxminan zarar` : tr`sizga taxminan qoldi`) : loss ? tr`zarar` : tr`sizga qoldi`) : tr`sotildi`}
      </h2>
      <p className="lead__sum" aria-live="polite">
        <strong className={known ? (guess ? 'is-guess' : loss ? 'is-danger' : 'is-good') : undefined}>{num(Math.abs(known ? Math.round(m.net) : r.units))}</strong>
        <span>{known ? tr`so'm` : tr`dona`}</span>
      </p>
      {known && guess && <p className="report-card__sub">{tr`${num(m.units)} donadan ${num(m.uzumCostUnits)} tasining tannarxi Uzumdan olingan, xato bo'lishi mumkin.`}</p>}
      <p className="report-card__sub">
        {before !== null
          ? tr`Oldingi davrda (${prevLabel}) ${before < 0 ? tr`zarar ` : ''}${money(Math.abs(before))} so'm edi, hozir ${than(m.net, before, (n) => tr`${compactMoney(n)} so'm`)}.`
          : prev
            ? tr`Oldingi davrda (${prevLabel}) ${num(prev.units)} dona sotilgan, hozir ${than(r.units, prev.units, (n) => tr`${num(n)} dona`)}.`
            : r.previousPartial
              ? tr`Oldingi davr ma'lumoti to'liq emas, shuning uchun solishtirilmadi.`
              : null}
        {r.late && r.collecting !== 'sales' && tr` Birinchi sotuv: ${formatDateLabel(r.firstDate!, today)}, hisob shundan boshlanadi.`}
      </p>
    </div>
  );
}

function SalesChart({ report: r, today, picked, onPick }: { report: SalesReport; today: string; picked: number | null; onPick: (bar: number | null) => void }) {
  const bars = chartBars(r.from, r.days, r.dayRevenue);
  // Hamma sotuvning summasi ma'lum bo'lsa, ustunlar so'mda; bo'lmasa donada: chala summa kam sotilgandek ko'rinardi.
  const canMoney = r.pricedUnits > 0 && r.pricedUnits === r.units && bars.some((b) => b.revenue > 0);
  const [byUnits, setByUnits] = useState(false);
  const inMoney = canMoney && !byUnits;
  const size = (b: (typeof bars)[number]) => (inMoney ? b.revenue : b.units);
  const text = (b: (typeof bars)[number]) => (inMoney ? tr`${compactMoney(b.revenue)} so'm, ${num(b.units)} dona` : tr`${num(b.units)} dona`);
  const drawn = bars.length > 1;
  const step = bars.length === r.days.length ? 'day' : r.days.length <= 124 ? 'week' : 'month';
  const max = Math.max(1, ...bars.map(size));
  const peak = Math.max(0, bars.findIndex((b) => size(b) === max));
  const shown = picked !== null && picked < bars.length ? picked : peak;
  const name = (i: number) => rangeLabel(bars[i]!.from, bars[i]!.to, today);
  const short = (i: number) => (step === 'month' ? MONTHS[Number(bars[i]!.from.slice(5, 7)) - 1]!.slice(0, 3) : `${Number(bars[i]!.from.slice(8, 10))}.${bars[i]!.from.slice(5, 7)}`);
  // O'q ostida ko'pi bilan 5 ta yozuv: birinchisi va teng oraliqda.
  const every = Math.ceil(bars.length / 5);
  const partly = r.pricedUnits > 0 && r.pricedUnits < r.units;
  return (
    <>
      {/* Ikki son — grafikning ikki ko'rinishi: bosilgani ustunlarda chiqadi. */}
      <div className="lead__facts" role="group" aria-label={tr`Grafikda nima ko'rinsin`}>
        <button type="button" className="lead-fact" aria-pressed={inMoney} disabled={!canMoney || !drawn} onClick={() => setByUnits(false)}>
          <span>{tr`Sotuv summasi`}</span>
          <strong>{r.pricedUnits > 0 ? tr`${money(r.revenue)} so'm` : tr`noma'lum`}</strong>
          {partly && <span>{tr`${num(r.units - r.pricedUnits)} dona summasi noma'lum`}</span>}
          {r.pricedUnits === 0 && <span>{tr`Uzumdan hali yig'ilmagan`}</span>}
        </button>
        <button type="button" className="lead-fact" aria-pressed={!inMoney} disabled={!canMoney || !drawn} onClick={() => setByUnits(true)}>
          <span>{tr`Sotildi`}</span>
          <strong>{tr`${num(r.units)} dona`}</strong>
        </button>
      </div>
      {drawn && <div className="lead__chart" role="group" aria-labelledby="report-days">
      <div className="lead__caption">
        <h3 className="returns__label" id="report-days">
          {step === 'day' ? tr`Kunlar bo'yicha sotuv` : step === 'week' ? tr`Haftalar bo'yicha sotuv` : tr`Oylar bo'yicha sotuv`}
        </h3>
        <span className="report-card__sub">{tr`Eng ko'p: ${name(peak)}, ${text(bars[peak]!)}`}</span>
      </div>
      <div className="report-chart">

        <div className="report-chart__plot" onMouseLeave={() => onPick(null)} onBlur={() => onPick(null)}>
          {bars.map((b, i) => (
            <button
              key={b.from}
              type="button"
              className={`report-chart__day${picked === i ? ' is-picked' : ''}${i === peak ? ' is-peak' : ''}`}
              aria-label={`${name(i)}, ${text(b)}`}
              tabIndex={i === shown ? 0 : -1}
              onMouseEnter={() => onPick(i)}
              onFocus={() => onPick(i)}
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
                if (to === null || to < 0 || to >= bars.length) return;
                e.preventDefault();
                (e.currentTarget.parentElement!.children[to] as HTMLElement).focus();
              }}
            >
              <span className="report-chart__bar" style={{ height: `${(size(b) / max) * 100}%` }} />
            </button>
          ))}
          {/* Tanlangan ustun soni — tepasida; chetkilarida grafikdan chiqib ketmaydi. */}
          {picked !== null && picked < bars.length && (
            <span
              className="report-chart__tip"
              aria-hidden="true"
              style={{ '--x': `${((picked + 0.5) / bars.length) * 100}%`, bottom: `calc(${(size(bars[picked]!) / max) * 100}% + 6px)` } as CSSProperties}
            >
              {name(picked)}: <b>{text(bars[picked]!)}</b>
            </span>
          )}
        </div>
        <div className="report-chart__scale" aria-hidden="true">
          <span>{inMoney ? compactMoney(max) : num(max)}</span>
          {(inMoney || max % 2 === 0) && <span>{inMoney ? compactMoney(max / 2) : num(max / 2)}</span>}
          <span>0</span>
        </div>
        <div className="report-chart__ticks" aria-hidden="true">
          {bars.map((b, i) => (
            <span key={b.from}>{i % every === 0 ? short(i) : ''}</span>
          ))}
        </div>
      </div>
      </div>}
    </>
  );
}
