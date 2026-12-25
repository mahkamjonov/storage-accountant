// SKU'lar: bitta ro'yxat, tepasida nima bo'yicha ko'rish tanlanadi. Rasmi bilan, avval 5 ta, tugma har bosilganda yana 20 ta.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReportSkuRow, SalesReport } from '../../../../domain/index.ts';
import { Thumb } from '../../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import type { Tax } from '../../tax.ts';
import { boardRows, type Board } from './model.ts';

const TABS: { id: Board; label: string; sub: string; empty: string }[] = [
  { id: 'profit', label: tr`Ko'p foyda`, sub: tr`Sizga eng ko'p pul qoldirgan SKU'lar. Saqlash va reklama ayirilmagan.`, empty: tr`Foydani ko'rish uchun sotilgan SKU'larning tannarxini kiriting.` },
  { id: 'loss', label: tr`Zarar`, sub: tr`Sotilgani sayin pul yo'qotgan SKU'lar. Saqlash va reklama ayirilmagan.`, empty: tr`Zararga sotilgan SKU yo'q.` },
  { id: 'sold', label: tr`Ko'p sotilgan`, sub: tr`Xaridorlar eng ko'p olgan SKU'lar.`, empty: tr`Bu davrda sotilgan SKU yo'q.` },
  { id: 'idle', label: tr`Sotilmagan`, sub: tr`Hozir Uzumda turibdi, lekin bu davrda bittasi ham sotilmagan.`, empty: tr`Uzumda bor SKU'larning hammasidan sotilgan.` },
];

const SHORT = 5;
const STEP = 20;

export function SkuBoard({ report, tax }: { report: SalesReport; tax: Tax }) {
  const [picked, setPicked] = useState<Board | null>(null);
  const [limit, setLimit] = useState(SHORT);
  const { can } = useShop();
  const all = { profit: boardRows(report.skus, 'profit', tax.rate), loss: boardRows(report.skus, 'loss', tax.rate), sold: boardRows(report.skus, 'sold', tax.rate), idle: boardRows(report.skus, 'idle', tax.rate) };
  const tab = picked ?? (all.profit.length ? 'profit' : 'sold');
  const info = TABS.find((t) => t.id === tab)!;
  const rows = all[tab];
  const rest = rows.length - limit;
  return (
    <section className="report-card report-card--wide" aria-labelledby="report-skus">
      <h2 className="report-card__title" id="report-skus">{tr`SKU'lar`}</h2>
      <div className="period__modes board__tabs" role="radiogroup" aria-label={tr`Qaysi SKU'lar`}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tab === t.id}
            className="period__mode"
            onClick={() => {
              setPicked(t.id);
              setLimit(SHORT);
            }}
          >
            {t.label}
            <span className="segmented__count">{num(all[t.id].length)}</span>
          </button>
        ))}
      </div>
      <p className="report-card__sub">{rows.length ? info.sub : info.empty}</p>
      {rows.length > 0 && (
        <ol className="report-skus" role="list">
          {rows.slice(0, limit).map(({ s, profit }) => (
            <li key={s.sku} className="report-sku">
              <Thumb src={s.image} />
              <div className="report-sku__text">
                <Main tab={tab} s={s} profit={profit} />
                <span className="report-sku__name clamp-2" title={s.name}>
                  {s.name}
                </span>
                {s.attributes.length > 0 && <span>{variantName(s)}</span>}
                {tab !== 'idle' && (s.now > 0 ? <span>{tr`Uzumda ${num(s.now)} ta qoldi`}</span> : <span className="report-sku__out">{tr`Uzumda tugagan`}</span>)}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="board__more">
        {rows.length > SHORT && (
          <button type="button" className="btn btn--secondary" onClick={() => setLimit(rest > 0 ? limit + STEP : SHORT)}>
            {rest > 0 ? tr`Yana ${num(Math.min(rest, STEP))} ta SKU` : tr`Kamroq ko'rsatish`}
          </button>
        )}
        {tab === 'loss' && rows.length > 0 && can('narx') && (
          <Link to="/narx" state={{ group: 'loss' }} className="text-link">{tr`Narxini tekshirish`}</Link>
        )}
        {tab === 'profit' && rows.length === 0 && can('narx') && (
          <Link to="/narx" state={{ group: 'nocost' }} className="text-link">{tr`Tannarxni kiritish`}</Link>
        )}
      </div>
    </section>
  );
}

/** Tanlangan ro'yxatga mos asosiy son. */
function Main({ tab, s, profit }: { tab: Board; s: ReportSkuRow; profit: number | null }) {
  if (tab === 'idle') return <strong>{tr`${num(s.now)} ta turibdi`}</strong>;
  if (tab === 'sold') {
    return (
      <>
        <strong>{tr`${num(s.units)} dona sotildi`}</strong>
        {s.pricedUnits > 0 && <span>{tr`${compactMoney(s.revenue)} so'm`}</span>}
      </>
    );
  }
  const p = profit ?? 0;
  return (
    <>
      <strong className={p < 0 ? 'is-danger' : 'is-good'}>{tr`${compactMoney(Math.abs(p))} so'm`}</strong>
      <span>
        <span className="report-sku__nb">{tr`${num(s.pricedUnits)} dona,`}</span>{tr` har biridan `}<span className="report-sku__nb">{tr`${money(Math.abs(p) / s.pricedUnits)} so'm${p < 0 ? tr` zarar` : ''}`}</span>
      </span>
    </>
  );
}
