// Hisobotlar: bir oyda qancha sotildi, nima yaxshi va nima yomon sotildi, nechtasi qaytdi. Hisob — domain/report.ts.
import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  monthProfit,
  MONTHS,
  rankSkus,
  returnRate,
  salesProfit,
  shiftMonth,
  todayIso,
  type ReportSkuRow,
  type SalesReport,
} from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { downloadBlob, writeXlsx } from '../xlsx.ts';
import { MonthlyProfit, ProfitSkus } from './reports/Profit.tsx';

const monthOf = (m: string) => MONTHS[Number(m.slice(5)) - 1]!;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const percent = (n: number) => `${num(Math.round(n * 10) / 10)}%`;
const skuName = (s: ReportSkuRow) => (s.attributes.length ? variantName(s) : '');

/** Oldingi oy bilan solishtirish — bitta gap. */
function comparison(r: SalesReport): string {
  const name = monthOf(r.month);
  const lead = r.current ? `1–${r.days.length}-${name}. ` : '';
  const prevName = cap(monthOf(shiftMonth(r.month, -1)));
  if (r.previousPartial) return `${lead}${prevName} ma'lumoti oy boshidan emas, shuning uchun solishtirilmadi.`;
  if (!r.previous) return `${lead}${prevName} uchun ma'lumot yo'q, shuning uchun solishtirilmadi.`;
  const diff = r.units - r.previous.units;
  const was = `${prevName}${r.previous.sameDays ? 'ning shu kunlarida' : 'da'} ${num(r.previous.units)} dona edi`;
  return `${lead}${was}${diff === 0 ? ', teng.' : `, ${num(Math.abs(diff))} dona ${diff > 0 ? "ko'paydi" : 'kamaydi'}.`}`;
}

