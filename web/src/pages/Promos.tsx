// Aksiyalar: aksiya tugagach tovarlar keyingisiga o'zi o'tadi. Ishni Slotbox boti har soatda bajaradi, bu yerda — yoqish va natija.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { formatDateLabel, promoStatus, todayIso, type Promo, type PromoProduct, type ShopPromos } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { money, num, timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { AccessDialog } from './supply/AccessDialog.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const day = (ms: number) => formatDateLabel(todayIso(new Date(ms))).split(',')[0]!;
const DAY = 86_400_000;
const ROWS = 8;
const SALES = 6;

export function PromosPage() {
  const { allShops, shop, shops } = useShop();
  const state = useAsync(() => api.promos(), []);
  const list = (state.data?.shops ?? []).filter((s) => (allShops ? shops.some((x) => x.id === s.shopId) : s.shopId === shop?.id));

  // Yoqilgach bot darrov tekshiradi: natija chiqquncha bir necha marta so'raymiz, doimiy so'rov yo'q.
  const [asked, setAsked] = useState(0);
  const checking = list.some((s) => s.enabled && s.checked === null && !s.problem);
  const { reload } = state;
  useEffect(() => {
    if (!checking || asked >= 5) return;
    const t = setTimeout(() => {
      setAsked((n) => n + 1);
      reload();
    }, 4000);
    return () => clearTimeout(t);
  }, [checking, asked, reload]);

  return (
    <div className="page promos-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Aksiyalar`}</h1>
          <ScopePicker />
          <p className="plan-header__sub">{tr`Aksiya tugaganda tovarlaringiz keyingisiga xuddi shu narx bilan o'zi o'tadi.`}</p>
        </div>
      </header>
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : list.length === 0 ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`}>{tr`Aksiyalar Uzumdan olinadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : (
        list.map((s) => (
          <ShopBlock
            key={s.shopId}
            s={s}
            name={shops.find((x) => x.id === s.shopId)?.name ?? ''}
            phone={state.data!.phone}
            folded={list.length > 1}
            onChange={() => {
              setAsked(0);
              state.reload();
            }}
          />
        ))
      )}
    </div>
  );
}

