// Bitta aksiya: undagi tovarlar (narxini o'zgartirish, olib tashlash) va unga qo'shsa bo'ladiganlari.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Promo, PromoItem, PromoProduct, PromoSale, PromoSku } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../../components/ui.tsx';
import { money, num } from '../../format.ts';
import { normalizeSearch } from '../../hooks.ts';
import { AutoSwitch } from './AutoPanel.tsx';
import { useTariff } from '../../tariff.tsx';
import { Cover } from './Cover.tsx';
import { cutGroups, period } from './model.ts';
import { isPromoGuess, PromoPriceDialog, promoProfit, type Costs } from './PriceDialog.tsx';

const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));
/** Shundan ko'p bo'lsa, aksiyadagi tovarlar ichidan qidiriladi. */
const SEARCH_FROM = 9;

/** Narx yaxlitlanmaydi: "76 560–78 320". */
const range = (list: number[]) => [...new Set([Math.min(...list), Math.max(...list)])].map(money).join('–');

export function SalePanel({
  shopId,
  sale,
  data,
  onData,
  tracked,
  enabled,
  next,
  costs,
  onEnable,
  onAuto,
  onBack,
}: {
  shopId: string;
  sale: Promo;
  /** Aksiyadagi tovarlar; hali olinmagan bo'lsa — undefined. */
  data: PromoSale | undefined;
  onData: (d: PromoSale) => void;
  tracked: Map<number, PromoProduct>;
  enabled: boolean;
  /** Bu aksiya tugagach tovar o'tadigan aksiya nomi. */
  next: string | null;
  costs: Costs;
  onEnable: () => void;
  onAuto: (productId: number, on: boolean) => Promise<void>;
  /** Telefonda aksiyalar ro'yxatiga qaytish. */
  onBack: (() => void) | null;
}) {
  const closed = useTariff().data?.tariff?.promos === false;
  const toast = useToast();
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<'in' | 'fit' | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ item: PromoItem; skus: PromoSku[] | null } | null>(null);
  const [removing, setRemoving] = useState<PromoItem | null>(null);
  const latest = useRef(data);
  latest.current = data;

  const missing = !data;
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    setError(null);
    api.promoSale(shopId, sale.id).then((d) => alive && onData(d), (e: unknown) => alive && setError(asError(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, shopId, sale.id, attempt]);

  const change = (of: (list: PromoItem[]) => PromoItem[]) => latest.current && onData({ ...latest.current, products: of(latest.current.products) });
  const joined = data?.products ?? [];
  const shown = tab ?? (data && joined.length === 0 ? 'fit' : 'in');
  const q = normalizeSearch(query);
  const rows = q ? joined.filter((p) => normalizeSearch(p.title).includes(q)) : joined;
  const locked = data ? !data.editable : true;
  const full = data?.maxProducts != null && joined.length >= data.maxProducts;

  function saved(item: PromoItem, skus: PromoSku[], before: PromoSku[] | null) {
    setEditing(null);
    if (before) {
      change((l) => l.map((p) => (p.id === item.id ? { ...p, skus } : p)));
      const old = before.flatMap((s) => (s.salePrice ? [{ skuId: s.id, price: s.salePrice }] : []));
      toast.show({
        tone: 'ok',
        message: tr`Aksiyadagi narx Uzumda o'zgardi`,
        ...(old.length === before.length && {
          action: {
            label: tr`Qaytarish`,
            run: async () => {
              await api.putPromo(shopId, sale.id, item.id, { prices: old, title: item.title, change: true });
              change((l) => l.map((p) => (p.id === item.id ? { ...p, skus: before } : p)));
              return tr`Avvalgi narx qaytarildi`;
            },
          },
        }),
      });
    } else {
      change((l) => [{ ...item, skus }, ...l.filter((p) => p.id !== item.id)]);
      toast.show({ tone: 'ok', message: tr`Tovar «${sale.title}» aksiyasiga qo'shildi` });
    }
  }

  return (
    <section className="promo-sale" aria-labelledby="promo-sale-title">
      <header className="promo-sale__head">
        {onBack && <button type="button" className="icon-btn" onClick={onBack} aria-label={tr`Aksiyalar ro'yxatiga qaytish`}><Icon name="back" size={22} /></button>}
        <Cover src={sale.image} large />
        <div>
          <h2 id="promo-sale-title">{sale.title}</h2>
          <p>{period(sale)}</p>
          {enabled && (
            <p className="promo-hint"><Icon name="sync" size={16} /><span>{next ? tr`Tugagach «${next}» aksiyasiga avtomatik qo'shiladi` : sale.series ? tr`Keyingi davrasi e'lon qilingach, avtomatik qo'shiladi` : tr`Tugagach keyingi mos aksiyaga avtomatik qo'shiladi`}</span></p>
          )}
        </div>
      </header>

      {!enabled && onBack && sale.involved > 0 && (
        <div className={`promo-offer promo-offer--line sb-night${closed ? ' lit' : ''}`}>
          <p>{tr`Tugagach keyingisiga avtomatik qo'shilsin`}</p>
          {closed ? <Link className="btn promo-offer__on lit__go" to="/obuna">{tr`Obunalar`}</Link> : <button type="button" className="btn promo-offer__on" aria-label={tr`Avtomatik qo'shishni yoqish`} onClick={onEnable}>{tr`Yoqish`}</button>}
        </div>
      )}

      <div className="promo-tabs" role="group" aria-label={tr`Tovarlar`}>
        <button type="button" aria-pressed={shown === 'in'} onClick={() => setTab('in')}>{tr`Aksiyada`}<span>{num(data ? joined.length : sale.involved)}</span></button>
        <button type="button" aria-pressed={shown === 'fit'} onClick={() => setTab('fit')}>{tr`Qo'shish mumkin`}<span>{num(sale.suitable)}</span></button>
      </div>

      {data && !data.editable && <p className="notice">{tr`Uzum hozir bu aksiyani yangilayapti, tovarlarni vaqtincha o'zgartirib bo'lmaydi.`}</p>}
      {full && shown === 'fit' && <p className="notice">{tr`Bu aksiyaga do'kondan ko'pi bilan ${num(data!.maxProducts!)} ta tovar qo'shiladi, joy qolmadi.`}</p>}

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <SkeletonList rows={4} />
      ) : shown === 'fit' ? (
        <Suitable shopId={shopId} saleId={sale.id} hidden={joined} costs={costs} locked={locked || full} onAdd={(item) => setEditing({ item, skus: null })} />
      ) : joined.length === 0 ? (
        <Empty title={tr`Bu aksiyada tovaringiz yo'q`} action={sale.suitable > 0 ? <button type="button" className="btn btn--secondary" onClick={() => setTab('fit')}>{tr`Tovar qo'shish`}</button> : undefined}>
          {sale.suitable > 0 ? tr`Uzum ${num(sale.suitable)} ta tovaringizni mos deb topgan.` : tr`Uzum hozircha mos tovaringizni topmagan.`}
        </Empty>
      ) : (
        <>
          {joined.length >= SEARCH_FROM && <SearchInput value={query} onChange={setQuery} placeholder={tr`Aksiyadagi tovarni qidirish`} />}
          <ProfitNote skus={joined.flatMap((p) => p.skus)} costs={costs} />
          <ul className="panel promo-list" role="list">
            {rows.map((p) => <JoinedRow key={p.id} p={p} costs={costs} auto={enabled && tracked.has(p.id) ? tracked.get(p.id)!.auto : null} onAuto={(on) => onAuto(p.id, on)} locked={locked} onPrice={() => setEditing({ item: p, skus: p.skus })} onRemove={() => setRemoving(p)} />)}
            {rows.length === 0 && <li className="promo-none">{tr`Bunday tovar topilmadi`}</li>}
          </ul>
        </>
      )}

      {editing && (
        <PromoPriceDialog
          shopId={shopId}
          sale={{ id: sale.id, title: sale.title, minPrice: data?.minPrice ?? 0 }}
          product={editing.item}
          skus={editing.skus}
          costs={costs}
          auto={{ shop: enabled, on: tracked.get(editing.item.id)?.auto !== false, ...(editing.skus && tracked.has(editing.item.id) && { flip: (on: boolean) => onAuto(editing.item.id, on) }) }}
          onClose={() => setEditing(null)}
          onSaved={(skus, before) => saved(editing.item, skus, before)}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title={tr`Tovar aksiyadan olib tashlansinmi?`}
        confirmLabel={tr`Olib tashlash`}
        danger
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          const item = removing!;
          await api.removePromo(shopId, sale.id, item.id);
          setRemoving(null);
          change((l) => l.filter((p) => p.id !== item.id));
          toast.show({ tone: 'ok', message: tr`Tovar aksiyadan olib tashlandi` });
        }}
      >
        <p>{tr`«${removing?.title ?? ''}» Uzumda yana odatdagi narxida sotiladi va keyingi aksiyaga avtomatik o'tmaydi.`}</p>
        <p>{tr`Keyin yana qo'shsangiz bo'ladi, agar Uzum tovarni mos deb topsa.`}</p>
      </ConfirmDialog>
    </section>
  );
}

