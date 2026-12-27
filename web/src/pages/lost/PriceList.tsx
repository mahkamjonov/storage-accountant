// Uzumda narxi yo'q SKU'lar: narxni sotuvchi shu yerda yozadi, o'zi saqlanadi, summaga va ariza fayliga tushadi.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import type { LostState } from '../../../../domain/index.ts';
import { Thumb } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { MoneyField } from '../products/MoneyField.tsx';
import { unitsIn, type LostView } from './model.ts';

const FIRST = 5;
const nothing = () => {};

export function PriceList({ skus, state, onSave }: { skus: LostView[]; state: LostState; onSave: (s: LostView, price: number | null) => Promise<void> }) {
  const [all, setAll] = useState(false);
  const shown = all ? skus : skus.slice(0, FIRST);
  return (
    <div id="lost-prices" className="lost-prices">
      <p>{tr`1 dona uchun Uzumdan so'raydigan summani yozing: sotuv narxidan Uzum komissiyasini ayiring. O'zi saqlanadi va arizaga yoziladi.`}</p>
      <ul role="list">
        {shown.map((s) => (
          <li key={`${s.scheme}:${s.skuId}`}>
            <Thumb src={s.image} />
            <span className="lost-prices__name">
              <strong>{s.productName}</strong>
              <span>{s.label}</span>
              <span>{tr`${num(unitsIn(s, state))} dona`}</span>
            </span>
            <span className="lost-prices__field">
              <span aria-hidden="true">{tr`1 donasi, so'm`}</span>
              <MoneyField
                value={s.price?.unit ?? null}
                label={tr`${s.productName}, ${s.label}: 1 donasi uchun summa, so'm`}
                onStart={nothing}
                onType={nothing}
                onSave={(n) => onSave(s, n === 0 ? null : n)}
                onEnd={nothing}
              />
            </span>
          </li>
        ))}
      </ul>
      {skus.length > shown.length && (
        <button type="button" className="text-link" onClick={() => setAll(true)}>{tr`Yana ${num(skus.length - shown.length)} ta SKU`}</button>
      )}
    </div>
  );
}
