// Ochiq nakladnoylar: vaqti tanlangan, qidirilayotgan va vaqtsizlari.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProductWithStock, Supply } from '../../../../domain/index.ts';
import { api, ApiError } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import { useAsync } from '../../hooks.ts';
import { useShop } from '../../shop.tsx';
import { goodsOf, Leaf, Photos } from './bits.tsx';
import { HuntLens } from './Hunt.tsx';
import { dateOf, daysText, hours, until, weekName } from './dates.ts';

/** Ta'minlashlarda jadval pastga surilib ketmasin: shuncha nakladnoy ko'rinadi, qolgani tugma bilan. */
const SHOWN = 2;

export function SupplyList({ products }: { products: ProductWithStock[] }) {
  const { allShops, shop, shops } = useShop();
  const [open, setOpen] = useState(false);
  const state = useAsync(() => api.supplies(), []);
  const list = (state.data?.supplies ?? []).filter((s) => allShops || s.shopId === shop?.id);
  if (state.error && !state.data) {
    if (state.error instanceof ApiError && state.error.code === 'UZUM_NOT_CONNECTED') return <p className="supply-list__error">{state.error.message} <Link to="/profil" className="text-link">{tr`Profilga o'tish`}</Link></p>;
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

function SupplyRow({ s, products, shop }: { s: Supply; products: ProductWithStock[]; shop?: string }) {
  const active = s.search?.state === 'active';
  // Qidiruv ketayotganda eski vaqti yozilmaydi: odam qidiruv boshlanmagan deb o'ylardi.
  const slot = active ? null : s.slot;
  const day = slot && dateOf(slot[0]);
  const what = slot ? `${hours(slot)}, ${weekName(day!)}` : active ? tr`Taymslot qidirilmoqda` : s.hasTime ? tr`Vaqti tanlangan` : s.search?.state === 'timed_out' ? tr`Joy topilmadi, davom ettiring` : tr`Vaqtini tanlang`;
  const sub = [day ? until(day) : active ? daysText(s.search!.days) : `№ ${s.number}`, s.units !== null && tr`${num(s.units)} dona`, shop].filter(Boolean).join(', ');
  return (
    <li>
      <Link to={`/taminot/${s.shopId}/${s.id}`} className="supply-row">
        {active ? <HuntLens small /> : <Leaf small day={day} tone={s.hasTime ? undefined : 'warn'} />}
        <span className="supply-row__when"><strong>{what}</strong><small>{sub}</small></span>
        {s.lines && <Photos goods={goodsOf(products, s.lines)} max={3} />}
        <Icon name="chevron" size={20} />
      </Link>
    </li>
  );
}
