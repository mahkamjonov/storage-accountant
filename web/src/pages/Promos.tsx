// Aksiyalar: aksiyani tanlab, undagi tovarlarni qo'shish, olib tashlash va narxini o'zgartirish.
// Tepada: aksiya tugagach tovarlar keyingisiga avtomatik o'tishi. Uni Slotbox boti har soatda bajaradi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { promoStatus, type Pricing, type Promo, type PromoProduct, type PromoSale, type ShopPromos } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { money, num, timeAgo } from '../format.ts';
import { useAsync, useMediaQuery } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { day, nextSale, period, splitSales } from './promos/model.ts';
import { PromoPriceDialog, type Costs } from './promos/PriceDialog.tsx';
import { SalePanel } from './promos/SalePanel.tsx';
import { AccessDialog } from './supply/AccessDialog.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function PromosPage() {
  const { allShops, shop, shops } = useShop();
  const [params, setParams] = useSearchParams();
  const state = useAsync(() => api.promos(), []);
  // Foyda uchun: tannarx, komissiya va logistika. Kelmasa ham sahifa ishlayveradi, faqat foyda ko'rinmaydi.
  const stock = useAsync(() => api.products({ all: allShops }), [allShops, shop?.id]);
  const tax = useTax();
  const costs = useMemo((): Costs => {
    const pricing = new Map<number, Pricing>();
    for (const p of stock.data?.products ?? []) for (const v of p.variants) if (v.uzumSkuId !== null) pricing.set(v.uzumSkuId, v.pricing);
    return { pricing, tax: tax.rate };
  }, [stock.data, tax.rate]);

  const list = (state.data?.shops ?? []).filter((s) => (allShops ? shops.some((x) => x.id === s.shopId) : s.shopId === shop?.id));
  const current = list.find((s) => s.shopId === params.get('dokon')) ?? list[0];
  const nameOf = (id: string) => shops.find((x) => x.id === id)?.name ?? '';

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

  const wide = useMediaQuery('(min-width: 960px)');
  const inSale = !wide && params.has('aksiya');
  return (
    <div className={`page promos-page${inSale ? ' is-sale' : ''}`}>
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Aksiyalar`}</h1>
          <ScopePicker />
        </div>
      </header>
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : !current ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`}>{tr`Aksiyalar Uzumdan olinadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : (
        <>
          {list.length > 1 && (
            <div className="promo-shops" role="group" aria-label={tr`Do'kon`}>
              {list.map((s) => (
                <button key={s.shopId} type="button" className="chip" aria-pressed={s === current} onClick={() => setParams({ dokon: s.shopId }, { replace: true })}>{nameOf(s.shopId)}</button>
              ))}
            </div>
          )}
          <ShopView
            key={current.shopId}
            s={current}
            name={nameOf(current.shopId)}
            phone={state.data.phone}
            costs={costs}
            wide={wide}
            onChange={() => {
              setAsked(0);
              state.reload();
            }}
          />
        </>
      )}
    </div>
  );
}

