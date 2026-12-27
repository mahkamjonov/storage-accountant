// Aksiya narxi: tovarni aksiyaga qo'shish yoki undagi narxni o'zgartirish. Har bir SKU o'z narxi bilan, ostida bitta sotuvdan qoladigan pul.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { PROMO_STEP, promoPriceIssue, promoSamePrice, promoStartPrice, unitMoney, type Pricing, type PromoSku } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { money, num } from '../../format.ts';
import { limitGroups, splitNames } from './model.ts';

/** Foydani hisoblash uchun: SKU → narx tarkibi (tannarx, komissiya, logistika), soliq. */
export interface Costs {
  pricing: Map<number, Pricing>;
  tax: number | null;
  /** Soliq foizi hali tanlanmagan: foyda soliqsiz. */
  noTax: boolean;
}

/** Tannarxi sotuvchiniki emas, Uzumdan olingan: foydasi taxminiy. */
export const isPromoGuess = (costs: Costs, skuId: number) => costs.pricing.get(skuId)?.costSource === 'uzum';

/** Shu narxda bitta sotuvdan qoladigani; tannarxi yoki komissiyasi noma'lum bo'lsa — null. */
export function promoProfit(costs: Costs, skuId: number, price: number): number | null {
  const p = costs.pricing.get(skuId);
  return p && p.commission !== null && price > 0 ? (unitMoney({ ...p, price }, costs.tax)?.profit ?? null) : null;
}

const CUTS = [10, 15, 20];
const down = (n: number) => Math.floor(n / PROMO_STEP) * PROMO_STEP;

