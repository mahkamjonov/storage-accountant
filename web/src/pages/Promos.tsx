// Aksiyalar: aksiyani tanlab, undagi tovarlarni qo'shish, olib tashlash va narxini o'zgartirish.
// Tepada: aksiya tugagach tovarlar keyingisiga avtomatik qo'shilishi (promos/AutoPanel.tsx).
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { type Pricing, type Promo, type PromoSale, type ShopPromos } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync, useMediaQuery } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { AutoPanel } from './promos/AutoPanel.tsx';
import { Cover } from './promos/Cover.tsx';
import { leaving, nextSale, period, splitSales } from './promos/model.ts';
import { type Costs } from './promos/PriceDialog.tsx';
import { SalePanel } from './promos/SalePanel.tsx';
import { AccessDialog } from './supply/AccessDialog.tsx';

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
    return { pricing, tax: tax.rate, noTax: tax.loaded && !tax.error && tax.rate === null };
  }, [stock.data, tax.rate, tax.loaded, tax.error]);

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
  const [params, setParams] = useSearchParams();
  const [asking, setAsking] = useState(false);
  const [access, setAccess] = useState(false);
  /** Ochilgan aksiyalar: qayta bosilganda darrov ko'rinadi. */
  const [cache, setCache] = useState<Record<number, PromoSale>>({});

  // Ochilgan aksiyada aniq son bor: Uzumning o'z sanog'i kechikadi. Qo'shilgani "qo'shish mumkin"dan chiqadi, olib tashlangani qaytadi.
  const sales = useMemo(() => s.sales.map((x) => {
    const involved = cache[x.id]?.products.length ?? x.involved;
    return { ...x, involved, suitable: Math.max(0, x.suitable + x.involved - involved) };
  }), [s.sales, cache]);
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

  // To'q blokdagi rasmlar: chiqadigan tovarlar. Odatda ochiq turgan aksiyaning o'zi; boshqasi ochilgan bo'lsa, alohida olinadi.
  const soon = useMemo(() => (s.enabled ? null : leaving(sales)), [s.enabled, sales]);
  const leavers = soon?.sales.every((id) => cache[id]) ? soon.sales.flatMap((id) => cache[id]!.products) : null;
  const absent = wide ? soon?.sales.find((id) => !cache[id] && id !== picked?.id) : undefined;
  useEffect(() => {
    if (absent === undefined) return;
    let alive = true;
    // Olinmasa, rasm o'rni bo'sh turadi: matn va tugma baribir ishlaydi.
    api.promoSale(s.shopId, absent).then((d) => alive && setCache((c) => ({ ...c, [absent]: d })), () => undefined);
    return () => {
      alive = false;
    };
  }, [absent, s.shopId]);

  async function setAuto(productId: number, on: boolean) {
    await api.setPromoProduct(s.shopId, productId, on);
    onChange();
  }

  if (!s.connected)
    return (
      <>
        <Empty title={tr`«${name}» aksiyalarini boshqarish uchun ruxsat kerak`} action={<button type="button" className="btn btn--primary" onClick={() => setAccess(true)}>{tr`Ruxsat berish`}</button>}>
          {tr`Sellerbox bu do'konda hali xodim emas. Bir marta qo'shsangiz, tovarlarni aksiyaga shu yerdan qo'shasiz.`}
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
          {tr`Uzum aksiyalarni ochishga ruxsat bermadi. Uzum kabinetida `}<a href="https://seller.uzum.uz/seller/employees" target="_blank" rel="noopener noreferrer">{tr`«Xodimlar»`}</a>{tr` bo'limida Sellerbox raqamining rolini «Menejer»ga o'zgartiring.`}
        </p>
      )}
      {s.problem === 'unavailable' && <p className="notice notice--error" role="alert">{tr`Uzumdan aksiyalar hozir olinmadi. Birozdan keyin sahifani yangilang.`}</p>}

      <AutoPanel
        s={s}
        name={name}
        joined={joined}
        soon={soon}
        items={leavers}
        all={all}
        costs={costs}
        asking={asking}
        onAsk={setAsking}
        onChange={onChange}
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
              onBack={wide ? null : () => open(null)}
            />
          )}
        </div>
      ))}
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
            <button type="button" className={`promo-pick${x.involved || x.suitable ? '' : ' is-none'}`} aria-current={x.id === picked || undefined} onClick={() => onPick(x.id)}>
              <Cover src={x.image} />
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
