// Bir oylik kalendar: bitta kun yoki oraliq tanlash. DayField — sana yoziladigan joy (brauzernikining o'rniga).
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { addDays, formatDateLabel, monthLength, MONTHS, shiftMonth, todayIso } from '../../../domain/index.ts';
import { WEEK, weekday } from '../pages/supply/dates.ts';
import { Icon } from './Icon.tsx';
import { Pop } from './Pop.tsx';

const capital = (s: string) => s.replace(/^./, (x) => x.toUpperCase());
export const monthName = (month: string) => capital(MONTHS[Number(month.slice(5, 7)) - 1]!);

export function Calendar({ from, to, min, max, onPick }: { from: string | null; to: string | null; min?: string | null; max?: string | null; onPick: (day: string) => void }) {
  const today = todayIso();
  const start = to ?? from ?? (max && max < today ? max : today);
  const [month, setMonth] = useState(start.slice(0, 7));
  const [focus, setFocus] = useState(start);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const off = (d: string) => (!!min && d < min) || (!!max && d > max);
  const go = (m: string) => {
    setMonth(m);
    setFocus(`${m}-01`);
  };
  const move = (d: string) => {
    if (off(d)) return;
    moved.current = true;
    setMonth(d.slice(0, 7));
    setFocus(d);
  };
  useEffect(() => {
    if (moved.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    moved.current = false;
  }, [focus]);
  const days = Array.from({ length: monthLength(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const tab = days.includes(focus) && !off(focus) ? focus : days.find((d) => !off(d));
  const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  return (
    <div className="pcal">
      <div className="pcal__head">
        <button type="button" aria-label={tr`Oldingi oy`} disabled={!!min && `${month}-01` <= min} onClick={() => go(shiftMonth(month, -1))}><Icon name="back" size={20} /></button>
        <b aria-live="polite">{monthName(month)} {month.slice(0, 4)}</b>
        <button type="button" aria-label={tr`Keyingi oy`} disabled={!!max && month >= max.slice(0, 7)} onClick={() => go(shiftMonth(month, 1))}><Icon name="chevron" size={20} /></button>
      </div>
      <div className="pcal__week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <div ref={grid} className="pcal__days" onKeyDown={(e) => { const n = STEP[e.key]; if (n) { e.preventDefault(); move(addDays((e.target as HTMLElement).dataset.day ?? focus, n)); } }}>
        {days.map((d, i) => {
          const edge = d === from || d === to;
          const inside = !!from && !!to && d > from && d < to;
          return (
            <button key={d} type="button" data-day={d} tabIndex={d === tab ? 0 : -1} disabled={off(d)} style={i === 0 ? { gridColumnStart: weekday(d) + 1 } : undefined}
              className={`${edge ? 'is-edge' : inside ? 'is-in' : ''}${d === today ? ' is-today' : ''}`} aria-pressed={edge || inside} aria-label={formatDateLabel(d)} onClick={() => { setFocus(d); onPick(d); }}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DayField({ value, onChange, label, min, max, className = 'input', id }: { value: string; onChange: (day: string) => void; label: string; min?: string; max?: string; className?: string; id?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const text = value ? formatDateLabel(value, todayIso()) : tr`Kunni tanlang`;
  return (
    <>
      <button ref={ref} id={id} type="button" className={`${className} day-field`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(true)}>
        <span>{text}</span><Icon name="calendar" size={18} />
      </button>
      {open && <Pop anchor={ref} label={label} onClose={() => setOpen(false)}><Calendar from={value || null} to={value || null} min={min} max={max} onPick={(d) => { onChange(d); setOpen(false); }} /></Pop>}
    </>
  );
}
