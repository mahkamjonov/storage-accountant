// SKU'lar: bitta ro'yxat, tepasida nima bo'yicha ko'rish tanlanadi, kompyuterda ikki ustunda. Avval 6 ta (telefonda 3), tugma har bosilganda yana 20 ta.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReportSkuRow, SalesReport } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { compactMoney, num, variantName } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import type { Tax } from '../../tax.ts';
import { boardRows, type Board } from './model.ts';

const TABS: { id: Board; label: string; sub: string; empty: string }[] = [
  { id: 'profit', label: tr`Ko'p foyda`, sub: tr`Sizga eng ko'p pul qoldirgan SKU'lar. Saqlash va reklama ayirilmagan.`, empty: tr`Foydani ko'rish uchun sotilgan SKU'larning tannarxini kiriting.` },
  { id: 'loss', label: tr`Zarar`, sub: tr`Sotilgani sayin pul yo'qotgan SKU'lar. Saqlash va reklama ayirilmagan.`, empty: tr`Tannarxi aniq SKU'lar orasida zararga sotilgani yo'q.` },
  { id: 'sold', label: tr`Ko'p sotilgan`, sub: tr`Xaridorlar eng ko'p olgan SKU'lar.`, empty: tr`Bu davrda sotilgan SKU yo'q.` },
  { id: 'idle', label: tr`Sotilmagan`, sub: tr`Hozir Uzumda turibdi, lekin bu davrda bittasi ham sotilmagan.`, empty: tr`Uzumda bor SKU'larning hammasidan sotilgan.` },
];

const STEP = 20;

export function SkuBoard({ report, tax, short }: { report: SalesReport; tax: Tax; short: number }) {
  const [picked, setPicked] = useState<Board | null>(null);
  const [limit, setLimit] = useState(short);
  const { can } = useShop();
  const all = { profit: boardRows(report.skus, 'profit', tax.rate), loss: boardRows(report.skus, 'loss', tax.rate), sold: boardRows(report.skus, 'sold', tax.rate), idle: boardRows(report.skus, 'idle', tax.rate) };
  const tab = picked ?? (all.profit.length ? 'profit' : 'sold');
  const info = TABS.find((t) => t.id === tab)!;
  const rows = all[tab];
  const rest = rows.length - limit;
  return (
    <section className="report-card report-card--wide board" aria-labelledby="report-skus">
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
              setLimit(short);
            }}
          >
            {t.label}
            <span className="segmented__count">{num(all[t.id].length)}</span>
          </button>
        ))}
      </div>
      <p className="report-card__sub">{rows.length ? info.sub : info.empty}</p>
      {rows.length > 0 && (
        <ol className="sku-grid" role="list">
          {rows.slice(0, limit).map(({ s, profit }) => <Row key={s.sku} tab={tab} s={s} profit={profit} />)}
        </ol>
      )}
      <div className="board__more">
        {rows.length > short && (
          <button type="button" className="btn btn--secondary" onClick={() => setLimit(rest > 0 ? limit + STEP : short)}>
            {rest > 0 ? tr`Yana ${num(Math.min(rest, STEP))} ta SKU` : tr`Kamroq ko'rsatish`}
            <Icon name="expand" size={18} className={rest > 0 ? undefined : 'is-up'} />
          </button>
        )}
        {tab === 'loss' && rows.length > 0 && can('narx') && (
          <Link to="/narx" state={{ group: 'loss' }} className="text-link">{tr`Narxini tekshirish`}</Link>
        )}
      </div>
    </section>
  );
}

function Row({ tab, s, profit }: { tab: Board; s: ReportSkuRow; profit: number | null }) {
  const p = profit ?? 0;
  const inMoney = tab === 'profit' || tab === 'loss';
  return (
    <li className="sku-cell">
      <Thumb src={s.image} />
      <div className="sku-cell__text">
        <span className="sku-cell__name clamp-1" title={s.name}>{s.name}</span>
        {s.attributes.length > 0 && <span className="clamp-1">{variantName(s)}</span>}
        <span className="sku-cell__main">
          {tab === 'idle' && <strong>{tr`Uzumda ${num(s.now)} ta turibdi`}</strong>}
          {tab === 'sold' && <strong>{tr`${num(s.units)} dona sotildi`}</strong>}
          {inMoney && <strong className={s.uzumCost ? 'is-guess' : p < 0 ? 'is-danger' : 'is-good'}>{tr`${compactMoney(Math.abs(p))} so'm`}</strong>}
          {inMoney && s.uzumCost && <span>{tr`taxminan`}</span>}
          {tab === 'sold' && s.pricedUnits > 0 && <span>{tr`${compactMoney(s.revenue)} so'm`}</span>}
        </span>
        {tab !== 'idle' && (
          <span>
            {inMoney && tr`${num(s.pricedUnits)} dona sotildi, `}
            {s.now > 0 ? tr`Uzumda ${num(s.now)} ta qoldi` : <b className="is-danger">{tr`Uzumda tugagan`}</b>}
          </span>
        )}
      </div>
    </li>
  );
}