function ShopView({ s, name, phone, costs, wide, onChange }: { s: ShopPromos; name: string; phone: string | null; costs: Costs; wide: boolean; onChange: () => void }) {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [asking, setAsking] = useState(false);
  const [access, setAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Ochilgan aksiyalar: qayta bosilganda darrov ko'rinadi. */
  const [cache, setCache] = useState<Record<number, PromoSale>>({});
  /** Shu yerda qo'shilgan va olib tashlanganlar: Uzumning o'z sanog'i kechikadi. */
  const [moved, setMoved] = useState<Record<number, number>>({});

  const sales = useMemo(() => s.sales.map((x) => ({ ...x, involved: cache[x.id]?.products.length ?? x.involved, suitable: Math.max(0, x.suitable - (moved[x.id] ?? 0)) })), [s.sales, cache, moved]);
  const { live, next } = splitSales(sales);
  const all = [...live, ...next];
  const picked = all.find((x) => x.id === Number(params.get('aksiya'))) ?? (wide ? all[0] : undefined);
  const open = (id: number | null) => {
    const p = new URLSearchParams(params);
    if (id === null) p.delete('aksiya');
    else p.set('aksiya', String(id));
    setParams(p, { replace: wide });
    if (!wide) window.scrollTo(0, 0);
  };
  const tracked = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products]);

  /** Shu yerda ochilgan aksiyalardagi tovarlar: botning ro'yxati bir soatgacha eski bo'lishi mumkin. */
  const joined = useMemo(() => new Set(Object.values(cache).flatMap((c) => c.products.map((p) => p.id))), [cache]);

  async function setAuto(productId: number, on: boolean) {
    await api.setPromoProduct(s.shopId, productId, on);
    onChange();
  }

  if (!s.connected)
    return (
      <>
        <Empty title={tr`«${name}» aksiyalarini boshqarish uchun ruxsat kerak`} action={<button type="button" className="btn btn--primary" onClick={() => setAccess(true)}>{tr`Ruxsat berish`}</button>}>
          {tr`Slotbox bu do'konda hali xodim emas. Bir marta qo'shsangiz, tovarlarni aksiyaga shu yerdan qo'shasiz.`}
        </Empty>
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
      </>
    );

  return (
    <>
      {s.problem === 'forbidden' && (
        <p className="notice notice--error" role="alert">
          {tr`Uzum aksiyalarni ochishga ruxsat bermadi. Uzum kabinetida `}<a href="https://seller.uzum.uz/seller/employees" target="_blank" rel="noopener noreferrer">{tr`«Xodimlar»`}</a>{tr` bo'limida Slotbox raqamining rolini «Menejer»ga o'zgartiring.`}
        </p>
      )}
      {s.problem === 'unavailable' && <p className="notice notice--error" role="alert">{tr`Uzumdan aksiyalar hozir olinmadi. Birozdan keyin sahifani yangilang.`}</p>}

      <Auto
        s={s}
        joined={joined}
        live={live}
        all={all}
        costs={costs}
        busy={busy}
        onOn={() => setAsking(true)}
        onOff={async () => {
          setBusy(true);
          try {
            await api.savePromos(s.shopId, { on: false });
            toast.show({ tone: 'ok', message: tr`${name}: avtomatik o'tkazish o'chirildi` });
          } catch (e) {
            toast.show({ tone: 'error', message: errorText(e) });
          }
          setBusy(false);
          onChange();
        }}
        onAuto={setAuto}
        onJoined={(saleId) => {
          setCache(({ [saleId]: _, ...rest }) => rest);
          onChange();
        }}
      />

      {!s.problem && (all.length === 0 ? (
        <Empty title={tr`Hozir aksiya yo'q`}>{tr`Uzum yangi aksiya e'lon qilsa, shu yerda chiqadi.`}</Empty>
      ) : (
        <div className="promo-view">
          <nav className="promo-nav" aria-label={tr`Aksiyalar`}>
            <SaleList title={tr`Hozirgi aksiyalar`} list={live} picked={picked?.id} onPick={open} />
            <SaleList title={tr`Keyingi aksiyalar`} list={next} picked={picked?.id} onPick={open} />
          </nav>
          {picked && (
            <SalePanel
              key={picked.id}
              shopId={s.shopId}
              sale={picked}
              data={cache[picked.id]}
              onData={(d) => setCache((c) => ({ ...c, [picked.id]: d }))}
              tracked={tracked}
              enabled={s.enabled}
              next={nextSale(picked, all)?.title ?? null}
              costs={costs}
              onEnable={() => setAsking(true)}
              onAuto={setAuto}
              onCount={(d) => setMoved((m) => ({ ...m, [picked.id]: (m[picked.id] ?? 0) + d }))}
              onBack={wide ? null : () => open(null)}
            />
          )}
        </div>
      ))}

      <ConfirmDialog
        open={asking}
        title={tr`Tovarlar keyingi aksiyaga avtomatik o'tsinmi?`}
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
        <p>{tr`Uzum arzonroq narx so'rasa, tovar o'tkazilmaydi va sababi shu yerda chiqadi.`}</p>
        <p>{tr`Har o'tkazishda Telegram'ga xabar keladi. Istalgan payt o'chirasiz.`}</p>
      </ConfirmDialog>
    </>
  );
}