export function ReportsPage() {
  const { allShops, shop } = useShop();
  const toast = useToast();
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [day, setDay] = useState<number | null>(null);
  const state = useAsync(() => api.salesReport({ month, all: allShops }), [month, allShops, shop?.id]);
  const report = state.data?.report;
  const tax = useTax();
  const firstMonth = report?.firstDate?.slice(0, 7) ?? month;
  const ranked = useMemo(() => rankSkus(report?.skus ?? [], 10), [report]);

  function go(by: number) {
    setMonth((m) => shiftMonth(m, by));
    setDay(null);
  }

  function exportExcel() {
    if (!report) return;
    const rate = returnRate(report);
    const m = monthProfit(report, tax.rate);
    const profit = m.units > 0;
    const skus = [...report.skus].sort((a, b) => b.units - a.units || b.now - a.now);
    downloadBlob(
      writeXlsx([
        {
          name: 'Oy',
          columns: [{ header: `${cap(monthOf(report.month))} ${report.month.slice(0, 4)}`, width: 38 }, { header: 'Qiymat', width: 18 }],
          rows: [
            ['Sotildi, dona', report.units],
            ["Sotuv summasi, so'm", report.pricedUnits > 0 ? report.revenue : null],
            ["Komissiya va logistikadan keyin, so'm", report.pricedUnits > 0 ? report.payout : null],
            ["Summasi ma'lum dona", report.pricedUnits],
            ['Xaridorga berildi, dona', report.known > 0 ? report.issued : null],
            ['Qaytdi, dona', report.known > 0 ? report.returned : null],
            ['Qaytarishlar, %', rate === null ? null : Math.round(rate * 10) / 10],
            ["OYLIK FOYDA (tannarxi bor SKU'lar)", null],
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
          rows: report.days.map((n, i) => [`${report.month}-${String(i + 1).padStart(2, '0')}`, n]),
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
            { header: 'Tannarx (1 dona)', width: 16 },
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
      `slotbox-hisobot-${report.month}.xlsx`,
    );
    toast.show({ tone: 'ok', message: "Hisobot yuklab olindi: oy, kunlar va hamma SKU'lar." });
  }

  const name = cap(monthOf(month));
  const fresh = report?.month === month;
  const hasSales = !!report && (report.units > 0 || report.issued > 0);

  return (
    <div className="page report-page">
      <div className="report-controls">
        <div className="report-month" role="group" aria-label="Oy">
          <button type="button" className="report-month__step" aria-label="Oldingi oy" disabled={month <= firstMonth} onClick={() => go(-1)}>
            <Icon name="back" size={20} />
          </button>
          <span className="report-month__name">
            {name} {month.slice(0, 4)}
          </span>
          <button type="button" className="report-month__step" aria-label="Keyingi oy" disabled={month >= thisMonth} onClick={() => go(1)}>
            <Icon name="chevron" size={20} />
          </button>
        </div>
        <ScopePicker />
        {hasSales && (
          <button type="button" className="btn btn--primary report-controls__export" onClick={exportExcel} disabled={!fresh}>
            <Icon name="download" size={18} />
            Excelga yuklab olish
          </button>
        )}
      </div>

      {!report ? (
        <>
          <h1 className="report-head__title">Hisobotlar</h1>
          {state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />}
        </>
      ) : (
        <>
          <header>
            <h1 className="report-head__title" aria-live="polite">
              {!fresh ? name : hasSales ? `${name}da ${num(report.units)} dona sotildi` : `${name}da ${report.current ? 'hali ' : ''}sotuv yo'q`}
            </h1>
            {fresh && hasSales && (
              <>
                <p className="report-head__sub">{comparison(report)}</p>
                <Money report={report} />
              </>
            )}
          </header>
          {state.error && <ErrorBox error={state.error} onRetry={state.reload} />}
          {!hasSales ? (
            fresh && (
              <Empty
                title={report.firstDate ? 'Bu oyda sotuv topilmadi' : "Hali sotuv ma'lumoti yo'q"}
                action={
                  report.firstDate ? undefined : (
                    <Link to="/profil" className="btn btn--secondary btn--sm">
                      Uzum ulanishini tekshirish
                    </Link>
                  )
                }
              >
                {report.firstDate ? "O'tgan oylarni yuqoridagi strelka bilan ochasiz." : 'Birinchi sotuvdan keyin hisobot shu yerda chiqadi.'}
              </Empty>
            )
          ) : (
            <div className={`report-body${fresh ? '' : ' is-loading'}`}>
              <DayChart report={report} picked={day} onPick={setDay} />
              <MonthlyProfit report={report} tax={tax} />
              <ProfitSkus report={report} tax={tax} />
              <SkuList
                title="Eng yaxshi SKU'lar"
                sub="Xaridorlar eng ko'p olgan tovarlar"
                empty="Bu oyda sotilgan SKU yo'q."
                rows={ranked.best}
                left="qoldi"
              />
              <SkuList
                title="Eng yomon SKU'lar"
                sub="Uzumda turibdi, lekin sotilmagan yoki kam sotilgan"
                empty="Uzumda bor SKU'larning hammasi yaxshi sotilgan."
                rows={ranked.worst}
                left="turibdi"
              />
              <Returns report={report} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Money({ report: r }: { report: SalesReport }) {
  if (r.units === 0) return null;
  if (r.pricedUnits === 0) return <p className="report-head__sub">Bu oy uchun summa hali yig'ilmagan.</p>;
  const partial = r.pricedUnits < r.units;
  return (
    <p className="report-head__money">
      <span className="nowrap">{money(r.revenue)} so'mlik</span> sotuv
      <small>
        Uzum komissiyasi va logistikadan keyin sizga <span className="nowrap">{money(r.payout)} so'm.</span>
        {partial && ` ${num(r.units - r.pricedUnits)} dona uchun summa ma'lum emas, u qo'shilmagan.`}
      </small>
    </p>
  );
}

function DayChart({ report: r, picked, onPick }: { report: SalesReport; picked: number | null; onPick: (day: number | null) => void }) {
  const name = monthOf(r.month);
  const max = Math.max(1, ...r.days);
  const peak = r.days.indexOf(Math.max(...r.days));
  const shown = picked !== null && picked < r.days.length ? picked : peak;
  const label = (i: number) => `${i + 1}-${name}, ${num(r.days[i] ?? 0)} dona`;
  return (
    <section className="report-card report-card--wide" aria-labelledby="report-days">
      <div className="report-card__head">
        <h2 className="report-card__title" id="report-days">
          Kunlar bo'yicha
        </h2>
        <span className="report-card__sub">Eng ko'p: {label(peak)}</span>
      </div>
      <div className="report-chart">
        <div className="report-chart__plot" onMouseLeave={() => onPick(null)} onBlur={() => onPick(null)}>
          {Array.from({ length: r.length }, (_, i) => (
            <button
              key={i}
              type="button"
              className={`report-chart__day${picked === i ? ' is-picked' : ''}`}
              aria-label={i < r.days.length ? label(i) : `${i + 1}-${name}, hali kelmagan`}
              disabled={i >= r.days.length}
              tabIndex={i === shown ? 0 : -1}
              onMouseEnter={() => onPick(i)}
              onFocus={() => onPick(i)}
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
                if (to === null || to < 0 || to >= r.days.length) return;
                e.preventDefault();
                (e.currentTarget.parentElement!.children[to] as HTMLElement).focus();
              }}
            >
              <span className="report-chart__bar" style={{ height: `${((r.days[i] ?? 0) / max) * 100}%` }} />
            </button>
          ))}
          {/* Tanlangan kun soni — ustunning tepasida; chetki kunlarda grafikdan chiqib ketmaydi. */}
          {picked !== null && picked < r.days.length && (
            <span
              className="report-chart__tip"
              aria-hidden="true"
              style={{ '--x': `${((picked + 0.5) / r.length) * 100}%`, bottom: `calc(${((r.days[picked] ?? 0) / max) * 100}% + 6px)` } as CSSProperties}
            >
              {picked + 1}-{name}: <b>{num(r.days[picked] ?? 0)} dona sotildi</b>
            </span>
          )}
        </div>
        <div className="report-chart__scale" aria-hidden="true">
          <span>{num(max)}</span>
          <span>0</span>
        </div>
        <div className="report-chart__ticks" aria-hidden="true">
          {Array.from({ length: r.length }, (_, i) => (
            <span key={i}>{[0, 9, 19, r.length - 1].includes(i) ? i + 1 : ''}</span>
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

/** SKU'lar rasmi bilan: necha dona, so'm, nomi va hozir Uzumda nechta. Avval 5 ta, tugma bilan 10 ta. */
function SkuList({ title, sub, empty, rows, left }: { title: string; sub: string; empty: string; rows: ReportSkuRow[]; left: 'qoldi' | 'turibdi' }) {
  const [more, setMore] = useState(false);
  return (
    <section className="report-card report-card--wide" aria-label={title}>
      <div>
        <h2 className="report-card__title">{title}</h2>
        <p className="report-card__sub">{rows.length ? sub : empty}</p>
      </div>
      {rows.length > 0 && (
        <ol className="report-skus" role="list">
          {rows.slice(0, more ? 10 : 5).map((s) => (
            <li key={s.sku} className="report-sku">
              <Thumb src={s.image} />
              <div className="report-sku__text">
                <strong>{s.units > 0 ? `${num(s.units)} dona sotildi` : 'Sotilmagan'}</strong>
                {s.pricedUnits > 0 && s.units > 0 && <span>{compactMoney(s.revenue)} so'm</span>}
                <span className="report-sku__name clamp-2" title={s.name}>
                  {s.name}
                </span>
                {skuName(s) && <span>{skuName(s)}</span>}
                {s.now > 0 ? (
                  <span>
                    Uzumda {num(s.now)} ta {left}
                  </span>
                ) : (
                  <span className="report-sku__out">Uzumda tugagan</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 5 && (
        <button type="button" className="btn btn--secondary report-more" aria-expanded={more} onClick={() => setMore((v) => !v)}>
          {more ? "Kamroq ko'rsatish" : "Yana ko'rsatish"}
        </button>
      )}
    </section>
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
            {r.missing > 0 ? "Bu oy uchun qaytarish ma'lumoti hali yig'ilmagan. Uzum yangilangach, o'zi chiqadi." : 'Xaridorga hali tovar berilmagan.'}
          </p>
        ) : (
          <>
            <p className="report-returns__rate">{percent(rate)}</p>
            <p className="report-card__sub">
              Xaridorlar olgan {num(r.issued)} donadan {num(r.returned)} tasi qaytgan.
              {prev !== null && ` ${cap(monthOf(r.previous!.month))}${r.previous!.sameDays ? 'ning shu kunlarida' : 'da'} ${percent(prev)} edi.`}
              {r.missing > 0 && " Ma'lumot hali to'liq yig'ilmagan, foiz o'zgaradi."}
              {r.current && r.missing === 0 && " Oy tugamagan, foiz hali o'zgaradi."}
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
