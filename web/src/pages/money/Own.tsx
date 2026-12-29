// O'z xarajatlari: ro'yxat, qo'shish (sof foydaga ta'siri darrov ko'rinadi), to'xtatish va o'chirish (qaytarish bilan).
import { tr } from '../../../../domain/i18n.ts';
import { useState, type FormEvent } from 'react';
import { addDays, isIsoDate, moneyView, OWN_CATEGORIES, OWN_EVERY, ownIn, todayIso, type MoneyReport, type OwnCategory, type OwnEvery, type OwnExpense } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { DayField } from '../../components/Calendar.tsx';
import { Icon } from '../../components/Icon.tsx';
import { money } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { dayText } from '../supply/dates.ts';
import { CATEGORY, EVERY } from './terms.ts';

export function Own({ report, shop, tax, label, onSaved }: { report: MoneyReport; shop: string | null; tax: number | null; label: string; onSaved: (own: OwnExpense[]) => void }) {
  const { shops, owner } = useShop();
  const today = todayIso();
  const linked = shops.filter((s) => s.uzumShopId != null);
  const [category, setCategory] = useState<OwnCategory>('rent');
  const [every, setEvery] = useState<OwnEvery>('month');
  const [sum, setSum] = useState('');
  const [forShop, setForShop] = useState(shop ?? '');
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; back: OwnExpense[] } | null>(null);

  const monthStart = `${report.to.slice(0, 7)}-01`;
  const from = day ?? (every === 'once' ? report.to : monthStart);
  const amount = Number(sum);
  const draft: OwnExpense = { id: `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, category, amount, every, shopId: forShop || null, from, until: null };
  const ready = amount > 0 && isIsoDate(from);
  const effect = ready ? ownIn(report, draft, null) : 0;
  const list = report.own.filter((e) => shop === null || e.shopId === null || e.shopId === shop);

  async function save(own: OwnExpense[], text: string) {
    if (busy) return false;
    const back = report.own;
    setBusy(true);
    setError('');
    try {
      onSaved((await api.saveOwnExpenses(own)).own);
      setSaid({ text, back });
      setAsking(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (ready && (await save([...report.own, draft], tr`Xarajat qo'shildi`))) setSum('');
  }

  const remove = (e: OwnExpense) => void save(report.own.filter((x) => x.id !== e.id), tr`Xarajat o'chirildi`);
  const thisMonth = `${today.slice(0, 7)}-01`;
  /** O'tgan oylarga ham yozilgan takroriy xarajat: butunlay o'chirilsa, eski oylar foydasi ham o'zgaradi. */
  const old = (e: OwnExpense) => e.every !== 'once' && e.from < thisMonth && (e.until === null || e.until >= thisMonth);
  const stop = (e: OwnExpense) => void save(report.own.map((x) => (x.id === e.id ? { ...x, until: addDays(thisMonth, -1) } : x)), tr`Bu oydan boshlab hisoblanmaydi`);
  const when = (e: OwnExpense) =>
    [e.every === 'once' ? dayText(e.from) : `${EVERY[e.every]} ${tr`${money(e.amount)} so'm`}`, e.every === 'once' ? '' : e.until ? `${dayText(e.from)} – ${dayText(e.until)}` : tr`${dayText(e.from)}dan beri`, e.shopId === null ? '' : (shops.find((s) => s.id === e.shopId)?.name ?? '')].filter(Boolean).join(' · ');

  return (
    <>
      <div className="mb-said" role="status">
        {said && (
          <p>
            <Icon name="check" size={18} />
            <span>{said.text}</span>
            <button type="button" disabled={busy} onClick={() => void save(said.back, tr`Qaytarildi`).then((ok) => ok && setSaid(null))}>{tr`Qaytarish`}</button>
          </p>
        )}
      </div>
      {list.some((e) => e.every === 'month') && <p className="mb-sub">{tr`Oylik xarajat kunlarga bo'linadi: tanlangan davrga to'g'ri kelgani ko'rsatilgan.`}</p>}
      {list.length > 0 && (
        <ul className="mb-rows" role="list">
          {list.map((e) => (
            <li key={e.id}>
              <span>{CATEGORY[e.category]}<small>{when(e)}</small></span>
              <b className="mb-num">{tr`${money(ownIn(report, e, shop))} so'm`}</b>
              {owner && (
                <button type="button" className="mb-del" aria-label={tr`${CATEGORY[e.category]} xarajatini o'chirish`} disabled={busy} onClick={() => (old(e) ? setAsking(asking === e.id ? null : e.id) : remove(e))}>
                  <Icon name="trash" size={20} />
                </button>
              )}
              {asking === e.id && (
                <div className="mb-ask">
                  <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => stop(e)}>{tr`Bu oydan to'xtatish`}</button>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => remove(e)}>{tr`Butunlay o'chirish`}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {owner && (
        <form className="mb-form" onSubmit={(e) => void add(e)}>
          <h3>{tr`Xarajat qo'shish`}</h3>
          <fieldset>
            <legend>{tr`Nima uchun`}</legend>
            <div className="mb-chips">
              {OWN_CATEGORIES.map((c) => <label key={c}><input type="radio" name="mb-cat" checked={category === c} onChange={() => setCategory(c)} />{CATEGORY[c]}</label>)}
            </div>
          </fieldset>
          <label>
            <span>{tr`Summa, so'm`}</span>
            <input className="mb-field" inputMode="numeric" autoComplete="off" placeholder={tr`Masalan, 300 000`} value={sum ? money(amount) : ''} onChange={(e) => setSum(e.target.value.replace(/\D/g, '').slice(0, 10))} />
          </label>
          <fieldset>
            <legend>{tr`Qachon`}</legend>
            <div className="mb-chips">
              {OWN_EVERY.map((x) => <label key={x}><input type="radio" name="mb-every" checked={every === x} onChange={() => setEvery(x)} />{EVERY[x]}</label>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>{every === 'once' ? tr`Qaysi kuni` : tr`Qaysi kundan`}</legend>
            <DayField className="mb-field" label={every === 'once' ? tr`Qaysi kuni` : tr`Qaysi kundan`} value={from} onChange={setDay} />
          </fieldset>
          {linked.length > 1 && (
            <label>
              <span>{tr`Do'kon`}</span>
              <select className="mb-field" value={forShop} onChange={(e) => setForShop(e.target.value)}>
                <option value="">{tr`Barcha do'konlar`}</option>
                {linked.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {ready && (
            <p className="mb-effect" aria-live="polite">
              {effect > 0 ? tr`${label}: hamma do'konda sof foyda ${money(moneyView(report, null, tax, [...report.own, draft]).net)} so'm bo'ladi` : tr`Tanlangan davr foydasiga ta'sir qilmaydi`}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--lg" disabled={!ready || busy}>{tr`Qo'shish`}</button>
        </form>
      )}
    </>
  );
}
