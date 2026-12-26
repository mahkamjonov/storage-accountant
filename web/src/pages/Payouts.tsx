// To'lovlar kalendari: Uzum sotuv pulini qaysi kuni va taxminan qancha o'tkazadi. Hisob — domain/payouts.ts.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, PAYOUT_FEE, PAYOUT_SCHEDULES, todayIso, type Payout, type PayoutPlan, type PayoutSchedule } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { compactMoney, money, num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { dayFull, dayNum, daysText, monthOf, until, WEEK, weekday } from './supply/dates.ts';

const SCHEDULE: Record<PayoutSchedule, string> = { day: tr`Har kuni`, week: tr`Har hafta`, half: tr`2 haftada`, month: tr`Har oy` };
const percent = (n: number) => `${String(n).replace('.', ',')}%`;
const minus = (n: number) => (n > 0 ? `−${money(n)}` : `+${money(-n)}`);

/** Oraliqning hamma kuni: "11–17-dekabr". */
function rangeText(from: string, to: string): string {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return daysText(days);
}

export function PayoutsPage() {
  const { shops } = useShop();
  const linked = shops.some((s) => s.uzumShopId != null);
  const state = useAsync(() => (linked ? api.payouts() : Promise.resolve(null)), [linked]);
  return (
    <div className="page payouts">
      <header>
        <h1 className="plan-header__title">{tr`To'lovlar kalendari`}</h1>
      </header>
      {!linked ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`}>{tr`To'lovlar Uzumdagi sotuvlardan hisoblanadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : state.error && !state.data ? (
        <ErrorBox error={state.error} onRetry={state.reload} />
      ) : !state.data ? (
        <SkeletonList rows={5} />
      ) : (
        <Board plan={state.data.plan} />
      )}
    </div>
  );
}

