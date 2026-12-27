// Narxni o'zgartirish: bitta SKU, bitta katta son. Surilsa yoki yozilsa, bitta sotuvdan qoladigan pul darrov o'zgaradi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { breakEvenPrice, unitMoney, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { Thumb } from '../../components/ui.tsx';
import { money, num, variantName } from '../../format.ts';

const STEP = 1000;

export function PriceDialog({ product: p, variant: v, variants, taxRate, onClose }: { product: ProductWithStock; variant: VariantWithStock; variants: VariantWithStock[]; taxRate: number | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const old = v.pricing.price!;
  const [price, setPrice] = useState(old);
  const [every, setEvery] = useState(false);
  const [strike, setStrike] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  const now = unitMoney(v.pricing, taxRate);
  const m = unitMoney({ ...v.pricing, price }, taxRate);
  const even = breakEvenPrice(v.pricing, taxRate);
  const open = variants.filter((x) => x.pricing.priceSource === 'uzum');
  const [error, setError] = useState<string | null>(null);
  const targets = every ? open : [v];
  const min = Math.floor(Math.min(even ? even * 0.75 : old * 0.6, old * 0.7) / STEP) * STEP;
  const max = Math.ceil((old * 1.4) / STEP) * STEP;
  const at = (n: number) => `${Math.max(0, Math.min(100, ((n - min) / (max - min)) * 100))}%`;
  // Ikki belgi yaqin tursa, yozuvlari ikki tomonga suriladi.
  const near = even !== null && Math.abs(even - old) < (max - min) * 0.27;
  const shift = (left: boolean) => (near ? (left ? 'translateX(calc(-100% - 5px))' : 'translateX(5px)') : undefined);
  const { commission, logistics } = v.pricing;
  /** Noma'lum haq 0 deb olingan: sizga qoladigani aslida kamroq. */
  const unknown = commission === null ? tr`Uzum komissiyasi va logistika hali noma'lum, ular ayirilmagan.` : logistics === null ? tr`Logistika haqi hali noma'lum, u ayirilmagan. Birinchi sotuvdan keyin aniq bo'ladi.` : null;
  const diff = m && now ? m.profit - now.profit : 0;
  const move = (n: number) => setPrice(Math.max(0, n));

  async function save() {
    setBusy(true);
    setError(null);
    const before = targets.map((x) => ({ variantId: x.id, price: x.pricing.price! }));
    try {
      await api.setUzumPrices(targets.map((x) => ({ variantId: x.id, price, ...(strike && price < x.pricing.price! ? { strikeFrom: x.pricing.price! } : {}) })));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      return;
    }
    onClose();
    toast.show({
      tone: 'ok',
      message: targets.length > 1 ? tr`${num(targets.length)} ta SKU narxi Uzumda ${money(price)} so'm bo'ldi` : tr`Uzumdagi narx endi ${money(price)} so'm`,
      action: { label: tr`Qaytarish`, run: async () => { await api.setUzumPrices(before); return tr`Avvalgi narx qaytarildi`; } },
    });
  }

  return (
    <dialog ref={ref} className="dialog price" onClose={onClose} aria-labelledby="price-title">
      <div className="price__head">
        <Thumb src={v.image} />
        <div>
          <h2 id="price-title">{variants.length > 1 ? variantName(v) : p.name}</h2>
          {variants.length > 1 && <p className="clamp-2">{p.name}</p>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
      </div>

        <form onSubmit={(e) => { e.preventDefault(); if (price !== old && price >= STEP) void save(); }}>
          <div className="price__big">
            <button type="button" className="price__step" aria-label={tr`1 000 so'm kamaytirish`} onClick={() => move(price - STEP)}><Icon name="minus" size={24} /></button>
            <label>
              <span className="sr-only">{tr`Yangi narx, so'm`}</span>
              <input type="text" inputMode="numeric" autoComplete="off" value={price ? money(price) : ''} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setPrice(Number(e.target.value.replace(/\D/g, '').slice(0, 8)))} />
            </label>
            <button type="button" className="price__step" aria-label={tr`1 000 so'm ko'paytirish`} onClick={() => move(price + STEP)}><Icon name="plus" size={24} /></button>
          </div>

          <div className="price__scale" style={{ '--even': even ? at(even) : '0%', '--old': at(old) } as React.CSSProperties}>
            <input type="range" min={min} max={max} step={STEP} value={Math.max(min, Math.min(max, price))} aria-label={tr`Narxni surib tanlash`} onChange={(e) => setPrice(Number(e.target.value))} />
            <div className="price__marks">
              {even !== null && <button type="button" style={{ left: 'var(--even)', transform: shift(even <= old) }} onClick={() => setPrice(even)}><b>{money(even)}</b>{tr`zararsiz`}</button>}
              <button type="button" style={{ left: 'var(--old)', transform: shift(even !== null && old < even) }} onClick={() => setPrice(old)}><b>{money(old)}</b>{tr`hozirgi`}</button>
            </div>
          </div>

          {m && (
            <div className={`price__result ${v.pricing.costSource === 'uzum' ? 'is-guess' : m.profit < 0 ? 'is-danger' : 'is-good'}`} aria-live="polite">
              <span>{m.profit < 0 ? tr`Har sotuvda yo'qotasiz` : tr`Har sotuvdan sizga qoladi`}</span>
              <strong>{tr`${money(Math.abs(m.profit))} so'm`}</strong>
              <small>{diff === 0 ? tr`Hozirgi narxda` : diff > 0 ? tr`Hozirgidan ${money(diff)} so'm ko'p` : tr`Hozirgidan ${money(-diff)} so'm kam`}</small>
            </div>
          )}
          {m && (
            <p className="price__why">{tr`Uzum oladi ${money(m.commission + m.logistics)}, tannarx ${money(m.cost)}`}{v.pricing.costSource === 'uzum' && tr` (Uzumdan, tekshiring)`}{m.tax > 0 && <>{tr`, soliq ${money(m.tax)}`}</>}.
              {unknown && <><br />{unknown}</>}
            </p>
          )}

          <div className="price__opts">
            {open.length > 1 && (
              <label><input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} /><span>{open.length === variants.length ? tr`Shu mahsulotning hamma ${num(open.length)} ta SKU'siga ham` : tr`Shu mahsulotning yana ${num(open.length - 1)} ta SKU'siga ham`}</span></label>
            )}
            {price < old && price > 0 && (
              <label><input type="checkbox" checked={strike} onChange={(e) => setStrike(e.target.checked)} /><span>{tr`Xaridorga chegirma bo'lib ko'rinsin`}<small><s>{money(old)}</s>{tr` ${money(price)} so'm`}</small></span></label>
            )}
          </div>

          {error && <p ref={(el) => el?.parentElement?.lastElementChild?.scrollIntoView({ block: 'end' })} className="notice notice--error" role="alert">{error}</p>}
          <button type="submit" className="btn btn--primary price__save" disabled={busy || price === old || price < STEP}>
            {busy ? tr`Uzumga yuborilmoqda…` : price === old ? tr`Yangi narxni tanlang` : tr`Uzumda ${money(price)} so'm qilish`}
          </button>
        </form>
    </dialog>
  );
}
