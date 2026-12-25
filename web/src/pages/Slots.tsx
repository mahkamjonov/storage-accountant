// Taymslotlar: vaqti hali yo'q nakladnoylar — joyi qidirilayotgani va vaqti tanlanmagani. Qator nakladnoy sahifasini ochadi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Supply } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { SupplyRow } from './supply/SupplyList.tsx';

export function SlotsPage() {
  const { allShops, shop, shops } = useShop();
  const state = useAsync(() => api.supplies(), []);
  // Rasmlar uchun; kelmasa ham ro'yxat ko'rinadi.
  const products = useAsync(() => api.products({ all: true }), []);
  const list = (state.data?.supplies ?? []).filter((s) => !s.hasTime && (allShops || s.shopId === shop?.id));
  const searching = list.filter((s) => s.search?.state === 'active');
  // Qidiruvi topmay tugaganlari tepada: ular sotuvchining qarorini kutyapti.
  const waiting = list.filter((s) => s.search?.state !== 'active').sort((a, b) => Number(b.search?.state === 'timed_out') - Number(a.search?.state === 'timed_out'));

  // Oynaga qaytilganda joy topilgan bo'lishi mumkin. Doimiy so'rov yo'q.
  const active = searching.length > 0;
  useEffect(() => {
    if (!active) return;
    const f = () => document.visibilityState === 'visible' && state.reload();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [active, state.reload]);

  const group = (id: string, title: string, rows: Supply[]) =>
    rows.length > 0 && (
      <section className="supply-list" aria-labelledby={id}>
        <h2 id={id}>{title}{tr`: ${num(rows.length)} ta`}</h2>
        <ul role="list">
          {rows.map((s) => <SupplyRow key={s.id} s={s} from="taymslot" products={products.data?.products ?? []} shop={allShops ? shops.find((x) => x.id === s.shopId)?.name : undefined} />)}
        </ul>
      </section>
    );

  return (
    <div className="page slots-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Taymslotlar`}</h1>
          <ScopePicker />
          <p className="plan-header__sub">{tr`Olib borish vaqti hali yo'q nakladnoylar. Vaqtini tanlash yoki qidiruvni o'zgartirish uchun ustiga bosing.`}</p>
        </div>
      </header>
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : list.length === 0 ? (
        <Empty title={tr`Vaqtsiz nakladnoy yo'q`} action={<Link to="/taminot" className="btn btn--secondary btn--sm">{tr`Ta'minlashlarga o'tish`}</Link>}>{tr`Taymslot qidirsangiz yoki nakladnoyni vaqtsiz yaratsangiz, shu yerda chiqadi.`}</Empty>
      ) : (
        <>
          {group('slots-search', tr`Taymslot qidirilmoqda`, searching)}
          {group('slots-none', tr`Vaqti tanlanmagan`, waiting)}
        </>
      )}
    </div>
  );
}
