// Atama bosilganda yondan (telefonda pastdan) chiqadigan oyna: nima degani, nimalardan yig'ilgan.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { balanceOf, CHARGE_KINDS, moneyView, type MoneyOp, type MoneyReport, type MoneyView, type OwnExpense } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import type { Tax } from '../../tax.ts';
import { taxText } from '../../tax.ts';
import { dayText } from '../supply/dates.ts';
import { Ops } from './Ops.tsx';
import { Own } from './Own.tsx';
import { CHARGES, TERMS, type Term } from './terms.ts';

const share = (part: number, whole: number) => `${(Math.round((part / whole) * 1000) / 10).toString().replace('.', ',').replace('-', '−')}%`;

export function Drawer({ term, onClose, report: r, view: v, shop, tax, label, today, ops, onOwn, onExcel }: {
  term: Term;
  onClose: () => void;
  report: MoneyReport;
  view: MoneyView;
  shop: string | null;
  tax: Tax;
  label: string;
  today: string;
  ops: MoneyOp[];
  onOwn: (own: OwnExpense[]) => void;
  onExcel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { shops, can, closed } = useShop();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const t = TERMS[term];
  const guess = v.guessUnits > 0;
  const row = (name: ReactNode, value: ReactNode, hint?: ReactNode, kind = '') => (
    <div className={kind}><dt>{name}{hint && <small>{hint}</small>}</dt><dd className="mb-num">{value}</dd></div>
  );
  const big = (n: number, mark = '') => (
    <div className="mb-lead">
      <p className={`mb-xl${n < 0 && !guess ? ' is-loss' : ''}`}>{mark}{money(n)} <small>{tr`so'm`}</small></p>
      <p className="mb-sub">{t.about}</p>
    </div>
  );
  /** Do'konlar bo'yicha (hammasi ko'rilganda). */
  const byShop = (of: (x: MoneyView) => number) => {
    const list = shop === null ? shops.filter((s) => s.uzumShopId != null).map((s) => ({ s, n: of(moneyView(r, s.id, tax.rate)) })).filter((x) => x.n !== 0) : [];
    return list.length > 1 && <dl className="mb-rows">{list.map(({ s, n }) => <div key={s.id}><dt>{s.name}</dt><dd className="mb-num">{tr`${money(n)} so'm`}</dd></div>)}</dl>;
  };
  const costLink = can('narx') && !closed.includes('narx') && <Link to="/narx" className="btn btn--primary btn--lg">{tr`Haqiqiy tannarx`}</Link>;
  const waitServices = <p className="notice notice--muted">{tr`Uzum xizmatlari haqi hali yig'ilmoqda. Tugagach, sof foyda kamayishi mumkin.`}</p>;

  function body() {
    switch (term) {
      case 'net':
        return (
          <>
            {v.known ? big(v.net, guess ? '≈ ' : '') : <p className="mb-sub">{t.about}</p>}
            {guess && <p className="notice notice--muted">{tr`Son taxminiy: ${num(v.guessUnits)} dona tovarning tannarxi Uzumdan olingan, o'zingiz tekshirmagansiz.`}</p>}
            {!v.services && waitServices}
            <dl className="mb-rows">
              {row(TERMS.revenue.name, money(v.revenue))}
              {v.cost !== 0 && row(TERMS.cost.name, money(-v.cost))}
              {row(v.feesMerged ? tr`Komissiya va logistika` : TERMS.commission.name, money(-v.commission))}
              {!v.feesMerged && row(TERMS.logistics.name, money(-v.logistics))}
              {v.services && row(TERMS.services.name, money(-v.servicesSum))}
              {row(TERMS.own.name, money(-v.own))}
              {tax.rate !== null && row(`${TERMS.tax.name}, ${taxText(tax.rate)}`, money(-v.tax))}
              {v.noCost.units > 0 && row(TERMS.noCost.name, money(-v.noCost.left), tr`${num(v.noCost.units)} dona, foydaga qo'shilmagan`)}
              {v.known && row(TERMS.net.name, tr`${money(v.net)} so'm`, undefined, 'is-total')}
            </dl>
            {v.known && v.noCost.units === 0 && v.revenue > 0 && (
              <dl className="mb-rows">
                {row(tr`Marja`, share(v.net, v.revenue), tr`Sof foyda tushumning necha foizi`)}
                {v.cost > 0 && row('ROI', share(v.net, v.cost), tr`Tovarga tikkan pulingiz qancha foyda keltirgani`)}
              </dl>
            )}
            {(v.shared > 0 || v.ownShared > 0) && <Shared v={v} />}
            <button type="button" className="btn btn--secondary btn--lg" onClick={onExcel}><Icon name="download" size={18} />{tr`Excelga yuklab olish`}</button>
          </>
        );
      case 'balance': {
        const b = balanceOf(r.payouts, today);
        const paid = r.payouts.payouts.filter((p) => p.date < today || p.exact).slice(-5).reverse();
        return (
          <>
            {big(b.sum, '≈ ')}
            <p className="notice notice--muted">{tr`Bu bizning hisobimiz. Uzum kabinetidagi son biroz katta chiqishi mumkin: u yerda yo'ldagi buyurtmalarning logistikasi hali ayrilmagan.`}</p>
            {!r.payouts.ready && <p className="notice notice--muted">{tr`Oxirgi buyurtmalar hali o'qilmoqda, summalar oshadi. Bir ozdan keyin qayta oching.`}</p>}
            <dl className="mb-rows">
              {b.coming.filter((p) => p.net > 0).map((p) => <div key={p.date}><dt>{tr`${dayText(p.date)} kungi to'lov`}{p.fee > 0 && <small>{tr`Pul yechish haqi ayrilsa, ${money(p.net)} so'm`}</small>}</dt><dd className="mb-num">{money(p.net + p.fee)}</dd></div>)}
              {r.payouts.waiting.sum > 0 && row(tr`Yo'ldagi buyurtmalar`, money(r.payouts.waiting.sum), tr`${num(r.payouts.waiting.units)} dona, xaridor hali olmagan`)}
              {row(t.name, tr`≈ ${money(b.sum)} so'm`, undefined, 'is-total')}
            </dl>
            {paid.length > 0 && (
              <>
                <h3>{tr`O'tkazilgan to'lovlar`}</h3>
                <dl className="mb-rows">{paid.map((p) => <div key={p.date}><dt>{dayText(p.date)}</dt><dd className="mb-num">{p.exact ? '' : '≈ '}{tr`${money(p.net)} so'm`}</dd></div>)}</dl>
              </>
            )}
            {!closed.includes('tolovlar') && <Link to="/tolovlar" className="btn btn--primary btn--lg">{tr`To'lovlar kalendari`}</Link>}
          </>
        );
      }
      case 'services':
        if (!v.services) return <><p className="mb-sub">{t.about}</p>{waitServices}</>;
        return (
          <>
            {big(v.servicesSum)}
            <dl className="mb-rows">
              {CHARGE_KINDS.filter((k) => v.services![k] !== 0).map((k) => <div key={k}><dt>{CHARGES[k].name}{CHARGES[k].about && <small>{CHARGES[k].about}</small>}</dt><dd className="mb-num">{tr`${money(v.services![k])} so'm`}</dd></div>)}
            </dl>
            {v.shared > 0 && <Shared v={v} services />}
          </>
        );
      case 'own':
        return <>{big(v.own)}{v.ownShared > 0 && <Shared v={v} own />}<Own report={r} shop={shop} tax={tax.rate} label={label} onSaved={onOwn} /></>;
      case 'ops':
        return (
          <>
            {!r.charges && waitServices}
            <Ops list={ops} />
            {r.taken.length >= 100 && <p className="mb-sub">{tr`Sotuvlarning oxirgi 100 tasi ko'rsatilgan.`}</p>}
          </>
        );
      case 'cost':
        return <>{big(v.cost)}{byShop((x) => x.cost)}{costLink}</>;
      case 'tax':
        return tax.rate === null ? <><p className="mb-sub">{t.about}</p>{costLink}</> : <>{big(v.tax)}<dl className="mb-rows">{row(tr`Tanlangan foiz`, taxText(tax.rate))}</dl>{byShop((x) => x.tax)}</>;
      case 'noCost':
        return <>{big(v.noCost.left)}<dl className="mb-rows">{row(tr`Tovarlar`, tr`${num(v.noCost.skus)} ta SKU`)}{row(tr`Sotilgani`, tr`${num(v.noCost.units)} dona`)}</dl>{costLink}</>;
      case 'commission':
        return <>{big(v.commission)}{v.feesMerged && <p className="notice notice--muted">{tr`Ayrim eski sotuvlarda Uzum komissiya va logistikani birga bergan, shuning uchun ikkalasi bitta sonda.`}</p>}{byShop((x) => x.commission)}</>;
      case 'logistics':
        return <>{big(v.logistics)}{byShop((x) => x.logistics)}</>;
      default:
        return <>{big(v.revenue)}{v.outside.revenue > 0 && <dl className="mb-rows">{row(tr`Uzumda`, tr`${money(v.revenue - v.outside.revenue)} so'm`)}{row(tr`Uzumdan tashqari sotuv`, tr`${money(v.outside.revenue)} so'm`, tr`${num(v.outside.units)} dona`)}</dl>}{byShop((x) => x.revenue)}</>;
    }
  }

  return (
    <dialog ref={ref} className="mb-drawer" aria-labelledby="mb-drawer" onClose={onClose} onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
      <header>
        <h2 id="mb-drawer">{term === 'commission' && v.feesMerged ? tr`Komissiya va logistika` : t.name}</h2>
        <button type="button" aria-label={tr`Yopish`} onClick={() => ref.current?.close()}><Icon name="close" size={20} /></button>
      </header>
      <div className="mb-drawer__body">{body()}</div>
    </dialog>
  );
}

/** Bitta do'kon ko'rilganda unga qo'shilmagan umumiy pul. */
function Shared({ v, services, own }: { v: MoneyView; services?: boolean; own?: boolean }) {
  const all = !services && !own;
  return (
    <p className="notice notice--muted">
      {(services || all) && v.shared > 0 && tr`Pul yechish haqi (${money(v.shared)} so'm) hamma do'konga umumiy, bu yerga qo'shilmagan. `}
      {(own || all) && v.ownShared > 0 && tr`Umumiy xarajatlaringiz (${money(v.ownShared)} so'm) faqat hamma do'kon ko'rilganda ayriladi.`}
    </p>
  );
}