export function PromoPriceDialog({
  shopId,
  sale,
  product,
  skus: given,
  costs,
  auto,
  onClose,
  onSaved,
}: {
  shopId: string;
  sale: { id: number; title: string; minPrice: number };
  product: { id: number; title: string; image: string | null };
  /** Aksiyadagi tovar SKU'lari; null — tovar endi qo'shiladi, SKU'lari Uzumdan olinadi. */
  skus: PromoSku[] | null;
  costs: Costs;
  /** Avtomatik o'tkazish yoqilganmi; `flip` bo'lsa, shu tovarniki alohida o'zgartiriladi. */
  auto: { shop: boolean; on: boolean; flip?: (on: boolean) => Promise<void> };
  onClose: () => void;
  onSaved: (skus: PromoSku[], before: PromoSku[] | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [skus, setSkus] = useState(given);
  const [prices, setPrices] = useState<Record<number, number>>(() => start(given ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [follow, setFollow] = useState(auto.on);
  const adding = given === null;
  useEffect(() => ref.current?.showModal(), []);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (given) return;
    let alive = true;
    setFailed(false);
    setError(null);
    api.promoSkus(shopId, sale.id, product.id).then(
      (r) => {
        if (!alive) return;
        setSkus(r.skus);
        setPrices(start(r.skus));
      },
      (e: unknown) => {
        if (!alive) return;
        setFailed(true);
        setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [given, shopId, sale.id, product.id, attempt]);

  /** Hamma SKU'ga yozilgan narx; SKU'lar alohida o'zgartirilsa — null. */
  const [all, setAllPrice] = useState<number | null>(null);
  const floor = (s: PromoSku) => s.min ?? sale.minPrice;
  const issue = (s: PromoSku) => promoPriceIssue(prices[s.id] ?? 0, floor(s), s.max);
  const groups = limitGroups(skus ?? []);
  const grouped = groups.length < (skus?.length ?? 0);
  const names = splitNames((skus ?? []).map((s) => s.name || num(s.id)));
  const nameOf = new Map((skus ?? []).map((s, i) => [s.id, names.own[i]!]));
  // Ekrandagi tartibda: tugma eng tepadagi xato qatorga olib boradi.
  const wrongs = groups.flat().filter((s) => issue(s) !== null);
  const capped = all && skus ? promoSamePrice(skus, all).capped : 0;
  const changed = adding || (skus ?? []).some((s) => prices[s.id] !== s.salePrice);
  const setAll = (of: (s: PromoSku) => number) => {
    setAllPrice(null);
    setPrices(Object.fromEntries((skus ?? []).map((s) => [s.id, s.max ? Math.min(of(s), down(s.max)) : of(s)])));
  };
  const setSame = (n: number) => {
    setAllPrice(n);
    setPrices(promoSamePrice(skus ?? [], n).prices);
  };
  const set = (id: number, n: number) => {
    setAllPrice(null);
    setPrices((p) => ({ ...p, [id]: Math.max(0, n) }));
  };
  const cuts = CUTS.filter((c) => skus?.some((s) => s.price && s.max && down(s.price * (1 - c / 100)) < down(s.max)));
  const hasMax = skus?.some((s) => s.max);

  async function save() {
    if (!skus) return;
    setBusy(true);
    setError(null);
    try {
      await api.putPromo(shopId, sale.id, product.id, { prices: skus.map((s) => ({ skuId: s.id, price: prices[s.id]! })), title: product.title, change: !adding });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      return;
    }
    onSaved(skus.map((s) => ({ ...s, salePrice: prices[s.id]! })), given);
  }

  async function flip() {
    const on = !follow;
    setFollow(on);
    try {
      await auto.flip!(on);
    } catch (e) {
      setFollow(!on);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** Hamma SKU'da narx bir xil bo'lsa, o'sha son; aks holda maydon bo'sh. */
  const same = all ?? (new Set(Object.values(prices)).size === 1 ? Object.values(prices)[0]! : 0);
  const one = skus?.length === 1 ? skus[0]! : null;
  return (
    <dialog ref={ref} className="dialog price promo-price" onClose={onClose} aria-labelledby="promo-price-title">
      <div className="price__head">
        <Thumb src={product.image} />
        <div>
          <h2 id="promo-price-title">{adding ? tr`Aksiyaga qo'shish` : tr`Aksiyadagi narx`}</h2>
          <p className="clamp-2">{product.title}</p>
          {names.shared && <p className="promo-price__shared">{names.shared}</p>}
        </div>
        <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
      </div>

      {!skus && !failed && <p className="promo-price__wait" role="status"><span className="spinner" />{tr`Uzum ruxsat bergan narxlar olinmoqda…`}</p>}
      {skus?.length === 0 && <p className="notice notice--error" role="alert">{tr`Uzum bu tovar uchun narx bermadi. Birozdan keyin qayta oching.`}</p>}

      {skus && skus.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !changed) return;
            // Xato SKU ro'yxat pastida bo'lishi mumkin: tugma jim turmaydi, o'sha qatorga olib boradi.
            if (wrongs.length) document.getElementById(one ? 'promo-one' : `promo-sku-${wrongs[0]!.id}`)?.focus();
            else void save();
          }}
        >
          {(hasMax || cuts.length > 0) && (
            <div className="promo-cuts" role="group" aria-label={tr`Narxni tez tanlash`}>
              {hasMax && <button type="button" className="chip" onClick={() => setAll((s) => down(s.max ?? s.price ?? 0))}>{tr`Eng yuqori narx`}</button>}
              {cuts.map((c) => (
                <button key={c} type="button" className="chip" onClick={() => setAll((s) => down((s.price ?? 0) * (1 - c / 100)))}>−{c}%</button>
              ))}
            </div>
          )}

          {!one && (
            <div className="promo-same">
              <label htmlFor="promo-same">{tr`Hamma SKU'ga bir xil narx`}</label>
              <PriceInput id="promo-same" value={same} invalid={false} placeholder={tr`Har xil`} onChange={setSame} />
              {capped > 0 && <p role="status">{tr`${num(capped)} ta SKU'da Uzum bunga ruxsat bermaydi, ularga eng yuqori narxi qo'yildi.`}</p>}
            </div>
          )}
          {one ? (
            <One s={one} price={prices[one.id] ?? 0} issue={issue(one)} min={floor(one)} profit={promoProfit(costs, one.id, prices[one.id] ?? 0)} guess={isPromoGuess(costs, one.id)} onChange={(n) => set(one.id, n)} />
          ) : (
            <ul className="promo-skus" role="list">
              {groups.map((g) => [
                grouped && limits(g[0]!) && <li key={`g${g[0]!.id}`} className="promo-skus__head">{groups.length > 1 && <b>{tr`${num(g.length)} ta SKU`}</b>}{limits(g[0]!)}</li>,
                ...g.map((s) => {
                const price = prices[s.id] ?? 0;
                const wrong = issue(s);
                return (
                  <li key={s.id} className="promo-sku">
                    <label className="promo-sku__name" htmlFor={`promo-sku-${s.id}`}>{nameOf.get(s.id)}{!grouped && <small>{limits(s)}</small>}</label>
                    <PriceInput id={`promo-sku-${s.id}`} value={price} invalid={wrong !== null} onChange={(n) => set(s.id, n)} />
                    <span className="promo-sku__note">{wrong ? <span className="is-danger">{issueText(wrong, floor(s), s.max)}</span> : <Profit n={promoProfit(costs, s.id, price)} guess={isPromoGuess(costs, s.id)} />}</span>
                  </li>
                );
                }),
              ])}
            </ul>
          )}

          {costs.noTax && skus.some((s) => promoProfit(costs, s.id, prices[s.id] ?? 0) !== null) && <p className="promo-price__tax">{tr`Soliq hali ayirilmagan.`}</p>}
          {auto.shop && (auto.flip ? (
            <div className="promo-follow">
              <span>{tr`Aksiya tugagach keyingisiga shu narx bilan avtomatik o'tsin`}</span>
              <button type="button" role="switch" className="switch" aria-checked={follow} aria-label={tr`Keyingi aksiyaga avtomatik o'tkazish`} onClick={() => void flip()}><span className="switch__thumb" /></button>
            </div>
          ) : (
            <p className="promo-follow"><Icon name="sync" size={18} /><span>{tr`Aksiya tugagach keyingisiga shu narx bilan avtomatik o'tadi.`}</span></p>
          ))}

          {!one && wrongs.length > 0 && <p className="promo-price__wrong is-danger" role="status">{tr`${num(wrongs.length)} ta SKU narxini to'g'rilang`}</p>}
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <button type="submit" className="btn btn--primary price__save" disabled={busy || !changed}>
            {busy ? tr`Uzumga yuborilmoqda…` : !adding ? (changed ? tr`Uzumda narxni o'zgartirish` : tr`Yangi narxni yozing`) : tr`Aksiyaga qo'shish`}
          </button>
        </form>
      )}
      {failed && (
        <>
          <p className="notice notice--error" role="alert">{error}</p>
          <button type="button" className="btn btn--secondary price__save" onClick={() => setAttempt((n) => n + 1)}>{tr`Qayta urinish`}</button>
        </>
      )}
    </dialog>
  );
}

const start = (skus: PromoSku[]) => Object.fromEntries(skus.map((s) => [s.id, promoStartPrice(s)]));

function limits(s: PromoSku): string {
  if (s.price && s.max) return tr`Odatda ${money(s.price)}, aksiyada ko'pi bilan ${money(s.max)}`;
  return s.price ? tr`Odatda ${money(s.price)}` : '';
}

function issueText(issue: NonNullable<ReturnType<typeof promoPriceIssue>>, min: number, max: number | null): string {
  switch (issue) {
    case 'empty':
      return tr`Narxni yozing`;
    case 'high':
      return tr`Uzum ko'pi bilan ${money(max ?? 0)} so'mga ruxsat beradi`;
    case 'low':
      return tr`Bu aksiyada narx kamida ${money(min)} so'm`;
    case 'step':
      return tr`Narx 0 bilan tugashi kerak`;
  }
}

function Profit({ n, guess }: { n: number | null; guess: boolean }) {
  if (n === null) return null;
  return <span className={guess ? 'is-guess' : n < 0 ? 'is-danger' : 'is-good'}>{n < 0 ? tr`${money(-n)} so'm zarar` : tr`Sizga ${money(n)} so'm qoladi`}{guess && `, ${tr`taxminan`}`}</span>;
}

function PriceInput({ id, value, invalid, placeholder, onChange }: { id: string; value: number; invalid: boolean; placeholder?: string; onChange: (n: number) => void }) {
  return (
    <input id={id} type="text" inputMode="numeric" autoComplete="off" placeholder={placeholder} aria-invalid={invalid || undefined} value={value ? money(value) : ''} onFocus={(e) => e.currentTarget.select()} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 9)))} />
  );
}

