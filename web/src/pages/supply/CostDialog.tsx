// Tannarxi yozilmagan tovarlar: Uzum tannarxsiz nakladnoyni qabul qilmaydi. Kartochka bo'yicha bir marta so'raladi va saqlanadi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';
import { skuLabel, type PlanRow } from '../plan/model.ts';
import { groupBy } from './bits.tsx';

export function CostDialog({ rows, others, onReady, onClose }: { rows: PlanRow[]; /** Tannarxi bor SKU'lar soni. */ others: number; onReady: (filled: Set<string>) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);
  const byProduct = [...groupBy(rows, (r) => r.product.id).values()];
  const filled = rows.filter((r) => typed[r.product.id]);
  const left = rows.length - filled.length;

  async function go() {
    setBusy(true);
    setError(null);
    try {
      if (filled.length) await api.updatePrices(filled.map((r) => ({ variantId: r.variant.id, costPrice: typed[r.product.id]! })));
      onReady(new Set(filled.map((r) => r.variant.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog cost-ask" onClose={onClose} aria-labelledby="cost-title">
      <div className="dialog__header">
        <h2 id="cost-title" className="dialog__title">{tr`1 donasi sizga necha so'mga tushgan?`}</h2>
        <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
      </div>
      <p className="access__lead">{tr`Uzum tannarxsiz tovarni qabul qilmaydi. Bir marta yozasiz, eslab qolamiz.`}</p>
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <div className="invoice-costs">
          {byProduct.map((list) => {
            const p = list[0]!.product;
            return (
              <label key={p.id} className="invoice-cost">
                <span className="invoice-cost__name">
                  {p.name}
                  <small>{list.length > 1 ? tr`${num(list.length)} ta SKU, hammasiga bir xil` : skuLabel(list[0]!)}</small>
                </span>
                <input
                  className="stock-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={tr`so'm`}
                  aria-label={tr`${p.name}: tannarxi, so'm`}
                  value={typed[p.id] ? money(typed[p.id]!) : ''}
                  disabled={busy}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/\D/g, '').slice(0, 9));
                    setTyped((t) => ({ ...t, [p.id]: n }));
                  }}
                />
              </label>
            );
          })}
        </div>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        {left > 0 && filled.length + others > 0 && <p className="cost-ask__left">{tr`Tannarxi yozilmagan ${num(left)} ta SKU nakladnoyga kirmaydi.`}</p>}
        <div className="dialog__actions">
          <button type="submit" className="btn btn--primary" disabled={busy || filled.length + others === 0}>{busy ? tr`Saqlanmoqda…` : tr`Davom etish`}</button>
        </div>
      </form>
    </dialog>
  );
}