function Board({ plan: loaded }: { plan: PayoutPlan }) {
  const { owner } = useShop();
  const toast = useToast();
  const [changed, setChanged] = useState<PayoutPlan | null>(null);
  const [saving, setSaving] = useState<PayoutSchedule | null>(null);
  const plan = changed ?? loaded;
  const today = todayIso();
  const next = plan.payouts.find((p) => p.date >= today) ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const shown = plan.payouts.find((p) => p.date === picked) ?? next ?? plan.payouts.at(-1) ?? null;
  const byDate = useMemo(() => new Map(plan.payouts.map((p) => [p.date, p])), [plan]);
  const months = useMemo(() => [...new Set([...plan.payouts.map((p) => p.date.slice(0, 7)), today.slice(0, 7)])].sort(), [plan, today]);
  const [month, setMonth] = useState<string | null>(null);
  const at = Math.max(0, months.indexOf(month ?? shown?.date.slice(0, 7) ?? today.slice(0, 7)));
  const now = months[at]!;

  // Telefonda tafsilot kalendardan tepada: bosilgan kun ko'rinmay qolmasin.
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (picked) detail.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [picked]);

  async function choose(s: PayoutSchedule) {
    if (saving || (s === plan.schedule && plan.source === 'chosen')) return;
    setSaving(s);
    try {
      setChanged((await api.savePayoutSchedule(s)).plan);
      setPicked(null);
      setMonth(null);
    } catch (e) {
      toast.show({ tone: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(null);
    }
  }

  const inMonth = plan.payouts.filter((p) => p.date.startsWith(now));
  const total = (list: Payout[]) => list.reduce((n, p) => n + p.net, 0);
  const coming = inMonth.filter((p) => p.date >= today);
  const paid = inMonth.filter((p) => p.date < today);

  return (
    <>
    <section className="pay-plan" aria-labelledby="pay-plan">
      <h2 id="pay-plan">{tr`Uzum pulni qanchada bir o'tkazadi?`}</h2>
      <div className="plan-cover" role="group" aria-labelledby="pay-plan" aria-busy={saving !== null}>
        {PAYOUT_SCHEDULES.map((s) => (
          <button key={s} type="button" className="plan-cover__option" disabled={!owner} aria-pressed={(saving ?? plan.schedule) === s} onClick={() => void choose(s)}>{SCHEDULE[s]}</button>
        ))}
      </div>
      <p>
        {plan.source === 'fees'
          ? tr`Har hafta yechish haqi ushlanayotganidan aniqladik. Boshqacha bo'lsa, o'zgartiring.`
          : plan.source === 'default'
            ? tr`Uzum kabinetida tanlaganingizni belgilang, kalendar shunga qarab hisoblanadi.`
            : tr`Faqat kalendar hisobi uchun. Jadvalning o'zi Uzum kabinetida o'zgaradi.`}
      </p>
    </section>
    <div className="payouts__grid">
      <section ref={detail} className="pay" aria-live="polite">
        {shown ? <Detail payout={shown} plan={plan} today={today} /> : <Empty title={tr`Hozircha to'lov yo'q`}>{tr`Xaridorlar tovarni olgach, to'lov kuni shu yerda chiqadi.`}</Empty>}
        {plan.waiting.sum > 0 && <p className="pay__note">{tr`Yana ${num(plan.waiting.units)} dona buyurtmani xaridor hali olmagan, sizga tegadigani ${money(plan.waiting.sum)} so'm. Olgach, kalendarga qo'shiladi.`}</p>}
        {!plan.ready && <p className="notice">{tr`Oxirgi buyurtmalar hali o'qilmoqda, summalar oshadi. Bir ozdan keyin qayta oching.`}</p>}
      </section>

      <section className="cal pay-cal" aria-label={tr`To'lov kunlari`}>
        <button type="button" className="cal__nav cal__nav--prev" aria-label={tr`Oldingi oy`} disabled={at === 0} onClick={() => setMonth(months[at - 1]!)}><Icon name="chevron" size={20} /></button>
        <button type="button" className="cal__nav cal__nav--next" aria-label={tr`Keyingi oy`} disabled={at >= months.length - 1} onClick={() => setMonth(months[at + 1]!)}><Icon name="chevron" size={20} /></button>
        <Month month={now} today={today} byDate={byDate} shown={shown?.date ?? null} onPick={setPicked}>
          <div className="pay-totals">
            {coming.length > 0 && <p className="is-coming"><span>{tr`Kutilmoqda`}</span><strong>≈ {tr`${money(total(coming))} so'm`}</strong></p>}
            {paid.length > 0 && <p><span>{tr`O'tkazilgan`}</span><strong>{paid.every((p) => p.exact) ? '' : '≈ '}{tr`${money(total(paid))} so'm`}</strong></p>}
          </div>
        </Month>
      </section>
    </div>
    </>
  );
}

function Month({ month, today, byDate, shown, onPick, children }: { children: ReactNode; month: string; today: string; byDate: Map<string, Payout>; shown: string | null; onPick: (date: string) => void }) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const cells = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  return (
    <div className="month">
      <h2>{monthOf(cells[0]!)} {y}</h2>
      {children}
      <div className="month__grid" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="month__grid">
        {cells.map((date, i) => {
          const p = byDate.get(date);
          const style = i === 0 ? { gridColumnStart: weekday(date) + 1 } : undefined;
          const now = date === today ? ' is-today' : '';
          if (!p) return <span key={date} className={`day pay-day${now}`} style={style}>{dayNum(date)}</span>;
          return (
            <button key={date} type="button" style={style} className={`day pay-day is-pay${date < today ? ' is-past' : ''}${now}`} aria-pressed={shown === date} aria-label={`${dayFull(date)}, ${tr`${money(p.net)} so'm`}`} onClick={() => onPick(date)}>
              {dayNum(date)}
              <small>{compactMoney(p.net)}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Detail({ payout: p, plan, today }: { payout: Payout; plan: PayoutPlan; today: string }) {
  const past = p.date < today;
  const c = p.charges;
  const rows: [string, number][] = c && !p.exact ? [[tr`Saqlash haqi`, c.storage], [tr`Reklama`, c.ads], [tr`Boshqa Uzum xizmatlari`, c.other]] : [];
  return (
    <>
      <p className="pay__state"><span className={`badge ${past || p.exact ? 'badge--muted' : 'badge--ok'}`}>{past || p.exact ? <><Icon name="check" size={14} />{tr`O'tkazilgan`}</> : tr`Kutilmoqda`}</span>{!past && until(p.date)}</p>
      <h2 className="pay__date">{dayFull(p.date)}</h2>
      <p className={`pay__sum${past || p.exact ? '' : ' is-coming'}`}><strong>{p.exact ? '' : '≈ '}{money(p.net)}</strong> {tr`so'm`}</p>
      <dl className="pay__rows">
        {p.exact ? (
          <div><dt>{tr`To'lov summasi`}<small>{tr`${rangeText(p.from, p.to)} kunlari olingan tovarlar`}</small></dt><dd>{money(p.net + p.fee)}</dd></div>
        ) : (
          <div><dt>{tr`Sotuvlar, ${num(p.units)} dona`}<small>{tr`${rangeText(p.from, p.to)} kunlari olingan tovarlar`}</small></dt><dd>{money(p.sales)}</dd></div>
        )}
        {rows.filter(([, n]) => n !== 0).map(([name, n]) => <div key={name}><dt>{name}</dt><dd>{minus(n)}</dd></div>)}
        {p.fee > 0 && <div><dt>{tr`Pul yechish haqi, ${percent(PAYOUT_FEE[plan.schedule])}`}</dt><dd>{minus(p.fee)}</dd></div>}
      </dl>
      {!past && !p.exact && (
        <p className="pay__note">
          {p.open ? tr`Taxminiy: yangi sotuvlar qo'shiladi, saqlash va reklama haqi ayiriladi.` : tr`Taxminiy: yangi xizmat haqi yoki qaytarish bo'lsa, kamayadi.`}
          {tr` Uzum 4 ish kunigacha kechiktirishi mumkin.`}
        </p>
      )}
    </>
  );
}
