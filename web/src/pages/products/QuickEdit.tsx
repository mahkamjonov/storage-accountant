// Son yozish qatori: qaysi SKU bosilsa, o'sha SKU ostida ochiladi. Yozish, saqlash va bekor qilish bir joyda.
import { useId } from 'react';
import { unitMoney, type VariantWithStock } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';

export type Field = 'own' | 'cost' | 'price';

export interface Edit {
  id: string;
  field: Field;
  text: string;
  /** Yangi tannarx oldingi sotuvlarga ham (xato tuzatish). */
  past: boolean;
  /** Shu tannarx kartochkadagi hamma SKU'ga. */
  every: boolean;
}

const LABEL: Record<Field, string> = { own: 'Omborimda nechta', cost: "1 dona tannarxi, so'm", price: "1 dona narxi, so'm" };
const digitsOf = (text: string) => text.replace(/\D/g, '');

/** Yozilgan son; bo'sh — null. */
export const editValue = (e: Edit): number | null => (digitsOf(e.text) === '' ? null : Number(digitsOf(e.text)));

export function QuickEdit({
  edit,
  variant: v,
  name,
  skus,
  recost,
  taxRate,
  saving,
  onChange,
  onSave,
  onClose,
}: {
  edit: Edit;
  variant: VariantWithStock;
  name: string;
  /** Kartochkadagi SKU'lar soni. */
  skus: number;
  /** Tannarx oldin ham bo'lgan — yangisi qaysi sotuvlarga ekani so'raladi. */
  recost: boolean;
  taxRate: number | null;
  saving: boolean;
  onChange: (e: Edit) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const value = editValue(edit);
  const m = edit.field === 'cost' && value ? unitMoney({ ...v.pricing, cost: value }, taxRate) : edit.field === 'price' && value ? unitMoney({ ...v.pricing, price: value }, taxRate) : null;
  return (
    <form
      className="quick"
      aria-label={name}
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="quick__text">
        <label htmlFor={id}>{LABEL[edit.field]}</label>
        <span className={m ? (m.profit < 0 ? 'is-danger' : 'is-good') : undefined} aria-live="polite">
          {m ? `${m.profit < 0 ? 'Zarar' : 'Foyda'} ${money(Math.abs(m.profit))} so'm bo'ladi` : edit.field === 'own' ? 'Haqiqiy sonni yozing' : ''}
        </span>
      </div>
      <div className="quick__row">
        <input
          id={id}
          className="stock-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus
          value={edit.text}
          disabled={saving}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const d = digitsOf(e.target.value).slice(0, edit.field === 'own' ? 7 : 9);
            onChange({ ...edit, text: d === '' ? '' : edit.field === 'own' ? String(Number(d)) : money(Number(d)) });
          }}
        />
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saqlanmoqda…' : 'Saqlash'}
        </button>
        <button type="button" className="btn btn--secondary" onClick={onClose} disabled={saving} aria-label="Bekor qilish">
          <Icon name="close" size={18} />
          <span className="btn__label">Bekor qilish</span>
        </button>
      </div>
      {edit.field === 'cost' && (skus > 1 || recost) && (
        <div className="quick__more">
          {recost && (
            <div className="quick__scope">
              <span id={`${id}-scope`}>Yangi tannarx qaysi sotuvlarga?</span>
              <div className="period__modes" role="radiogroup" aria-labelledby={`${id}-scope`}>
                {[false, true].map((past) => (
                  <button key={String(past)} type="button" role="radio" aria-checked={edit.past === past} className="period__mode" disabled={saving} onClick={() => onChange({ ...edit, past })}>
                    {past ? 'Hammasiga' : 'Bugundan'}
                  </button>
                ))}
              </div>
            </div>
          )}
          {skus > 1 && (
            <label className="stock-save__all">
              <input type="checkbox" checked={edit.every} disabled={saving} onChange={(e) => onChange({ ...edit, every: e.target.checked })} />
              <span>Hamma {num(skus)} ta SKU'ga shu tannarx</span>
            </label>
          )}
        </div>
      )}
    </form>
  );
}
