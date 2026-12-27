// Taymslotlar: tepada topilgani va qidirilayotganlari, ostida vaqti tanlanmagan va vaqti tayyor nakladnoylar. Qator nakladnoy sahifasini ochadi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Supply } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { justFound, useSearches, useShopCounts } from '../searches.tsx';
import { useShop } from '../shop.tsx';
import { goodsOf, Leaf, Photos } from './supply/bits.tsx';
import { clock, dateOf, daysText, dayText, hours, until, weekName } from './supply/dates.ts';
import { Checked, HuntLens } from './supply/Hunt.tsx';
import type { TimeState } from './supply/Time.tsx';

export function SlotsPage() {
  const { allShops, setAllShops, select, shop, shops } = useShop();
  const state = useAsync(() => api.supplies(), []);
  // Rasmlar uchun; kelmasa ham ro'yxat ko'rinadi.
  const products = useAsync(() => api.products({ all: true }), []);
  const { data: live, fresh, markSeen } = useSearches();
  const all = state.data?.supplies ?? [];
  const list = all.filter((s) => allShops || s.shopId === shop?.id);
  const active = (s: Supply) => s.search?.state === 'active';
  const ended = (s: Supply) => s.search?.state === 'timed_out';
  const searching = list.filter(active);
  // Qidiruvi topmay tugaganlari tepada: ular sotuvchining qarorini kutyapti.
  const waiting = list.filter((s) => !active(s) && !s.hasTime).sort((a, b) => Number(ended(b)) - Number(ended(a)));
  // Yangi topilgani tepada, alohida guruhda turadi; ko'rib chiqilgach "Vaqti tayyor"ga o'tadi.
  const found = list.filter((s) => !active(s) && fresh.has(s.id) && justFound(live, s));
  const ready = list.filter((s) => !active(s) && s.hasTime && !found.includes(s)).sort((a, b) => (a.slot?.[0] ?? 0) - (b.slot?.[0] ?? 0));

  // Bot qidiruvni tugatgan (joy topilgan yoki muddati chiqqan), ro'yxat esa eski: qayta o'qiladi.
  const stale = Boolean(live) && all.some((s) => active(s) && !live!.active.some((a) => a.id === s.id));
  const { reload } = state;
  useEffect(() => {
    if (stale) reload();
  }, [stale, live, reload]);
  const scope = allShops ? null : (shop?.id ?? null);
  /** Ro'yxati chindan ekranga chiqqan do'kon(lar). Do'kon almashganda ro'yxat bir lahza bo'sh turadi, oldingisi esda qoladi. */
  const shown = useRef(new Set<string | null>());
  if (state.data && live) shown.current.add(scope);
  // Sahifadan chiqilganda topilganlari ko'rilgan hisoblanadi: menyudagi yashil son o'chadi.
  // Ro'yxat chiqib ulgurmagan bo'lsa, hisoblanmaydi.
  useEffect(() => {
    const leave = () => shown.current.delete(scope) && markSeen(scope);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [markSeen, scope]);

  // Menyudagi son hamma do'konniki: shu yerda ko'rinmayotgani qaysi do'konda ekani aytiladi.
  const counts = useShopCounts();
  const elsewhere = allShops ? [] : shops.filter((s) => s.id !== shop?.id && counts.has(s.id)).map((s) => ({ ...counts.get(s.id)!, id: s.id, name: s.name }));

  const to = (s: Supply) => `/taminot/${s.shopId}/${s.id}`;
  const about = (s: Supply) => [`№ ${s.number}`, s.units !== null && tr`${num(s.units)} dona`, allShops && shops.find((x) => x.id === s.shopId)?.name].filter(Boolean).join(', ');
  const photos = (s: Supply) => s.lines && <Photos goods={goodsOf(products.data?.products ?? [], s.lines)} max={3} />;
  const row = (s: Supply, leaf: ReactNode, title: string, note?: ReactNode, action?: ReactNode) => (
    <li key={s.id} className="slot-row">
      <Link to={to(s)} state={{ from: 'taymslot' }} className="slot-row__link">
        {leaf}
        <span className="slot-row__text"><strong>{title}</strong>{note}<small>{about(s)}</small></span>
        {photos(s)}
        {!action && <Icon name="chevron" size={20} />}
      </Link>
      {action}
    </li>
  );
  const hunt = (s: Supply, box: ReactNode, title: string, live: ReactNode, till?: string | null) => (
    <li key={s.id} className="slot-row is-hunt">
      <Link to={to(s)} state={{ from: 'taymslot' }} className="slot-row__link">
        {box}
        <span className="slot-row__text"><strong>{title}</strong>{live}<small>{about(s)}</small>{till && <small>{till}</small>}</span>
        {photos(s)}
        <Icon name="chevron" size={20} />
      </Link>
    </li>
  );
  const group = (id: string, title: string, rows: ReactNode[], note?: string) =>
    rows.length > 0 && (
      <section className="slot-group" aria-labelledby={id}>
        <h2 id={id}>{title} <span>{num(rows.length)}</span></h2>
        {note && <p>{note}</p>}
        <ul role="list">{rows}</ul>
      </section>
    );

  return (
    <div className="page slots-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Taymslotlar`}</h1>
          <ScopePicker />
        </div>
      </header>
      {elsewhere.length > 0 && (
        <ul className="slot-elsewhere" role="list">
          {elsewhere.slice(0, 3).map((s) => (
            <li key={s.id}>
              <span>
                {s.active > 0 && s.found > 0
                  ? tr`${s.name} do'konida ${num(s.active)} ta qidirilmoqda, ${num(s.found)} ta topildi`
                  : s.active > 0
                    ? tr`${s.name} do'konida ham ${num(s.active)} ta qidirilmoqda`
                    : tr`${s.name} do'konida ${num(s.found)} ta topildi`}
              </span>
              <button type="button" className="text-link" aria-label={tr`${s.name}: ko'rish`} onClick={() => select(s.id)}>{tr`Ko'rish`}</button>
            </li>
          ))}
          {elsewhere.length > 3 && (
            <li>
              <span>{tr`Yana ${num(elsewhere.length - 3)} ta do'konda bor`}</span>
              <button type="button" className="text-link" onClick={() => setAllShops(true)}>{tr`Barcha do'konlarni ko'rish`}</button>
            </li>
          )}
        </ul>
      )}
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : list.length === 0 ? (
        <Empty title={tr`Hozir ochiq nakladnoy yo'q`} action={<Link to="/taminot" className="btn btn--primary">{tr`Nakladnoy yaratish`}</Link>}>{tr`Nakladnoy yaratib, olib borish kunini tanlang. O'sha kuni bo'sh vaqt bo'lmasa, taymslotni biz qidiramiz va u shu yerda ko'rinadi.`}</Empty>
      ) : (
        <>
          {group('slots-found', tr`Topildi`, found.map((s) => hunt(s, <Leaf small day={dateOf(s.slot![0])} />, tr`Joy topildi: ${dayText(dateOf(s.slot![0]))}, ${hours(s.slot!)}`, <span className="hunt-live">{tr`Vaqtni band qildik`}</span>)))}
          {group('slots-hunt', tr`Qidirilmoqda`, searching.map((s) => hunt(s, <HuntLens small />, tr`${daysText(s.search!.days)}ga joy qidiryapmiz`, <Checked id={s.id} />,
            s.search!.until ? tr`${dayText(dateOf(s.search!.until))} ${clock(s.search!.until)} gacha qidiriladi` : null)),
            tr`Joy ochilishi bilan band qilib, Telegram'da yozamiz. Sahifani yopsangiz ham qidiruv to'xtamaydi.`)}
          <div className="slot-groups">
            {group('slots-none', tr`Vaqti tanlanmagan`, waiting.map((s) => row(s, <Leaf small icon="clock" tone="warn" />, ended(s) ? tr`Joy topilmadi` : tr`Vaqtini tanlang`, null,
              <Link to={`${to(s)}/vaqt`} state={{ from: 'taymslot', search: ended(s) } satisfies TimeState} className="btn btn--secondary slot-row__go">{ended(s) ? tr`Davom ettirish` : tr`Vaqt tanlash`}</Link>)))}
            {group('slots-ready', tr`Vaqti tayyor`, ready.map((s) => {
              const day = s.slot && dateOf(s.slot[0]);
              return row(s, <Leaf small day={day} />, s.slot ? `${hours(s.slot)}, ${weekName(day!)}` : tr`Vaqti tanlangan`,
                ended(s) ? <span className="badge badge--muted">{tr`Boshqa vaqt topilmadi`}</span> : day && <span className="slot-row__until">{until(day)}</span>);
            }))}
          </div>
        </>
      )}
    </div>
  );
}
