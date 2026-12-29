// Muddat tanlash, hamma sahifada bitta: tayyor muddatlar, oylar panjarasi va kalendardan ikki kun.
import { tr } from '../../../domain/i18n.ts';
import { useRef, useState } from 'react';
import { shiftMonth } from '../../../domain/index.ts';
import { choiceLabel, MODES, periodOf, type Choice, type Mode } from '../pages/reports/period.ts';
import { Calendar, monthName } from './Calendar.tsx';
import { Icon } from './Icon.tsx';
import { Pop } from './Pop.tsx';

const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

export function PeriodPicker({ choice: c, firstDate, today, all, onChange }: { choice: Choice; /** Birinchi sotuv kuni: undan oldingisi tanlanmaydi. */ firstDate: string | null; today: string; /** "Boshidan beri" ham bor. */ all?: boolean; onChange: (c: Choice) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const label = choiceLabel(c, periodOf(c, today), today);
  return (
    <>
      <button ref={ref} type="button" className="pd-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={tr`Muddat: ${label}`} onClick={() => setOpen(true)}>
        <Icon name="calendar" size={18} /><span>{label}</span><Icon name="expand" size={14} />
      </button>
      {open && (
        <Pop anchor={ref} label={tr`Muddatni tanlang`} onClose={() => setOpen(false)}>
          <Panel choice={c} firstDate={firstDate} today={today} all={all} onChange={(next) => { setOpen(false); onChange(next); }} />
        </Pop>
      )}
    </>
  );
}

function Panel({ choice: c, firstDate, today, all, onChange }: Parameters<typeof PeriodPicker>[0]) {
  const [days, setDays] = useState(c.mode === 'custom');
  const month = today.slice(0, 7);
  const period = periodOf(c, today);
  const [year, setYear] = useState(Number(period.to.slice(0, 4)));
  /** Oraliqning birinchi kuni bosilgan, oxirgisi kutilyapti. */
  const [first, setFirst] = useState<string | null>(null);
  const thisYear = Number(today.slice(0, 4));
  const start = firstDate && firstDate <= today ? firstDate : null;
  const set = (mode: Mode, back = 0) => onChange({ ...c, mode, back });
  const on = (mode: Mode, back = 0) => c.mode === mode && c.back === back;
  const quick = MODES.filter((m) => m.id === 'd7' || m.id === 'd30' || m.id === 'm3' || (all && m.id === 'all'));

  function pick(day: string) {
    if (!first) return setFirst(day);
    const [from, to] = [first, day].sort() as [string, string];
    onChange({ mode: 'custom', back: 0, from, to });
  }

  return (
    <div className="pd">
      <div className="pd__quick">
        {quick.map((m) => <button key={m.id} type="button" aria-pressed={on(m.id)} onClick={() => set(m.id)}>{m.label}</button>)}
      </div>
      <div className="pd__tabs" role="group" aria-label={tr`Nima bo'yicha`}>
        <button type="button" aria-pressed={!days} onClick={() => setDays(false)}>{tr`Oylar`}</button>
        <button type="button" aria-pressed={days} onClick={() => setDays(true)}>{tr`Kunlar`}</button>
      </div>
      {days ? (
        <>
          <p className="pd__hint" aria-live="polite">{first ? tr`Endi oxirgi kunini bosing` : tr`Boshlanish kunini bosing`}</p>
          <Calendar from={first ?? (c.mode === 'custom' ? c.from : null)} to={first ? null : c.mode === 'custom' ? c.to : null} min={start} max={today} onPick={pick} />
        </>
      ) : (
        <>
          <div className="pcal__head">
            <button type="button" aria-label={tr`Oldingi yil`} disabled={start ? year <= Number(start.slice(0, 4)) : year <= thisYear - 5} onClick={() => setYear(year - 1)}><Icon name="back" size={20} /></button>
            <b aria-live="polite">{tr`${year}-yil`}</b>
            <button type="button" aria-label={tr`Keyingi yil`} disabled={year >= thisYear} onClick={() => setYear(year + 1)}><Icon name="chevron" size={20} /></button>
          </div>
          <div className="pd__months">
            {Array.from({ length: 12 }, (_, i) => {
              const m = shiftMonth(`${year}-01`, i);
              const back = monthsBetween(m, month);
              return <button key={m} type="button" aria-pressed={on('month', back)} disabled={back < 0 || (!!start && m < start.slice(0, 7))} onClick={() => set('month', back)}>{monthName(m)}</button>;
            })}
          </div>
          <button type="button" className="pd__year" aria-pressed={on('year', thisYear - year)} onClick={() => set('year', thisYear - year)}>{tr`Butun ${year}-yil`}</button>
        </>
      )}
    </div>
  );
}