function ShopBlock({ s, name, phone, folded, onChange }: { s: ShopPromos; name: string; phone: string | null; /** Bir nechta do'kon: tafsiloti bosilganda ochiladi. */ folded: boolean; onChange: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [access, setAccess] = useState(false);
  const [open, setOpen] = useState(false);
  const shown = !folded || open;

  async function save(patch: { on: boolean }, message: string) {
    setBusy(true);
    try {
      await api.savePromos(s.shopId, patch);
      toast.show({ tone: 'ok', message });
    } catch (e) {
      toast.show({ tone: 'error', message: errorText(e) });
    }
    setBusy(false);
    onChange();
  }

  const stuck = s.products.filter((p) => promoStatus(p, day, money).problem).length;
  const meta = !s.connected ? tr`Slotbox bu do'konda hali xodim emas` : !s.enabled ? tr`O'zi o'tkazish o'chiq` : s.checked ? tr`Yoqilgan, ${timeAgo(new Date(s.checked).toISOString())} tekshirilgan` : tr`Yoqilgan, tovarlar tekshirilmoqda…`;

  return (
    <section className={`promo-shop${shown ? '' : ' is-folded'}`} aria-label={name}>
      <div className="panel">
        <div className="integration promo-head">
          <span className="integration__text">
            <h2 className="integration__name">{name}</h2>
            <span className="integration__meta">
              {meta}
              {folded && stuck > 0 && <span className="promo-product__status is-problem">{tr`, ${num(stuck)} ta tovar o'tmadi`}</span>}
            </span>
            {folded && s.connected && (
              <button type="button" className="text-link promo-head__more" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? tr`Yig'ish` : tr`Batafsil`}
              </button>
            )}
          </span>
          {s.connected ? (
            <button type="button" role="switch" aria-checked={s.enabled} aria-label={tr`${name}: keyingi aksiyaga o'zi o'tkazish`} className="switch" disabled={busy} onClick={() => (s.enabled ? void save({ on: false }, tr`${name}: o'zi o'tkazish o'chirildi`) : setAsking(true))}>
              <span className="switch__thumb" />
            </button>
          ) : (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setAccess(true)}>{tr`Ruxsat berish`}</button>
          )}
        </div>
        {s.problem === 'forbidden' && (
          <p className="panel__alert" role="alert">
            <span>{tr`Uzum aksiyalarni ochishga ruxsat bermadi. Uzum kabinetida `}<a href="https://seller.uzum.uz/seller/employees" target="_blank" rel="noopener noreferrer">{tr`«Xodimlar»`}</a>{tr` bo'limida Slotbox raqamining rolini «Menejer»ga o'zgartiring.`}</span>
          </p>
        )}
        {s.problem === 'unavailable' && <p className="panel__alert" role="alert"><span>{tr`Uzumdan aksiyalar hozir olinmadi. Birozdan keyin sahifani yangilang.`}</span></p>}
        {s.connected && shown && (
          <p className="promo-rule">
            <Icon name="tag" size={18} />
            <span>{tr`Narx o'zgarmaydi: har bir rang va o'lcham hozirgi aksiyadagi narxi bilan o'tadi. Uzum arzonroq narx so'rasa, tovar o'tkazilmaydi va sababi shu yerda chiqadi.`}</span>
          </p>
        )}
      </div>

      {shown && s.connected && !s.problem && <Calendar sales={s.sales} />}
      {shown && s.products.length > 0 && <Products s={s} onChange={onChange} />}
      {shown && s.moves.length > 0 && <Moves s={s} />}

      <ConfirmDialog
        open={asking}
        title={tr`Tovarlar keyingi aksiyaga o'zi o'tsinmi?`}
        confirmLabel={tr`Yoqish`}
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          await api.savePromos(s.shopId, { on: true });
          toast.show({ tone: 'ok', message: tr`${name}: yoqildi` });
          setAsking(false);
          onChange();
        }}
      >
        <p>{tr`«${name}»da aksiyadagi tovarlar aksiya tugagach keyingisiga xuddi shu narx bilan qo'shiladi. Hozir aksiyada bo'lmagan tovarlarga tegilmaydi.`}</p>
        <p>{tr`Har o'tkazishda Telegram'ga xabar keladi. Istalgan payt o'chirasiz.`}</p>
      </ConfirmDialog>
      {access && (
        <AccessDialog
          purpose="promos"
          shopId={s.shopId}
          shopName={name}
          phone={phone}
          onClose={() => setAccess(false)}
          onReady={() => {
            setAccess(false);
            onChange();
          }}
        />
      )}
    </section>
  );
}

/** Aksiyalar vaqt chizig'ida: qaysi biri tugayotgani va keyin qaysi biri boshlanishi bir qarashda. */
function Calendar({ sales }: { sales: Promo[] }) {
  const [all, setAll] = useState(false);
  const now = Date.now();
  const live = sales.filter((x) => x.finish > now);
  if (!live.length) return <Empty title={tr`Hozir aksiya yo'q`}>{tr`Uzum yangi aksiya e'lon qilsa, shu yerda chiqadi.`}</Empty>;
  const shown = all ? live : live.slice(0, SALES);
  // Bir necha oylik aksiya qolganlarini siqib qo'ymasin.
  const from = Math.max(Math.min(now, ...live.map((x) => x.start)), now - 14 * DAY);
  const to = Math.max(Math.min(Math.max(...live.map((x) => x.finish)), now + 45 * DAY), now + 7 * DAY);
  const at = (ms: number) => ((Math.min(Math.max(ms, from), to) - from) / (to - from)) * 100;
  return (
    <section className="promo-section">
      <h3 className="promo-title">{tr`Hozirgi va keyingi aksiyalar`}</h3>
      <ul className="panel promo-calendar" role="list">
        {shown.map((x) => {
          const left = at(x.start);
          return (
            <li key={x.id} className="promo-sale">
              <span className="promo-sale__name">{x.title}</span>
              <span className="promo-sale__when">{x.start > now ? tr`${day(x.start)}dan ${day(x.finish)}gacha` : tr`${day(x.finish)}gacha`}</span>
              <span className="promo-sale__count">{x.involved > 0 ? tr`${num(x.involved)} ta tovaringiz bor` : x.suitable > 0 ? tr`${num(x.suitable)} ta tovaringiz mos` : tr`Tovaringiz yo'q`}</span>
              <span className="promo-sale__track" aria-hidden="true">
                <span className={`promo-sale__bar${x.start > now ? ' is-next' : ''}`} style={{ left: `${left}%`, width: `${Math.max(at(x.finish) - left, 2)}%` }} />
                <span className="promo-sale__now" style={{ left: `${at(now)}%` }} />
              </span>
            </li>
          );
        })}
        {live.length > shown.length && (
          <li><button type="button" className="promo-more" onClick={() => setAll(true)}>{tr`Yana ${num(live.length - shown.length)} ta aksiya`}</button></li>
        )}
      </ul>
      <p className="promo-note"><span className="promo-note__now" aria-hidden="true" />{tr`Bugun`}</p>
    </section>
  );
}