/** Foyda to'liq bo'lmasa, sababi bir marta, tuzatadigan joyi bilan. */
function ProfitNote({ skus, costs }: { skus: PromoSku[]; costs: Costs }) {
  const known = skus.filter((s) => promoProfit(costs, s.id, s.salePrice ?? 0) !== null);
  const guess = known.some((s) => isPromoGuess(costs, s.id));
  if (!known.length || (!costs.noTax && !guess)) return null;
  return (
    <div className="promo-note">
      {costs.noTax && <p>{tr`Soliq hali ayirilmagan.`} <Link className="text-link" to="/narx">{tr`Soliq foizini tanlash`}</Link></p>}
      {guess && <p>{tr`Sariq: tannarx Uzumdan olingan, foyda taxminiy.`} <Link className="text-link" to="/narx" state={{ group: 'guess' }}>{tr`Tannarxni tekshirish`}</Link></p>}
    </div>
  );
}

const minus = (cut: number) => (cut ? `−${cut}%` : '0%');

function JoinedRow({ p, costs, auto, onAuto, locked, onPrice, onRemove }: { p: PromoItem; costs: Costs; /** Keyingisiga avtomatik qo'shiladimi; null — do'konda yoqilmagan yoki bot hali ko'rmagan. */ auto: boolean | null; onAuto: (on: boolean) => Promise<void>; locked: boolean; onPrice: () => void; onRemove: () => void }) {
  const sales = p.skus.flatMap((s) => (s.salePrice ? [s.salePrice] : []));
  const usual = p.skus.flatMap((s) => (s.price ? [s.price] : []));
  const cuts = cutGroups(p.skus);
  const [low, high] = [cuts[0], cuts.at(-1)];
  const profits = p.skus.map((s) => promoProfit(costs, s.id, s.salePrice ?? 0));
  const worst = profits.length && profits.every((n) => n !== null) ? Math.min(...(profits as number[])) : null;
  const same = new Set(profits).size === 1;
  const guess = p.skus.some((s) => isPromoGuess(costs, s.id));
  return (
    <li className="promo-row">
      <Thumb src={p.image} />
      <span className="promo-row__name">
        <span className="clamp-2">{p.title}</span>
        {p.skus.length > 1 && <small>{tr`${num(p.skus.length)} ta SKU`}</small>}
      </span>
      <span className="promo-row__price">
        {sales.length > 0 ? <strong>{tr`${range(sales)} so'm`}</strong> : <span>{tr`Narxi noma'lum`}</span>}
        {low && high && high.cut > 0 && (
          <span className="promo-row__old">
            {low === high ? <><s>{range(usual)}</s><b>{minus(high.cut)}</b></> : cuts.length === 2 ? tr`${num(low.count)} ta SKU ${minus(low.cut)}, ${num(high.count)} tasi ${minus(high.cut)}` : tr`SKU'ga qarab ${minus(low.cut)} dan ${minus(high.cut)} gacha`}
          </span>
        )}
        {worst !== null && <small className={guess ? 'is-guess' : worst < 0 ? 'is-danger' : 'is-good'}>{worst < 0 ? tr`Har sotuvda ${money(-worst)} so'm zarar` : same ? tr`Sizga ${money(worst)} so'm qoladi` : tr`Sizga kamida ${money(worst)} so'm qoladi`}{guess && `, ${tr`taxminan`}`}</small>}
      </span>
      <span className="promo-row__acts">
        <button type="button" className="btn btn--secondary btn--sm" disabled={locked || p.skus.length === 0} onClick={onPrice}><Icon name="edit" size={16} />{tr`Narx`}</button>
        <button type="button" className="btn btn--secondary btn--sm promo-row__out" disabled={locked} aria-label={tr`${p.title}: aksiyadan olib tashlash`} onClick={onRemove}><Icon name="trash" size={16} />{tr`Olib tashlash`}</button>
        {auto !== null && <span className="promo-row__auto"><AutoSwitch on={auto} title={p.title} onAuto={onAuto} />{tr`Avtomatik`}</span>}
      </span>
    </li>
  );
}

