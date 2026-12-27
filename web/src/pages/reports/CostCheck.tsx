// Foydani noaniq qilayotgan tannarxlar. Yig'ilgan turadi: bir gap, tugma va tovarlar rasmi; ochilsa, shu yerning o'zida yoziladi yoki "To'g'ri" bilan tasdiqlanadi.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import type { ReportSkuRow } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { Thumb } from '../../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../../format.ts';
import { MoneyField } from '../products/MoneyField.tsx';
import { costChecks, type CostCheckRow } from './model.ts';

const STEP = 20;

export function CostCheck({ skus, without, short, onSaved }: { skus: readonly ReportSkuRow[]; /** Shubhali tannarxlarsiz qoladigan pul. */ without: number; short: number; onSaved: () => void }) {
  const toast = useToast();
  /** Yozilayotgan qator: hisobot yangilansa ham joyida turadi, chala son yo'qolmaydi. */
  const [held, setHeld] = useState<ReportSkuRow | null>(null);
  const [limit, setLimit] = useState(short);
  const [open, setOpen] = useState(false);
  const rows = costChecks(held ? skus.map((s) => (s.sku === held.sku ? held : s)) : skus);
  const odd = rows.filter((r) => r.kind === 'odd').length;
  const photos = [...new Set(rows.flatMap((r) => r.s.image ?? []))];
  const rest = rows.length - limit;
  if (rows.length === 0) return null;

  const save = (s: ReportSkuRow, n: number | null) => api.updatePrices([{ variantId: s.sku, costPrice: n, costFrom: null }]);
  function saved(s: ReportSkuRow, message: string) {
    onSaved();
    toast.show({
      tone: 'ok',
      message,
      action: {
        label: tr`Qaytarish`,
        run: async () => {
          await save(s, null);
          onSaved();
          return tr`Avvalgi holatga qaytarildi`;
        },
      },
    });
  }
  const failed = (err: unknown) => toast.show({ tone: 'error', message: tr`Saqlanmadi: ${err instanceof Error ? err.message : String(err)}` });

  return (
    <section className={`report-card report-card--wide costs${open ? ' is-open' : ''}`} aria-labelledby="report-costs">
      <div className="costs__head">
        <div className="costs__text">
          <h2 className="report-card__title" id="report-costs">{tr`${num(rows.length)} ta SKU tannarxini tekshiring`}</h2>
          <p className="report-card__sub">
            {odd > 0
              ? tr`${num(odd)} tasida tannarx sotuv narxidan ham katta: Uzumda butun qutining narxi yozilgan bo'lishi mumkin. Ularni hisobga qo'shmasak, taxminan ${compactMoney(Math.abs(without))} so'm ${without < 0 ? tr`zarar` : tr`foyda`} chiqadi.`
              : tr`Haqiqiy tannarxni yozsangiz, foyda aniq chiqadi.`}
          </p>
          <button type="button" className={`btn ${open ? 'btn--secondary' : 'btn--primary'}`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? tr`Yopish` : tr`Tannarxini tekshirish`}
          </button>
        </div>
        {!open && (
          <div className="costs__photos" aria-hidden="true">
            {photos.slice(0, 4).map((src) => <Thumb key={src} src={src} />)}
          </div>
        )}
      </div>
      {open && <>
      <ul className="sku-grid" role="list">
        {rows.slice(0, limit).map((r) => (
          <Row
            key={r.s.sku}
            row={r}
            onStart={() => setHeld(r.s)}
            onSave={(n) => save(r.s, n).then(() => undefined, (err: unknown) => { failed(err); throw err; })}
            onEnd={(changed, n) => {
              setHeld((h) => (h?.sku === r.s.sku ? null : h));
              if (changed && n !== null) saved(r.s, tr`Tannarx ${money(n)} so'm, foyda qayta hisoblandi`);
              else if (changed) onSaved();
            }}
            onConfirm={() => save(r.s, r.s.cost).then(() => saved(r.s, tr`Tannarx ${money(r.s.cost!)} so'm, tasdiqlandi`), failed)}
          />
        ))}
      </ul>
      {rows.length > short && (
        <button type="button" className="btn btn--secondary costs__more" onClick={() => setLimit(rest > 0 ? limit + STEP : short)}>
          {rest > 0 ? tr`Yana ${num(Math.min(rest, STEP))} ta SKU` : tr`Kamroq ko'rsatish`}
          <Icon name="expand" size={18} className={rest > 0 ? undefined : 'is-up'} />
        </button>
      )}
      </>}
    </section>
  );
}

function Row({ row: { s, kind }, onStart, onSave, onEnd, onConfirm }: { row: CostCheckRow; onStart: () => void; onSave: (n: number | null) => Promise<void>; onEnd: (changed: boolean, saved: number | null) => void; onConfirm: () => Promise<void> }) {
  const [typed, setTyped] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const name = s.attributes.length ? `${s.name}, ${variantName(s)}` : s.name;
  return (
    <li className="sku-cell">
      <Thumb src={s.image} />
      <div className="sku-cell__text">
        <span className="sku-cell__name clamp-1" title={s.name}>{s.name}</span>
        {s.attributes.length > 0 && <span className="clamp-1">{variantName(s)}</span>}
        <span className={kind === 'odd' ? 'cost-row__why is-guess' : undefined}>
          {kind === 'odd' ? tr`Bittasi ${money(s.revenue / s.pricedUnits)} so'mdan sotilgan` : kind === 'none' ? tr`${num(s.units)} dona sotilgan, foydaga qo'shilmagan` : tr`${num(s.units)} dona sotilgan, tannarxi Uzumdan`}
        </span>
      <div className="cost-row__field">
        <small>{tr`1 dona tannarxi`}</small>
        <MoneyField
          value={typed === undefined ? s.cost : typed}
          own={null}
          label={tr`${name}: 1 dona tannarxi`}
          onStart={onStart}
          onType={setTyped}
          onSave={onSave}
          onEnd={(changed, n) => {
            if (!changed) setTyped(undefined);
            onEnd(changed, n);
          }}
        />
        {s.cost !== null && (
          <button
            type="button"
            className="text-link"
            disabled={busy}
            aria-label={tr`${name}: tannarx ${money(s.cost)}, to'g'ri`}
            onClick={() => {
              setBusy(true);
              void onConfirm().finally(() => setBusy(false));
            }}
          >{tr`To'g'ri`}</button>
        )}
      </div>
      </div>
    </li>
  );
}
