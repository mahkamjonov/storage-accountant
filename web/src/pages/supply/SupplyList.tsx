// Ochiq nakladnoylar: vaqti tanlangan, qidirilayotgan va vaqtsizlari.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProductWithStock, Supply } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import { useAsync } from '../../hooks.ts';
import { useShop } from '../../shop.tsx';
import { goodsOf, Leaf, Photos } from './bits.tsx';
import { clock, dateOf, daysText, dayText, hours, until, weekName } from './dates.ts';

/** Ta'minlashlarda jadval pastga surilib ketmasin: shuncha nakladnoy ko'rinadi, qolgani tugma bilan. */
const SHOWN = 2;

export function SupplyList({ products }: { products: ProductWithStock[] }) {
  const { allShops, shop, shops } = useShop();
  const [open, setOpen] = useState(false);
  const state = useAsync(() => api.supplies(), []);
  const list = (state.data?.supplies ?? []).filter((s) => allShops || s.shopId === shop?.id);
  if (state.error && !state.data) {
    return (
      <p className="supply-list__error">{tr`Nakladnoylaringizni hozir ko'rsatib bo'lmadi. `}<button type="button" className="text-link" onClick={state.reload}>{tr`Qaytadan urinish`}</button>
      </p>
    );
  }
  if (!list.length) return null;
  return (
    <section className="supply-list" aria-label={tr`Nakladnoylaringiz`}>
      <h2>{tr`Nakladnoylaringiz`}</h2>
      <ul role="list">
        {(open ? list : list.slice(0, SHOWN)).map((s) => <SupplyRow key={s.id} s={s} products={products} shop={allShops ? shops.find((x) => x.id === s.shopId)?.name : undefined} />)}
      </ul>
      {list.length > SHOWN && (
        <button type="button" className="text-link supply-list__more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? tr`Yopish` : tr`Yana ${num(list.length - SHOWN)} ta nakladnoy`}
        </button>
      )}
    </section>
  );
}

export function SupplyRow({ s, products, shop, from }: { s: Supply; products: ProductWithStock[]; shop?: string; /** Qaysi sahifadan ochildi: nakladnoydan shu yerga qaytiladi. */ from?: 'taymslot' }) {
  const day = s.slot ? dateOf(s.slot[0]) : null;
  const active = s.search?.state === 'active';
  const what = s.slot ? `${hours(s.slot)}, ${weekName(day!)}` : active ? tr`Taymslot qidirilmoqda` : s.hasTime ? tr`Vaqti tanlangan` : s.search?.state === 'timed_out' ? tr`Joy topilmadi, davom ettiring` : tr`Vaqtini tanlang`;
  const sub = [day ? until(day) : active ? daysText(s.search!.days) : `№ ${s.number}`, s.units !== null && tr`${num(s.units)} dona`, shop].filter(Boolean).join(', ');
  // Taymslotlar sahifasida holat bo'lim nomida yozilgan: qatorda kunlar, raqam va qidiruv tugashi.
  const ends = s.search?.until;
  const rest = [s.units !== null && tr`${num(s.units)} dona`, shop];
  const [title, note] = !from
    ? [what, sub]
    : active
      ? [daysText(s.search!.days), [`№ ${s.number}`, ...rest, ends && tr`${dayText(dateOf(ends))} ${clock(ends)} gacha qidiriladi`].filter(Boolean).join(', ')]
      : [s.search?.state === 'timed_out' ? tr`Joy topilmadi, davom ettiring` : `№ ${s.number}`, [s.search?.state === 'timed_out' && `№ ${s.number}`, ...rest].filter(Boolean).join(', ')];
  return (
    <li>
      <Link to={`/taminot/${s.shopId}/${s.id}`} state={from && { from }} className="supply-row">
        <Leaf small day={day} icon={active ? 'search' : 'clock'} tone={!s.hasTime && !active ? 'warn' : undefined} />
        <span className="supply-row__when"><strong>{title}</strong><small>{note}</small></span>
        {s.lines && <Photos goods={goodsOf(products, s.lines)} max={3} />}
        <Icon name="chevron" size={20} />
      </Link>
    </li>
  );
}