/** Uzum mos deb topgan tovarlar: sahifalab, qidiruv Uzumning o'zida. */
function Suitable({ shopId, saleId, hidden, costs, locked, onAdd }: { shopId: string; saleId: number; hidden: PromoItem[]; costs: Costs; locked: boolean; onAdd: (p: PromoItem) => void }) {
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [list, setList] = useState<{ q: string; page: number; items: PromoItem[]; more: boolean } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), query ? 400 : 0);
    return () => clearTimeout(t);
  }, [query]);

  async function load(page: number) {
    const mine = ++turn.current;
    setBusy(true);
    setError(null);
    try {
      const r = await api.promoSale(shopId, saleId, { suitable: true, page, q });
      if (mine !== turn.current) return;
      setList((l) => ({ q, page, more: r.more, items: page && l ? [...l.items, ...r.products.filter((p) => !l.items.some((x) => x.id === p.id))] : r.products }));
    } catch (e) {
      if (mine === turn.current) setError(asError(e));
    }
    if (mine === turn.current) setBusy(false);
  }
  useEffect(() => {
    void load(0);
    return () => {
      turn.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, saleId, q]);

  const gone = new Set(hidden.map((p) => p.id));
  const items = list?.items.filter((p) => !gone.has(p.id)) ?? [];
  return (
    <>
      {(items.length > 0 || q || query) && <SearchInput value={query} onChange={setQuery} placeholder={tr`Qo'shiladigan tovarni qidirish`} />}
      {error ? (
        <ErrorBox error={error} onRetry={() => void load(0)} />
      ) : !list ? (
        <SkeletonList rows={4} />
      ) : items.length === 0 && !list.more ? (
        <Empty title={list.q ? tr`Bunday tovar topilmadi` : tr`Qo'shsa bo'ladigan tovar yo'q`}>{list.q ? tr`Uzum bu aksiyaga mos deb topgan tovarlar orasida yo'q.` : tr`Uzum bu aksiyaga boshqa mos tovaringizni topmagan.`}</Empty>
      ) : (
        <ul className={`panel promo-list${busy ? ' is-busy' : ''}`} role="list" aria-busy={busy}>
          {items.map((p) => (
            <li key={p.id} className="promo-row is-fit">
              <Thumb src={p.image} />
              <span className="promo-row__name"><span className="clamp-2">{p.title}</span></span>
              <button type="button" className="btn btn--secondary btn--sm" disabled={locked} aria-label={tr`${p.title}: aksiyaga qo'shish`} onClick={() => onAdd(p)}><Icon name="plus" size={16} />{tr`Qo'shish`}</button>
            </li>
          ))}
          {list.more && <li><button type="button" className="promo-more" disabled={busy} onClick={() => void load(list.page + 1)}>{busy ? tr`Yuklanmoqda…` : tr`Yana ko'rsatish`}</button></li>}
        </ul>
      )}
    </>
  );
}