/** Bitta SKU: bitta katta son. */
function One({ s, price, issue, min, profit, guess, onChange }: { s: PromoSku; price: number; issue: ReturnType<typeof promoPriceIssue>; min: number; profit: number | null; guess: boolean; onChange: (n: number) => void }) {
  const step = 1000;
  return (
    <>
      <div className="price__big">
        <button type="button" className="price__step" aria-label={tr`1 000 so'm kamaytirish`} onClick={() => onChange(price - step)}><Icon name="minus" size={24} /></button>
        <label htmlFor="promo-one">
          <span className="sr-only">{tr`Aksiyadagi narx, so'm`}</span>
          <PriceInput id="promo-one" value={price} invalid={issue !== null} onChange={onChange} />
        </label>
        <button type="button" className="price__step" aria-label={tr`1 000 so'm ko'paytirish`} onClick={() => onChange(price + step)}><Icon name="plus" size={24} /></button>
      </div>
      <p className={`price__why${issue ? ' is-danger' : ''}`} aria-live="polite">{issue ? issueText(issue, min, s.max) : limits(s)}</p>
      {profit !== null && (
        <div className={`price__result ${guess ? 'is-guess' : profit < 0 ? 'is-danger' : 'is-good'}`} aria-live="polite">
          <span>{profit < 0 ? tr`Har sotuvda yo'qotasiz` : tr`Har sotuvdan sizga qoladi`}{guess && `, ${tr`taxminan`}`}</span>
          <strong>{tr`${money(Math.abs(profit))} so'm`}</strong>
        </div>
      )}
    </>
  );
}
