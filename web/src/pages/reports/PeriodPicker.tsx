// Muddat tanlash: hamma variant ko'rinib turadi (bir bosishda), ostida aniq sanalar va ‹ › bilan oldingi davr.
import { tr } from '../../../../domain/i18n.ts';
import { Icon } from '../../components/Icon.tsx';
import { choiceLabel, MODES, periodOf, type Choice } from './period.ts';

export function PeriodPicker({ choice: c, firstDate, today, onChange }: { choice: Choice; firstDate: string | null; today: string; onChange: (c: Choice) => void }) {
  const period = periodOf(c, today);
  const steps = c.mode !== 'all' && c.mode !== 'custom';
  return (
    <div className="period">
      <div className="period__modes" role="radiogroup" aria-label={tr`Muddat`}>
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={c.mode === m.id}
            className="period__mode"
            // Sana tanlash hozir ko'rinib turgan davrdan boshlanadi.
            onClick={() => onChange({ mode: m.id, back: 0, from: period.from ?? firstDate ?? c.from, to: period.to })}
          >
            {m.label}
          </button>
        ))}
      </div>
      {steps && (
        <div className="report-month" role="group" aria-label={tr`Davr`}>
          <button
            type="button"
            className="report-month__step"
            aria-label={tr`Oldingi davr`}
            disabled={firstDate !== null && period.from !== null && period.from <= firstDate}
            onClick={() => onChange({ ...c, back: c.back + 1 })}
          >
            <Icon name="back" size={20} />
          </button>
          <span className="report-month__name" aria-live="polite">
            {choiceLabel(c, period, today)}
          </span>
          <button type="button" className="report-month__step" aria-label={tr`Keyingi davr`} disabled={c.back === 0} onClick={() => onChange({ ...c, back: c.back - 1 })}>
            <Icon name="chevron" size={20} />
          </button>
        </div>
      )}
      {c.mode === 'custom' && (
        <div className="period__dates">
          <label>
            <span>{tr`Qaysi kundan`}</span>
            <input type="date" className="input" value={c.from} max={c.to} onChange={(e) => e.target.value && e.target.value <= today && onChange({ ...c, from: e.target.value, to: e.target.value > c.to ? e.target.value : c.to })} />
          </label>
          <label>
            <span>{tr`Qaysi kungacha`}</span>
            <input type="date" className="input" value={c.to} min={c.from} max={today} onChange={(e) => e.target.value && e.target.value <= today && onChange({ ...c, to: e.target.value, from: e.target.value < c.from ? e.target.value : c.from })} />
          </label>
        </div>
      )}
    </div>
  );
}
