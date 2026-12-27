// Hisobotlar: sotuvdan tushgan pul nimaga ketgani va sizga qancha qolgani. Hisob — domain/profit.ts.
import { tr } from '../../../../domain/i18n.ts';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { expenseSum, periodProfit, type SalesReport } from '../../../../domain/index.ts';
import { money, num } from '../../format.ts';
import { taxText, type Tax } from '../../tax.ts';

const som = (n: number) => tr`${n < 0 ? '−' : ''}${money(Math.abs(n))} so'm`;
/** "Narx va foyda" sahifasi (kerak bo'lsa, faqat tannarxi yo'qlari). */
const toMoney = (group?: 'nocost') => ({ to: '/narx', state: { group } });

export function MoneyFlow({ report: r, tax }: { report: SalesReport; tax: Tax }) {
  if (r.pricedUnits === 0 || !tax.loaded) return null;
  const m = periodProfit(r, tax.rate);
  const missing = m.noCostSkus > 0 && tr`${num(m.noCostSkus)} ta SKU'da tannarx yo'q`;
  if (m.units === 0) {
    return (
      <section className="report-card report-card--wide" aria-labelledby="report-profit">
        <div>
          <h2 className="report-card__title" id="report-profit">{tr`Qancha foyda qoldi?`}</h2>
          <p className="report-card__sub">{tr`Sotilgan SKU'larning tannarxini kiriting, foyda o'zi hisoblanadi.`}</p>
        </div>
        <Link {...toMoney('nocost')} className="btn btn--primary report-more">{tr`Tannarxni kiritish`}</Link>
      </section>
    );
  }
  const e = m.expenses;
  const lines: { name: string; note?: string; value: number }[] = [
    { name: tr`Tovar tannarxi`, value: m.cost },
    ...(m.split
      ? [
          { name: tr`Uzum komissiyasi`, value: m.split.commission },
          { name: tr`Logistika`, note: tr`Uzum har bir sotilgan dona uchun oladi`, value: m.split.logistics },
        ]
      : [{ name: tr`Uzum komissiyasi va logistika`, value: m.fees }]),
    ...(e
      ? [
          { name: tr`Saqlash`, note: tr`Uzum ombori uchun`, value: e.storage },
          { name: tr`Reklama`, note: tr`Uzumdagi pullik ko'rsatish`, value: e.ads },
          { name: tr`Haftalik pul yechish haqi`, value: e.withdrawal },
          { name: tr`Boshqa Uzum xizmatlari`, value: e.other },
        ].filter((l) => l.value !== 0)
      : []),
    ...(tax.rate ? [{ name: tr`Soliq, ${taxText(tax.rate)}`, value: m.tax }] : []),
  ];
  const width = (n: number) => `${Math.min(100, Math.max(1, (Math.abs(n) / Math.max(1, m.revenue)) * 100))}%`;
  const tone = m.net < 0 ? 'is-danger' : 'is-good';
  return (
    <section className="report-card report-card--wide profit" aria-labelledby="report-profit">
      <h2 className="report-card__title" id="report-profit">{tr`Pul qayerga ketdi, so'mda`}</h2>
      <ul className="profit__lines" role="list">
        <Line name={tr`Sotuv`} note={tr`${num(m.units)} dona${missing ? tr`, tannarxi borlari` : ''}`} value={money(m.revenue)} width="100%" kind="is-sale" />
        {lines.map((l) => (
          <Line key={l.name} name={l.name} note={l.note} value={l.value < 0 ? `+${money(-l.value)}` : money(l.value)} width={width(l.value)} />
        ))}
        <Line name={m.net < 0 ? tr`Zarar` : tr`Sizga qoladi`} value={money(Math.abs(m.net))} width={width(m.net)} kind={`is-net ${tone}`} />
      </ul>
      <div className="profit__notes">
        {missing && (
          <Note action={<Link {...toMoney('nocost')} className="text-link">{tr`Tannarxni kiritish`}</Link>}>{tr`${missing}, ular bu hisobga qo'shilmagan (${num(m.noCostUnits)} dona sotuv).`}{!!e && expenseSum(e) > 0 && tr` Saqlash, reklama va boshqa xizmatlar esa butun do'kon uchun ayirilgan.`}
          </Note>
        )}
        {m.uzumCostUnits > 0 && (
          <Note action={!missing && <Link {...toMoney('nocost')} className="text-link">{tr`Tannarxni kiritish`}</Link>}>{tr`${num(m.uzumCostUnits)} dona sotuvning tannarxi Uzumdan olingan, xato bo'lishi mumkin.`}</Note>
        )}
        {tax.rate === null && !tax.error && (
          <Note action={<Link {...toMoney()} className="text-link">{tr`Soliq foizini tanlash`}</Link>}>{tr`Soliq hali ayirilmagan.`}</Note>
        )}
        {!e && <Note>{tr`Saqlash haqi va reklama ayirilmagan: Uzumdan bu davr uchun to'liq olinmagan.`}</Note>}
        {!!e && e.shared !== 0 && (
          <Note>{tr`Uzum hamma do'koningiz uchun birga ushlagan ${som(e.shared)} (masalan, haftalik pul yechish haqi) bu yerda yo'q. U "Barcha do'konlar" hisobida ayiriladi.`}</Note>
        )}
        {r.current && <Note>{tr`Oxirgi kunlar sotuvi hali o'zgarishi mumkin: xaridor bekor qilsa yoki qaytarsa, foyda ham kamayadi.`}</Note>}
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
