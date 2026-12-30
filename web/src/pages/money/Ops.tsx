// Pul harakatlari ro'yxati: sotuv, Uzum haqi, o'tkazilgan to'lov, bir martalik o'z xarajati.
import { tr } from '../../../../domain/i18n.ts';
import { CHANNEL_LABEL, type MoneyOp } from '../../../../domain/index.ts';
import { Icon, type IconName } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { dayText } from '../supply/dates.ts';
import { CATEGORY, CHARGES } from './terms.ts';

const ICON: Record<MoneyOp['kind'], IconName> = { sale: 'sold', outside: 'sold', charge: 'store', payout: 'wallet', own: 'coins' };

export function Ops({ list }: { list: MoneyOp[] }) {
  const { shops } = useShop();
  const name = (o: MoneyOp) =>
    o.kind === 'sale' || o.kind === 'outside' ? (o.title || tr`Sotuv`)
    : o.kind === 'charge' ? CHARGES[o.charge].name
    : o.kind === 'payout' ? tr`Uzum pul o'tkazdi`
    : CATEGORY[o.category];
  const note = (o: MoneyOp) =>
    o.kind === 'sale' ? tr`${num(o.units)} dona sotuv` : o.kind === 'outside' ? tr`${num(o.units)} dona, Uzumdan tashqari: ${CHANNEL_LABEL[o.channel]}` : o.kind === 'charge' ? (o.charge === 'other' ? (o.ref ?? '') : o.ref ? tr`nakladnoy ${o.ref}` : '') : '';
  if (!list.length) return <p className="mb-sub">{tr`Bu davrda operatsiya yo'q.`}</p>;
  return (
    <ul className="mb-ops" role="list">
      {list.map((o, i) => (
        <li key={i} className={o.amount > 0 ? 'is-in' : undefined}>
          <span className="mb-tile"><Icon name={ICON[o.kind]} size={20} /></span>
          <span>
            <b>{name(o)}</b>
            <small>{[dayText(o.date), note(o), shops.length > 1 && o.shopId ? shops.find((s) => s.id === o.shopId)?.name : ''].filter(Boolean).join(' · ')}</small>
          </span>
          <b className="mb-num">{o.kind === 'payout' && !o.exact ? '≈ ' : ''}{o.amount > 0 ? '+' : ''}{tr`${money(o.amount)} so'm`}</b>
        </li>
      ))}
    </ul>
  );
}
