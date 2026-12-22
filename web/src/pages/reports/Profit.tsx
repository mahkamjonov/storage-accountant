// Hisobotlar: oylik foyda (nimaga qancha ketdi) va eng ko'p foyda / zarar bergan SKU'lar. Hisob — domain/profit.ts.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { monthProfit, salesProfit, type ReportSkuRow, type SalesReport } from '../../../../domain/index.ts';
import { Thumb } from '../../components/ui.tsx';
import { money, num, variantName } from '../../format.ts';
import { taxText, type Tax } from '../../tax.ts';

const som = (n: number) => `${n < 0 ? '−' : ''}${money(Math.abs(n))} so'm`;
/** Ombor → "Narx va foyda" (kerak bo'lsa, faqat tannarxi yo'qlari). */
const toMoney = (group?: 'nocost') => ({ to: '/mahsulotlar', state: { view: 'money', group } });

export function MonthlyProfit({ report: r, tax }: { report: SalesReport; tax: Tax }) {
  if (r.pricedUnits === 0 || !tax.loaded) return null;
  const m = monthProfit(r, tax.rate);
  const missing = m.noCostSkus > 0 && `${num(m.noCostSkus)} ta SKU'da tannarx yo'q`;
  if (m.units === 0) {
    return (
      <section className="report-card report-card--wide" aria-labelledby="report-profit">
        <div>
          <h2 className="report-card__title" id="report-profit">
            Oylik foyda
          </h2>
          <p className="report-card__sub">Sotilgan SKU'larning tannarxini kiriting, oylik foyda shu yerda chiqadi.</p>
        </div>
        <Link {...toMoney('nocost')} className="btn btn--primary report-more">
          Tannarxni kiritish
        </Link>
      </section>
    );
  }
  const e = m.expenses;
  const share = m.revenue > 0 ? Math.round((m.net / m.revenue) * 100) : 0;
  const lines: { name: string; note?: string; value: number }[] = [
    { name: 'Tovar tannarxi', value: m.cost },
    ...(m.split
      ? [
          { name: 'Uzum komissiyasi', value: m.split.commission },
          { name: 'Yetkazish', note: 'Uzum har bir sotilgan dona uchun oladi', value: m.split.logistics },
        ]
      : [{ name: 'Uzum komissiyasi va yetkazish', value: m.fees }]),
    ...(e
      ? [
          { name: 'Saqlash', note: 'Uzum ombori uchun', value: e.storage },
          { name: 'Reklama', note: "Uzumdagi pullik ko'rsatish", value: e.ads },
          { name: 'Boshqa Uzum xizmatlari', value: e.other },
        ].filter((l) => l.value !== 0)
      : []),
    ...(tax.rate ? [{ name: `Soliq, ${taxText(tax.rate)}`, value: m.tax }] : []),
  ];
  const width = (n: number) => `${Math.min(100, Math.max(1, (Math.abs(n) / Math.max(1, m.revenue)) * 100))}%`;
  const tone = m.net < 0 ? 'is-danger' : 'is-good';
  return (
    <section className="report-card report-card--wide profit" aria-labelledby="report-profit">
      <div>
        <h2 className="report-card__title" id="report-profit">
          Oylik {m.net < 0 ? 'zarar' : 'foyda'}
        </h2>
        <strong className={`profit__net ${tone}`}>{som(m.net)}</strong>
        <p className="report-card__sub">
          {share >= 0 ? `Har 100 so'mlik sotuvdan sizga ${share} so'm qoladi.` : `Har 100 so'mlik sotuvda ${-share} so'm zarar bo'lyapti.`}
        </p>
      </div>
      <ul className="profit__lines" role="list">
        <Line name="Sotuv" note={`${num(m.units)} dona`} value={money(m.revenue)} width="100%" kind="is-sale" />
        {lines.map((l) => (
          <Line key={l.name} name={l.name} note={l.note} value={l.value < 0 ? `+${money(-l.value)}` : l.value === 0 ? '0' : `−${money(l.value)}`} width={width(l.value)} />
        ))}
        <Line name={m.net < 0 ? 'Zarar' : 'Sizga qoladi'} value={som(m.net)} width={width(m.net)} kind={`is-net ${tone}`} />
      </ul>
      <div className="profit__notes">
        {missing && (
          <Note action={<Link {...toMoney('nocost')} className="text-link">Tannarxni kiritish</Link>}>
            {missing}, ular bu hisobga qo'shilmagan ({num(m.noCostUnits)} dona sotuv).
            {!!e && e.storage + e.ads + e.other > 0 && ' Saqlash, reklama va boshqa xizmatlar esa butun do\'kon uchun ayirilgan.'}
          </Note>
        )}
        {tax.rate === null && !tax.error && (
          <Note action={<Link {...toMoney()} className="text-link">Soliq foizini tanlash</Link>}>Soliq hali ayirilmagan.</Note>
        )}
        {!e && <Note>Saqlash haqi va reklama hali kirmagan: Uzumdan yig'ilmoqda. Yig'ilgach, foydadan ayiriladi.</Note>}
        {!!e && e.shared !== 0 && (
          <Note>Uzum hamma do'koningiz uchun birga ushlagan {som(e.shared)} (masalan, pul yechib olish) bu yerda yo'q. U "Barcha do'konlar" hisobida ayiriladi.</Note>
        )}
        {r.current && <Note>Oy tugamagan, foyda hali o'zgaradi.</Note>}
      </div>
    </section>
  );
}

function Note({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <p>
      {children} {action}
    </p>
  );
}

function Line({ name, note, value, width, kind = '' }: { name: string; note?: string; value: string; width: string; kind?: string }) {
  return (
    <li className={`profit__line ${kind}`}>
      <span className="profit__name">
        {name}
        {note && <small>{note}</small>}
      </span>
      <span className="profit__value">{value}</span>
      <span className="profit__bar" aria-hidden="true">
        <span style={{ width }} />
      </span>
    </li>
  );
}

/** Eng ko'p foyda bergan va zararga sotilgan SKU'lar. Zarar bo'lmasa — faqat birinchisi. */
export function ProfitSkus({ report: r, tax }: { report: SalesReport; tax: Tax }) {
  if (!tax.loaded) return null;
  const rows = r.skus
    .flatMap((s) => {
      const total = salesProfit(s, tax.rate);
      return total === null ? [] : [{ s, total }];
    })
    .sort((a, b) => b.total - a.total);
  const best = rows.filter((x) => x.total > 0).slice(0, 5);
  const lost = rows
    .filter((x) => x.total < 0)
    .reverse()
    .slice(0, 5);
  if (!best.length && !lost.length) return null;
  return (
    <div className="profit-skus">
      {best.length > 0 && <SkuProfit title="Eng ko'p foyda bergan SKU'lar" rows={best} />}
      {lost.length > 0 && <SkuProfit title="Zararga sotilgan SKU'lar" rows={lost} />}
    </div>
  );
}

function SkuProfit({ title, rows }: { title: string; rows: { s: ReportSkuRow; total: number }[] }) {
  return (
    <section className="report-card" aria-label={title}>
      <div>
        <h2 className="report-card__title">{title}</h2>
        <p className="report-card__sub">Saqlash va reklama bu yerda ayirilmagan</p>
      </div>
      <ol className="report-list" role="list">
        {rows.map(({ s, total }) => (
          <li key={s.sku} className="report-row profit-sku">
            <Thumb src={s.image} />
            <div className="report-row__text">
              <strong className={total < 0 ? 'is-danger' : 'is-good'}>{som(total)}</strong>
              <div className="report-row__name clamp-2" title={s.name}>
                {s.name}
              </div>
              {s.attributes.length > 0 && <div className="report-row__sku">{variantName(s)}</div>}
              <div className="report-row__fact">
                {num(s.pricedUnits)} dona sotildi, 1 donadan {money(Math.abs(total) / s.pricedUnits)} so'm {total < 0 ? 'zarar' : 'foyda'}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
