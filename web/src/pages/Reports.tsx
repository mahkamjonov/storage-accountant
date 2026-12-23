// Hisobotlar: tanlangan muddatda qancha foyda qoldi, pul nimaga ketdi, qaysi SKU yaxshi va qaysi biri yomon. Hisob — domain/report.ts.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, chartBars, formatDateLabel, MONTHS, periodProfit, returnRate, salesProfit, todayIso, type ReportSkuRow, type SalesReport } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Calc, type CalcRow } from '../components/Calc.tsx';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useScan } from '../scan.ts';
import { useShop } from '../shop.tsx';
import { useTax, type Tax } from '../tax.ts';
import { downloadBlob, writeXlsx } from '../xlsx.ts';
import { previousProfit } from './reports/model.ts';
import { periodOf, rangeLabel, readChoice, writeChoice, type Choice } from './reports/period.ts';
import { PeriodPicker } from './reports/PeriodPicker.tsx';
import { MoneyFlow } from './reports/Profit.tsx';
import { SkuBoard } from './reports/SkuBoard.tsx';

const percent = (n: number) => `${num(Math.round(n * 10) / 10)}%`;
const skuName = (s: ReportSkuRow) => (s.attributes.length ? variantName(s) : '');

export function ReportsPage() {
  const { allShops, shop } = useShop();
  const toast = useToast();
  const today = todayIso();
  const [query, setQuery] = useSearchParams();
  const choice = readChoice(query, today);
  const period = periodOf(choice, today);
  const [picked, setPicked] = useState<number | null>(null);
  const key = `${period.from}/${period.to}/${allShops}/${shop?.id}`;
  // Javob qaysi muddatniki ekani birga saqlanadi: yangisi kelguncha eski sonlar yangi nom ostida ko'rinmaydi.
  const state = useAsync(() => api.salesReport({ ...period, all: allShops }).then((r) => ({ key, report: r.report })), [key]);
  const report = state.data?.report;
  const fresh = state.data?.key === key;
  const tax = useTax();

  // Slotbox'dan oldingi sotuvlar hali yig'ilmagan bo'lsa — o'zi yig'adi, tugma bosish shart emas.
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
          name: 'Davr',
          columns: [{ header: `${report.from} – ${report.to}`, width: 38 }, { header: 'Qiymat', width: 18 }],
          rows: [
            ['Sotildi, dona', report.units],
            ["Sotuv summasi, so'm", report.pricedUnits > 0 ? report.revenue : null],
            ["Komissiya va logistikadan keyin, so'm", report.pricedUnits > 0 ? report.payout : null],
            ["Summasi ma'lum dona", report.pricedUnits],
            ['Xaridorga berildi, dona', report.known > 0 ? report.issued : null],
            ['Qaytdi, dona', report.known > 0 ? report.returned : null],
            ['Qaytarishlar, %', rate === null ? null : Math.round(rate * 10) / 10],
            ["FOYDA (tannarxi bor SKU'lar)", null],
            ['Hisobga kirgan dona', m.units],
            ["Sotuv, so'm", profit ? m.revenue : null],
            ["Tovar tannarxi, so'm", profit ? m.cost : null],
            ["Uzum komissiyasi va logistika, so'm", profit ? m.fees : null],
            ["Saqlash, so'm", m.expenses?.storage ?? null],
            ["Reklama, so'm", m.expenses?.ads ?? null],
            ["Boshqa Uzum xizmatlari, so'm", m.expenses?.other ?? null],
            [`Soliq${tax.rate === null ? ' (kiritilmagan)' : ''}, so'm`, profit && tax.rate !== null ? m.tax : null],
            ["Sizga qoladi, so'm", profit ? m.net : null],
            ["Tannarxi yo'q, hisobga kirmagan SKU", m.noCostSkus],
          ],
        },
        {
          name: 'Kunlar',
          columns: [{ header: 'Sana', width: 14 }, { header: 'Sotildi, dona', width: 14 }],
          rows: report.days.map((n, i) => [addDays(report.from, i), n]),
        },
        {
          name: "SKU'lar",
          columns: [
            { header: 'Mahsulot', width: 48 },
            { header: 'SKU', width: 28 },
            { header: 'Artikul', width: 28 },
            { header: 'Sotildi, dona', width: 14 },
            { header: "Summa, so'm", width: 16 },
            { header: "Komissiya va logistikadan keyin, so'm", width: 34 },
            { header: 'Hozirgi tannarx (1 dona)', width: 24 },
            { header: "Foyda, so'm", width: 14 },
            { header: 'Xaridorga berildi', width: 18 },
            { header: 'Qaytdi', width: 10 },
            { header: 'Qaytarish, %', width: 14 },
            { header: 'Hozir Uzumda', width: 14 },
          ],
          rows: skus.map((s) => {
            const r = returnRate(s);
            const priced = s.pricedUnits > 0 || s.units === 0;
            const known = s.known > 0 || s.units === 0;
            return [s.name, skuName(s) || null, s.code, s.units, priced ? s.revenue : null, priced ? s.payout : null, s.cost, salesProfit(s, tax.rate), known ? s.issued : null, known ? s.returned : null, r === null ? null : Math.round(r * 10) / 10, s.now];
          }),
        },
      ]),
      `slotbox-hisobot-${report.from}-${report.to}.xlsx`,
    );
    toast.show({ tone: 'ok', message: "Hisobot yuklab olindi: jami, kunlar va hamma SKU'lar." });
  }

  const hasSales = !!report && (report.units > 0 || report.issued > 0);
  const m = report && periodProfit(report, tax.rate);
  const label = report ? rangeLabel(report.from, report.to, today) : '';

  return (
    <div className="page report-page">
      <div className="report-controls">
        <h1 className="report-page__name">Hisobotlar</h1>
        <ScopePicker />
        {hasSales && (
          <button type="button" className="btn btn--secondary report-controls__export" onClick={exportExcel} disabled={!fresh}>
            <Icon name="download" size={18} />
            Excelga yuklab olish
          </button>
        )}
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
                ? "Eski saqlash va reklama xarajatlari Uzumdan olinyapti. Foyda biroz o'zgarishi mumkin."
                : `Eski sotuvlar Uzumdan olinyapti${past.percent > 0 ? `: ${past.percent}%` : ''}. Sonlar o'zi ko'payadi.`}
            </p>
          ) : (
            past.error && collecting && <ErrorBox error={past.error} onRetry={() => void scan()} />
          )}
          <div className={`report-body${fresh ? '' : ' is-loading'}`} aria-busy={!fresh}>
            {!hasSales && collecting === 'sales' && !past.error ? (
              <SkeletonList rows={4} />
            ) : !hasSales ? (
              <Empty
                title={report.firstDate ? "Bu davrda sotuv yo'q" : "Hali sotuv ma'lumoti yo'q"}
                action={
                  report.firstDate ? undefined : (
                    <Link to="/profil" className="btn btn--secondary btn--sm">
                      Uzum ulanishini tekshirish
                    </Link>
                  )
                }
              >
                {report.firstDate ? `Birinchi sotuv: ${formatDateLabel(report.firstDate, today)}. Boshqa muddatni tanlang.` : 'Birinchi sotuvdan keyin hisobot shu yerda chiqadi.'}
              </Empty>
            ) : (
              <>
                <Answer report={report} tax={tax} label={label} today={today} />
                <MoneyFlow report={report} tax={tax} />
                <SalesChart report={report} today={today} picked={picked} onPick={setPicked} />
                <SkuBoard key={key} report={report} tax={tax} />
                <Returns report={report} />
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
  const prev = r.previous;
  const prevLabel = prev && rangeLabel(prev.from, prev.to, today);
  const before = known ? previousProfit(r, tax.rate) : null;
  const priced = r.pricedUnits > 0;
  const share = m.revenue > 0 ? Math.round((m.net / m.revenue) * 1000) / 10 : 0;
  const than = (now: number, was: number, show: (n: number) => string) => (now === was ? 'teng' : `${show(Math.abs(now - was))} ${now > was ? "ko'p" : 'kam'}`);

  const rows: CalcRow[] = [
    { name: 'Sotildi', value: `${num(r.units)} dona`, note: prev ? `${prevLabel}: ${num(prev.units)} dona` : 'Bekor qilingan va qaytganlarsiz' },
    {
      name: 'Sotuv summasi',
      value: priced ? `${money(r.revenue)} so'm` : "noma'lum",
      note: !priced ? "Uzumdan hali yig'ilmagan" : r.pricedUnits < r.units ? `${num(r.units - r.pricedUnits)} dona summasi noma'lum` : prev && prev.pricedUnits === prev.units ? `${prevLabel}: ${compactMoney(prev.revenue)} so'm` : `O'rtacha ${money(r.revenue / r.pricedUnits)} so'mdan`,
    },
  ];
  if (known) rows.push({ name: loss ? 'Zarar ulushi' : 'Foyda ulushi', value: percent(Math.abs(share)), note: `Har 100 so'mlik sotuvdan ${num(Math.abs(Math.round(share)))} so'm` });

  return (
    <section className="calc-card report-card--wide" aria-labelledby="report-answer">
      <div>
        <h2 id="report-answer" className="calc-card__title">
          {label[0]!.toUpperCase() + label.slice(1)}: {known ? (loss ? 'zarar' : 'sizga qoldi') : 'sotildi'}
        </h2>
        <strong className={`calc-card__sum report-answer__sum ${known ? (loss ? 'is-danger' : 'is-good') : ''}`} aria-live="polite">
          {known ? `${money(Math.abs(m.net))} so'm` : `${num(r.units)} dona`}
        </strong>
        <p className="report-card__sub">
          {before !== null
            ? `Oldingi davrda (${prevLabel}) ${before < 0 ? 'zarar ' : ''}${money(Math.abs(before))} so'm edi, hozir ${than(m.net, before, (n) => `${compactMoney(n)} so'm`)}.`
            : prev
              ? `Oldingi davrda (${prevLabel}) ${num(prev.units)} dona sotilgan, hozir ${than(r.units, prev.units, (n) => `${num(n)} dona`)}.`
              : r.previousPartial
                ? "Oldingi davr ma'lumoti to'liq emas, shuning uchun solishtirilmadi."
                : null}
          {r.late && r.collecting !== 'sales' && ` Birinchi sotuv: ${formatDateLabel(r.firstDate!, today)}, hisob shundan boshlanadi.`}
        </p>
      </div>
      <Calc rows={rows} />
    </section>
  );
}

function SalesChart({ report: r, today, picked, onPick }: { report: SalesReport; today: string; picked: number | null; onPick: (bar: number | null) => void }) {
  const bars = chartBars(r.from, r.days);
  if (bars.length < 2) return null;
  const step = bars.length === r.days.length ? 'Kunlar' : r.days.length <= 124 ? 'Haftalar' : 'Oylar';
  const max = Math.max(1, ...bars.map((b) => b.units));
  const peak = bars.findIndex((b) => b.units === Math.max(...bars.map((x) => x.units)));
  const shown = picked !== null && picked < bars.length ? picked : peak;
  const name = (i: number) => rangeLabel(bars[i]!.from, bars[i]!.to, today);
  const short = (i: number) => (step === 'Oylar' ? MONTHS[Number(bars[i]!.from.slice(5, 7)) - 1]!.slice(0, 3) : `${Number(bars[i]!.from.slice(8, 10))}.${bars[i]!.from.slice(5, 7)}`);
  // O'q ostida ko'pi bilan 6 ta yozuv: birinchisi va teng oraliqda.
  const every = Math.ceil(bars.length / 6);
  return (
    <section className="report-card report-card--wide" aria-labelledby="report-days">
      <div className="report-card__head">
        <h2 className="report-card__title" id="report-days">
          {step} bo'yicha sotuv
        </h2>
        <span className="report-card__sub">
          Eng ko'p: {name(peak)}, {num(bars[peak]!.units)} dona
        </span>
      </div>
      <div className="report-chart">
        <div className="report-chart__plot" onMouseLeave={() => onPick(null)} onBlur={() => onPick(null)}>
          {bars.map((b, i) => (
            <button
              key={b.from}
              type="button"
              className={`report-chart__day${picked === i ? ' is-picked' : ''}`}
              aria-label={`${name(i)}, ${num(b.units)} dona`}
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
              <span className="report-chart__bar" style={{ height: `${(b.units / max) * 100}%` }} />
            </button>
          ))}
          {/* Tanlangan ustun soni — tepasida; chetkilarida grafikdan chiqib ketmaydi. */}
          {picked !== null && picked < bars.length && (
            <span
              className="report-chart__tip"
              aria-hidden="true"
              style={{ '--x': `${((picked + 0.5) / bars.length) * 100}%`, bottom: `calc(${(bars[picked]!.units / max) * 100}% + 6px)` } as CSSProperties}
            >
              {name(picked)}: <b>{num(bars[picked]!.units)} dona</b>
            </span>
          )}
        </div>
        <div className="report-chart__scale" aria-hidden="true">
          <span>{num(max)}</span>
          <span>0</span>
        </div>
        <div className="report-chart__ticks" aria-hidden="true">
          {bars.map((b, i) => (
            <span key={b.from}>{i % every === 0 ? short(i) : ''}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

function SkuRows({ rows, fact, value }: { rows: ReportSkuRow[]; fact: (s: ReportSkuRow) => string; value: (s: ReportSkuRow) => string }) {
  return (
    <ol className="report-list" role="list">
      {rows.map((s) => (
        <li key={s.sku} className="report-row">
          <div className="report-row__text">
            <div className="report-row__name clamp-2" title={s.name}>
              {s.name}
            </div>
            {skuName(s) && <div className="report-row__sku">{skuName(s)}</div>}
            <div className="report-row__fact">{fact(s)}</div>
          </div>
          <div className="report-row__value">{value(s)}</div>
        </li>
      ))}
    </ol>
  );
}

function Returns({ report: r }: { report: SalesReport }) {
  const rate = returnRate(r);
  const prev = r.previous && r.previous.missing === 0 ? returnRate(r.previous) : null;
  const rows = r.skus
    .filter((s) => s.returned > 0)
    .sort((a, b) => b.returned - a.returned || b.returned / b.issued - a.returned / a.issued)
    .slice(0, 5);
  return (
    <section className="report-card report-card--wide report-returns" aria-labelledby="report-returns">
      <div>
        <h2 className="report-card__title" id="report-returns">
          Qaytarishlar
        </h2>
        {rate === null ? (
          <p className="report-card__sub">
            {r.missing > 0 ? "Bu davr uchun qaytarish ma'lumoti hali yig'ilmagan. Uzum yangilangach, o'zi chiqadi." : 'Xaridorga hali tovar berilmagan.'}
          </p>
        ) : (
          <>
            <p className="report-returns__rate">{percent(rate)}</p>
            <p className="report-card__sub">
              Xaridorlar olgan {num(r.issued)} donadan {num(r.returned)} tasi qaytgan.
              {prev !== null && ` Oldingi davrda ${percent(prev)} edi.`}
              {r.missing > 0 && " Ma'lumot hali to'liq yig'ilmagan, foiz o'zgaradi."}
              {r.current && r.missing === 0 && " Oxirgi buyurtmalar hali qaytishi mumkin."}
            </p>
          </>
        )}
      </div>
      {rows.length > 0 && (
        <div>
          <h3 className="report-returns__label">Eng ko'p qaytgan SKU'lar</h3>
          <SkuRows
            rows={rows}
            fact={(s) => `${num(s.issued)} donadan, ya'ni ${percent(returnRate(s)!)}`}
            value={(s) => `${num(s.returned)} ta qaytgan`}
          />
        </div>
      )}
    </section>
  );
}
