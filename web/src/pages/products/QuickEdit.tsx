// "Omborimda nechta" ni tuzatish qatori: qaysi SKU bosilsa, o'sha SKU ostida ochiladi. Tannarx va narx — MoneyField.tsx.
import { tr } from '../../../../domain/i18n.ts';
import { useId } from 'react';
import { Icon } from '../../components/Icon.tsx';

export interface Edit {
  id: string;
  text: string;
}

const digitsOf = (text: string) => text.replace(/\D/g, '');

/** Yozilgan son; bo'sh — null. */
export const editValue = (e: Edit): number | null => (digitsOf(e.text) === '' ? null : Number(digitsOf(e.text)));

export function QuickEdit({ edit, name, saving, onChange, onSave, onClose }: { edit: Edit; name: string; saving: boolean; onChange: (e: Edit) => void; onSave: () => void; onClose: () => void }) {
  const id = useId();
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
        <label htmlFor={id}>{tr`Omborimda nechta`}</label>
        <span>{tr`Haqiqiy sonni yozing`}</span>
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
            const d = digitsOf(e.target.value).slice(0, 7);
            onChange({ ...edit, text: d === '' ? '' : String(Number(d)) });
          }}
        />
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? tr`Saqlanmoqda…` : tr`Saqlash`}
        </button>
        <button type="button" className="btn btn--secondary" onClick={onClose} disabled={saving} aria-label={tr`Bekor qilish`}>
          <Icon name="close" size={18} />
          <span className="btn__label">{tr`Bekor qilish`}</span>
        </button>
      </div>
    </form>
  );
}