function SaleList({ title, list, picked, onPick }: { title: string; list: Promo[]; picked: number | undefined; onPick: (id: number) => void }) {
  if (!list.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="panel" role="list">
        {list.map((x) => (
          <li key={x.id}>
            <button type="button" className="promo-pick" aria-current={x.id === picked || undefined} onClick={() => onPick(x.id)}>
              <span className="promo-pick__text">
                <strong>{x.title}</strong>
                <span>{period(x)}</span>
                <small className={x.involved > 0 ? 'is-in' : ''}>{x.involved > 0 ? tr`${num(x.involved)} ta tovaringiz bor` : x.suitable > 0 ? tr`${num(x.suitable)} ta tovar qo'shish mumkin` : tr`Mos tovaringiz yo'q`}</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const RANK = { waiting: 0, in: 1, left: 2 };

/** "Avtomatik o'tish" bloki: nima bo'lishi haqiqiy aksiyalar va tovarlar bilan ko'rsatiladi. */
function Auto({ s, joined, live, all, costs, busy, onOn, onOff, onAuto, onJoined }: { s: ShopPromos; joined: Set<number>; live: Promo[]; all: Promo[]; costs: Costs; busy: boolean; onOn: () => void; onOff: () => void; onAuto: (id: number, on: boolean) => Promise<void>; onJoined: (saleId: number) => void }) {
  const toast = useToast();
  const [shown, setShown] = useState<'waiting' | 'moves' | null>(null);
  const [fixing, setFixing] = useState<PromoProduct | null>(null);
  const from = live.find((x) => x.involved > 0) ?? live[0];
  const to = nextSale(from, all);
  const photos = s.products.filter((p) => p.image).slice(0, 3);
  // Hozir aksiyada bo'lmaganlari: kutayotgan, o'tmagan va olib tashlanganlar.
  const waiting = s.products
    .filter((p) => p.state !== 'in' && !joined.has(p.id))
    .map((p) => ({ p, status: promoStatus(p, day, money) }))
    .sort((a, b) => Number(b.status.problem) - Number(a.status.problem) || RANK[a.p.state] - RANK[b.p.state]);
  const stuck = waiting.filter((x) => x.status.problem).length;
  const inside = s.products.filter((p) => p.state === 'in' && p.auto).length;

  return (
    <section className={`promo-auto${s.enabled ? ' is-on' : ''}`} aria-labelledby="promo-auto-title">
      <div className="promo-auto__main">
        <div className="promo-auto__text">
          <h2 id="promo-auto-title">{s.enabled ? tr`Tovarlar keyingi aksiyaga avtomatik o'tadi` : tr`Tovarlar keyingi aksiyaga avtomatik o'tishi mumkin`}</h2>
          <p>
            {!s.enabled
              ? tr`Slotbox har soatda tekshiradi va tovarlarni xuddi shu narx bilan ko'chiradi. Narx tushirilmaydi.`
              : s.checked === null
                ? tr`Tovarlar tekshirilmoqda…`
                : tr`${num(inside)} ta tovar kuzatuvda, narxi o'zgarmaydi. ${timeAgo(new Date(s.checked).toISOString())} tekshirildi.`}
          </p>
          {!s.enabled && <button type="button" className="btn btn--primary" disabled={busy} onClick={onOn}>{tr`Avtomatik o'tkazishni yoqish`}</button>}
        </div>
        {from && (
          <div className="promo-path" aria-hidden="true">
            <span className="promo-path__stop"><b>{from.title}</b><small>{tr`${day(from.finish)}gacha`}</small></span>
            <span className="promo-path__way">
              <span className="promo-path__goods">{(photos.length ? photos : [null]).map((p, i) => (p ? <img key={p.id} src={p.image!} alt="" /> : <Icon key={i} name="box" size={18} />))}</span>
              <Icon name="chevron" size={16} />
            </span>
            <span className="promo-path__stop"><b>{to?.title ?? tr`Keyingi aksiya`}</b><small>{!to ? tr`Uzum e'lon qilgach` : to.start > Date.now() ? tr`${day(to.start)}dan` : tr`${day(to.finish)}gacha`}</small></span>
          </div>
        )}
        {s.enabled && (
          <button type="button" role="switch" aria-checked aria-label={tr`Keyingi aksiyaga avtomatik o'tkazish`} className="switch" disabled={busy} onClick={onOff}><span className="switch__thumb" /></button>
        )}
      </div>

      {s.enabled && (waiting.length > 0 || s.moves.length > 0) && (
        <div className="promo-auto__more">
          {waiting.length > 0 && (
            <button type="button" className={stuck ? 'is-danger' : ''} aria-expanded={shown === 'waiting'} onClick={() => setShown(shown === 'waiting' ? null : 'waiting')}>
              {stuck ? tr`${num(stuck)} ta tovar o'tmadi` : tr`Aksiyada bo'lmagan ${num(waiting.length)} ta tovar`}<Icon name="chevron" size={16} />
            </button>
          )}
          {s.moves.length > 0 && (
            <button type="button" aria-expanded={shown === 'moves'} onClick={() => setShown(shown === 'moves' ? null : 'moves')}>{tr`Avtomatik o'tganlari`}<Icon name="chevron" size={16} /></button>
          )}
        </div>
      )}
      {s.enabled && shown === 'waiting' && (
        <ul className="promo-auto__list" role="list">
          {waiting.map(({ p, status }) => {
            const on = p.auto && p.state !== 'left';
            const sale = all.find((x) => x.id === p.tried);
            return (
              <li key={p.id} className="promo-wait">
                <Thumb src={p.image} />
                <span className="promo-row__name">
                  <span className="clamp-2">{p.title}</span>
                  <small className={status.problem ? 'is-danger' : ''}>{status.text}</small>
                </span>
                {status.problem && sale && p.reason !== 'limit' ? (
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFixing(p)}>{tr`Narx qo'yish`}</button>
                ) : (
                  <button type="button" role="switch" aria-checked={on} aria-label={tr`${p.title}: avtomatik o'tkazish`} className="switch" onClick={() => void onAuto(p.id, !on).catch((e: unknown) => toast.show({ tone: 'error', message: errorText(e) }))}><span className="switch__thumb" /></button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {s.enabled && shown === 'moves' && (
        <ul className="promo-auto__list" role="list">
          {s.moves.map((m) => (
            <li key={m.id} className="promo-wait">
              <Thumb src={s.products.find((p) => p.id === m.productId)?.image ?? null} />
              <span className="promo-row__name">
                <span className="clamp-2">{m.title}</span>
                <small>{tr`${day(m.at)}da «${m.sale}» aksiyasiga o'tdi`}</small>
              </span>
              <strong>{tr`${money(m.price)} so'm`}</strong>
            </li>
          ))}
        </ul>
      )}
      {fixing && (
        <PromoPriceDialog
          shopId={s.shopId}
          sale={{ id: fixing.tried!, title: all.find((x) => x.id === fixing.tried)?.title ?? '', minPrice: 0 }}
          product={fixing}
          skus={null}
          costs={costs}
          auto={{ shop: true, on: true }}
          onClose={() => setFixing(null)}
          onSaved={() => {
            const saleId = fixing.tried!;
            setFixing(null);
            toast.show({ tone: 'ok', message: tr`Tovar «${all.find((x) => x.id === saleId)?.title ?? ''}» aksiyasiga qo'shildi` });
            onJoined(saleId);
          }}
        />
      )}
    </section>
  );
}