const RANK = { waiting: 0, in: 1, left: 2 };

function Products({ s, onChange }: { s: ShopPromos; onChange: () => void }) {
  const [all, setAll] = useState(false);
  const rows = s.products
    .map((p) => ({ p, status: promoStatus(p, day, money) }))
    .sort((a, b) => Number(b.status.problem) - Number(a.status.problem) || RANK[a.p.state] - RANK[b.p.state] || a.p.finish - b.p.finish);
  const stuck = rows.filter((r) => r.status.problem).length;
  const shown = all ? rows : rows.slice(0, ROWS);
  return (
    <section className="promo-section">
      <h3 className="promo-title">{stuck ? tr`${num(stuck)} ta tovar o'tmadi` : tr`Kuzatilayotgan ${num(rows.length)} ta tovar`}</h3>
      <ul className="panel promo-products" role="list">
        {shown.map(({ p, status }) => <ProductRow key={p.id} shopId={s.shopId} p={p} status={status} disabled={!s.enabled} onChange={onChange} />)}
        {rows.length > shown.length && (
          <li><button type="button" className="promo-more" onClick={() => setAll(true)}>{tr`Yana ${num(rows.length - shown.length)} ta tovar`}</button></li>
        )}
      </ul>
    </section>
  );
}

function ProductRow({ shopId, p, status, disabled, onChange }: { shopId: string; p: PromoProduct; status: ReturnType<typeof promoStatus>; disabled: boolean; onChange: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // Aksiyadan olingan tovar yoqilsa, yana navbatga qo'yiladi.
  const on = p.auto && p.state !== 'left';
  async function flip() {
    setBusy(true);
    try {
      await api.setPromoProduct(shopId, p.id, !on);
    } catch (e) {
      toast.show({ tone: 'error', message: errorText(e) });
    }
    setBusy(false);
    onChange();
  }
  return (
    <li className="promo-product">
      <Thumb src={p.image} />
      <span className="promo-product__text">
        <span className="clamp-2">{p.title}</span>
        <span className={`promo-product__status${status.problem ? ' is-problem' : ''}`}>{status.text}</span>
      </span>
      <button type="button" role="switch" aria-checked={on} aria-label={tr`${p.title}: o'zi o'tkazish`} className="switch" disabled={busy || disabled} onClick={() => void flip()}>
        <span className="switch__thumb" />
      </button>
    </li>
  );
}

function Moves({ s }: { s: ShopPromos }) {
  const [all, setAll] = useState(false);
  const shown = all ? s.moves : s.moves.slice(0, 5);
  return (
    <section className="promo-section">
      <h3 className="promo-title">{tr`Slotbox o'tkazganlari`}</h3>
      <ul className="panel promo-moves" role="list">
        {shown.map((m) => (
          <li key={m.id} className="promo-move">
            <Icon name="check" size={18} />
            <span className="promo-product__text">
              <span className="clamp-2">{m.title}</span>
              <span className="promo-product__status">«{m.sale}», {day(m.at)}</span>
            </span>
            <strong>{tr`${money(m.price)} so'm`}</strong>
          </li>
        ))}
        {s.moves.length > shown.length && (
          <li><button type="button" className="promo-more" onClick={() => setAll(true)}>{tr`Yana ${num(s.moves.length - shown.length)} ta`}</button></li>
        )}
      </ul>
    </section>
  );
}
