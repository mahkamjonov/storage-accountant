// Hisobotlar: sotuvdan tushgan pul nimaga ketgani va sizga qancha qolgani. Hisob — domain/profit.ts.
import { tr } from '../../../../domain/i18n.ts';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { expenseSum, periodProfit, type SalesReport } from '../../../../domain/index.ts';
import { compactMoney, money, num } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { taxText, type Tax } from '../../tax.ts';

const som = (n: number) => tr`${n < 0 ? '−' : ''}${money(Math.abs(n))} so'm`;

export function MoneyFlow({ report: r, tax }: { report: SalesReport; tax: Tax }) {
  const { can } = useShop();
  if (r.pricedUnits === 0 || !tax.loaded) return null;
  const m = periodProfit(r, tax.rate);
  const missing = m.noCostSkus > 0 && tr`${num(m.noCostSkus)} ta SKU'da tannarx yo'q`;
  // Tannarx yoziladigan ro'yxat pastda turibdi; uni ko'ra olmaydigan xodimga sababi aytiladi.
  if (m.units === 0) {
    return can('narx') ? null : (
      <div className="report-card report-card--wide">
        <h2 className="report-card__title">{tr`Pul qayerga ketdi`}</h2>
        <p className="report-card__sub">{tr`Sotilgan SKU'larning tannarxini kiriting, foyda avtomatik hisoblanadi.`}</p>
      </div>
    );
  }
  const e = m.expenses;
  const extra = e ? expenseSum(e) : 0;
  const list = (items: [string, number][]) => items.filter(([, n]) => n !== 0).map(([name, n]) => `${name} ${compactMoney(n)}`).join(', ').replace(/^./, (x) => x.toUpperCase());
  const parts: Part[] = [
    { id: 'cost', name: tr`Tovar tannarxi`, value: m.cost },
    { id: 'uzum', name: tr`Uzum oladi`, value: m.fees, note: m.split ? list([[tr`komissiya`, m.split.commission], [tr`logistika`, m.split.logistics]]) : tr`Komissiya va logistika` },
    ...(e && extra !== 0 ? [{ id: 'extra' as const, name: tr`Uzum xizmatlari`, value: extra, note: list([[tr`saqlash`, e.storage], [tr`reklama`, e.ads], [tr`pul yechish haqi`, e.withdrawal], [tr`boshqa`, e.other]]) }] : []),
    ...(tax.rate ? [{ id: 'tax' as const, name: tr`Soliq, ${taxText(tax.rate)}`, value: m.tax }] : []),
  ];
  const loss = m.net < 0;
  const tone = m.uzumCostUnits > 0 ? 'is-guess' : loss ? 'is-danger' : 'is-good';
  const max = Math.max(1, ...parts.map((p) => p.value));
  const share = (n: number) => tr`sotuvning ${num(Math.round((Math.abs(n) / Math.max(1, m.revenue)) * 100))}%`;
  return (
    <section className="report-card report-card--wide money" aria-labelledby="report-profit">
      <h2 className="report-card__title" id="report-profit">{tr`Pul qayerga ketdi`}</h2>
      {/* Bitta oddiy hisob: tushgani − ketgani = qolgani. Uchala son aniq qo'shilib chiqadi. */}
      <dl className="money__sum">
        <div>
          <dt>{tr`Sotuvdan tushdi`}</dt>
          <dd>{som(m.revenue)}</dd>
          <dd>{tr`${num(m.units)} dona`}</dd>
        </div>
        <i aria-hidden="true">−</i>
        <div>
          <dt>{tr`Xarajatga ketdi`}</dt>
          <dd>{som(m.revenue - m.net)}</dd>
          <dd>{share(m.revenue - m.net)}</dd>
        </div>
        <i aria-hidden="true">=</i>
        <div className={`money__net ${tone}`}>
          <dt>{loss ? tr`Zarar` : tr`Sizga qoldi`}</dt>
          <dd>{som(Math.abs(m.net))}</dd>
          <dd>{loss ? tr`xarajat tushgan puldan ko'p` : share(m.net)}{m.uzumCostUnits > 0 && tr`, taxminan`}</dd>
        </div>
      </dl>
      <div>
        <h3 className="returns__label">{tr`Nimaga ketgan`}</h3>
        <ul className="money__parts" role="list">
          {parts.map((p) => (
            <li key={p.id}>
              <span className="money__name">{p.name}{p.note && <small>{p.note}</small>}</span>
              <span className="money__bar" aria-hidden="true"><span style={{ width: `${(Math.max(0, p.value) / max) * 100}%` }} /></span>
              <span className="money__value"><strong>{p.value < 0 ? tr`${money(-p.value)} so'm qaytgan` : som(p.value)}</strong><small>{share(p.value)}</small></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="profit__notes">
        {missing && (
          <Note>{tr`${missing}, ular bu hisobga qo'shilmagan (${num(m.noCostUnits)} dona sotuv).`}{!!e && expenseSum(e) > 0 && tr` Saqlash, reklama va boshqa xizmatlar esa butun do'kon uchun ayirilgan.`}
          </Note>
        )}
        {tax.rate === null && !tax.error && (
          <Note action={<Link to="/narx" className="text-link">{tr`Soliq foizini tanlash`}</Link>}>{tr`Soliq hali ayirilmagan.`}</Note>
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

interface Part {
  id: 'cost' | 'uzum' | 'extra' | 'tax';
  name: string;
  value: number;
  /** Ichida nima borligi. */
  note?: string;
}
