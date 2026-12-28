// Ta'minlashlar: hamma ochiq nakladnoylar, hamma do'konniki birga, yangisi tepada. Jo'natish ro'yxati "Nakladnoy yaratish" bosilganda ochiladi.
import { tr } from '../../../../domain/i18n.ts';
import { useMemo, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { DEFAULT_PLAN, type ProductWithStock, type Supply } from '../../../../domain/index.ts';
import { api, ApiError } from '../../api.ts';
import { BoxMark } from '../../components/Brand.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Empty, ErrorBox, SkeletonList } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { useAsync } from '../../hooks.ts';
import { useSupplies } from '../../searches.tsx';
import { useShop } from '../../shop.tsx';
import { PlanPage } from '../../pages.ts';
import { buildPlan, needText, savedCover } from '../plan/model.ts';
import { goodsOf, Leaf, Photos } from './bits.tsx';
import { HuntLens } from './Hunt.tsx';
import { dateOf, daysText, hours, until, weekName } from './dates.ts';
import type { TimeState } from './Time.tsx';

export function SuppliesPage() {
  const { supply } = useShop();
  const { search } = useLocation();
  // Telegram xabaridagi havola tovarlar bilan keladi: to'g'ri jo'natish ro'yxatiga.
  if (new URLSearchParams(search).has('tovar')) return <Navigate to={`/taminot/yangi${search}`} replace />;
  // Bot ulanmagan: saytda nakladnoy yo'q, faqat fayl tayyorlanadi.
  return supply ? <List /> : <PlanPage />;
}

function List() {
  const { shops } = useShop();
  const state = useSupplies();
  // Rasmlar uchun; kelmasa ham ro'yxat ko'rinadi.
  const products = useAsync(() => api.products({ all: true }), []);
  const list = [...(state.data?.supplies ?? [])].sort((a, b) => b.id - a.id);
  const noKey = state.error instanceof ApiError && state.error.code === 'UZUM_NOT_CONNECTED';

  return (
    <div className="page supplies">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Ta'minlashlar`}</h1>
        </div>
      </header>
      <Make products={products.data?.products ?? []} />
      {!state.data ? (
        noKey ? (
          <Empty title={tr`Nakladnoylarni ko'rsatib bo'lmayapti`} action={<Link to="/profil" className="btn btn--secondary">{tr`Profilga o'tish`}</Link>}>{state.error!.message}</Empty>
        ) : state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={5} />
      ) : !list.length ? (
        <Empty title={tr`Hozir ochiq nakladnoy yo'q`} />
      ) : (
        <section className="slot-group" aria-labelledby="supplies-title">
          <h2 id="supplies-title">{tr`Nakladnoylaringiz`} <span>{num(list.length)}</span></h2>
          <ul role="list">
            {list.map((s) => (
              <Row key={s.id} s={s} shop={shops.length > 1 ? shops.find((x) => x.id === s.shopId)?.name : undefined} photos={s.lines && <Photos goods={goodsOf(products.data?.products ?? [], s.lines)} max={3} />} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Sahifaning asosiy ishi: ro'yxat uzun bo'lsa ham birinchi shu ko'rinadi. Son keyingi sahifadagi bilan bir xil (tanlangan do'kon va muddat). */
function Make({ products }: { products: ProductWithStock[] }) {
  const { allShops, shop, shops } = useShop();
  const need = useMemo(() => {
    const cover = savedCover();
    const mine = products.filter((p) => allShops || p.shopId === shop?.id);
    return needText(buildPlan(mine, { ...DEFAULT_PLAN, cover }).rows, cover);
  }, [products, allShops, shop?.id]);
  return (
    <section className="make sb-night" aria-labelledby="make-title">
      <div className="make__text">
        <h2 id="make-title">{tr`Nakladnoyni shu yerda yarating`}</h2>
        <p>{need ? <>{shops.length > 1 && !allShops && `${shop?.name}: `}{need}</> : tr`Nimadan nechta jo'natishni tanlaysiz, nakladnoyni Uzumda biz yaratamiz.`}</p>
      </div>
      <Link to="/taminot/yangi" className="btn"><BoxMark size={28} open={false} />{tr`Nakladnoy yaratish`}</Link>
    </section>
  );
}

function Row({ s, shop, photos }: { s: Supply; shop?: string; photos: ReactNode }) {
  const active = s.search?.state === 'active';
  const ended = s.search?.state === 'timed_out';
  // Qidiruv ketayotganda eski vaqti yozilmaydi: odam qidiruv boshlanmagan deb o'ylardi.
  const slot = active ? null : s.slot;
  const day = slot && dateOf(slot[0]);
  const what = slot ? `${hours(slot)}, ${weekName(day!)}` : active ? tr`Taymslot qidirilmoqda` : s.hasTime ? tr`Vaqti tanlangan` : ended ? tr`Joy topilmadi` : tr`Vaqti tanlanmagan`;
  const when = day ? until(day) : active || (ended && !s.hasTime) ? daysText(s.search!.days) : null;
  const to = `/taminot/${s.shopId}/${s.id}`;
  const pick = !active && !s.hasTime;
  return (
    <li className="slot-row">
      <Link to={to} className="slot-row__link">
        {active ? <HuntLens small /> : <Leaf small day={day} tone={s.hasTime ? undefined : 'warn'} />}
        <span className="slot-row__text">
          <strong>{what}</strong>
          {when && <span className="slot-row__until">{when}</span>}
          <small>{[`№ ${s.number}`, s.units !== null && tr`${num(s.units)} dona`, shop].filter(Boolean).join(', ')}</small>
        </span>
        {photos}
        {!pick && <Icon name="chevron" size={20} />}
      </Link>
      {pick && <Link to={`${to}/vaqt`} state={{ search: ended } satisfies TimeState} className="btn btn--secondary slot-row__go">{ended ? tr`Davom ettirish` : tr`Vaqt tanlash`}</Link>}
    </li>
  );
}
