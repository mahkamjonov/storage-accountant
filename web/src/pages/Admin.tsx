// "Boshqaruv": faqat Sellerbox adminlariga. Obuna paketlarining narxi va tarkibi, VIP (hammasi bepul) foydalanuvchilar.
// Kim adminligini bot tekshiradi; menyuda ko'rinishi `TariffView.admin` dan.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useId, useRef, useState } from 'react';
import {
  MAX_STAFF, MAX_VIP_NOTE, packageErrors, TARIFF_IDS, TARIFF_NAME, TARIFF_PAGE_NAME, TARIFF_PAGES,
  type Packages, type TariffId, type TariffPlan, type Vip, type VipPerson, type VipsView,
} from '../../../domain/index.ts';
import '../admin.css';
import { api } from '../api.ts';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, ErrorBox, SearchInput, SkeletonList } from '../components/ui.tsx';
import { money, num } from '../format.ts';
import { setPackages } from '../packages.ts';
import { dateOf } from '../tariffText.ts';

const errorOf = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

export function AdminPage() {
  const [tab, setTab] = useState<'packages' | 'vip'>('packages');
  const [packages, setSaved] = useState<Packages | null>(null);
  const [people, setPeople] = useState<VipsView | null>(null);
  const [error, setError] = useState<Error | null>(null);
  async function load() {
    setError(null);
    try {
      // Avval VIP ro'yxati: admin bo'lmagan odamga server shu yerda rad javobini beradi.
      const view = await api.vips('');
      const saved = await api.packages();
      setPeople(view);
      setSaved(saved.packages);
      setPackages(saved.packages);
    } catch (e) {
      setError(errorOf(e));
    }
  }
  useEffect(() => void load(), []);
  const TABS = [['packages', tr`Obuna paketlari`], ['vip', 'VIP']] as const;
  return (
    <div className="page admin">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Boshqaruv`}</h1>
          <p className="plan-header__sub">{tr`Bu sahifani faqat Sellerbox adminlari ko'radi.`}</p>
        </div>
      </header>
      {error ? <ErrorBox error={error} onRetry={() => void load()} /> : !packages || !people ? <SkeletonList rows={6} /> : (
        <>
          <div className="segmented segmented--fill admin__tabs" role="radiogroup" aria-label={tr`Boshqaruv`}>
            {TABS.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={id === tab} className={`segmented__option${id === tab ? ' is-active' : ''}`} onClick={() => setTab(id)}>{name}</button>)}
          </div>
          {/* Yozib qo'yilgan son bo'lim almashganda yo'qolmasin. */}
          <div hidden={tab !== 'packages'}><PackagesForm saved={packages} onSaved={(p) => { setSaved(p); setPackages(p); }} /></div>
          <div hidden={tab !== 'vip'}><Vips view={people} onView={setPeople} /></div>
        </>
      )}
    </div>
  );
}

// ---------- Paketlar ----------

/** Bitta tahrirlanadigan joy: sahifadagi nomi, birligi, o'qish va yozish. */
interface Field {
  key: string;
  label: string;
  hint?: string;
  unit: string;
  get: (p: Packages) => number;
  set: (p: Packages, n: number) => Packages;
}
interface Flag {
  key: string;
  label: string;
  /** Yuqoridagi sahifaning ichidagi ish. */
  inside?: boolean;
  get: (p: Packages) => boolean;
  set: (p: Packages, on: boolean) => Packages;
}
const change = (p: Packages, id: TariffId, part: Partial<TariffPlan>): Packages => ({ ...p, plans: { ...p.plans, [id]: { ...p.plans[id], ...part } } });
const SUM = tr`so'm`, COUNT = tr`ta`, DAYS = tr`kun`;

function numbersOf(id: TariffId, p: Packages): Field[] {
  const field = (name: 'price' | 'shops' | 'slots' | 'slotPrice' | 'trialDays', label: string, unit: string, hint?: string): Field => ({ key: `${id}.${name}`, label, unit, hint, get: (x) => x.plans[id][name], set: (x, n) => change(x, id, { [name]: n }) });
  // Saytda bitta egaga ko'pi bilan MAX_STAFF xodim: shu son — cheklanmagan degani.
  const staff: Field = { key: `${id}.staff`, label: tr`Xodimlar`, unit: COUNT, get: (x) => x.plans[id].staff ?? MAX_STAFF, set: (x, n) => change(x, id, { staff: n >= MAX_STAFF ? null : n }) };
  return [
    field('price', tr`Bir oyga`, SUM, id === 'start' ? tr`0 yozilsa, bepul` : undefined),
    // Bepul paketda sinaydigan narsa yo'q.
    ...(p.plans[id].price === 0 ? [] : [field('trialDays', tr`Bepul sinov`, DAYS, tr`0 yozilsa, sinov yo'q`)]),
    field('shops', tr`Do'konlar`, COUNT),
    staff,
    field('slots', tr`Taymslot, oyiga`, COUNT),
    field('slotPrice', tr`Undan ortig'i, har biri`, SUM),
  ];
}
/** Sahifalar va ularning ichidagi avtomatik ishlar. Sahifa yopilsa, ichidagisi ham o'chadi. */
const INSIDE = { sharhlar: ['replies', tr`Sharhlarga avtojavob`], aksiyalar: ['promos', tr`Aksiyaga avtomatik qo'shish`] } as const;
function flagsOf(id: TariffId, p: Packages): Flag[] {
  const own = (name: 'replies' | 'promos' | 'lost', label: string, inside = false): Flag => ({ key: `${id}.${name}`, label, inside, get: (x) => x.plans[id][name], set: (x, on) => change(x, id, { [name]: on }) });
  return [
    ...TARIFF_PAGES.flatMap((page): Flag[] => {
      const auto = page === 'sharhlar' || page === 'aksiyalar' ? INSIDE[page] : null;
      const open: Flag = {
        key: `${id}.${page}`, label: TARIFF_PAGE_NAME[page],
        get: (x) => !x.plans[id].closed.includes(page),
        set: (x, on) => change(x, id, { closed: TARIFF_PAGES.filter((c) => (c === page ? !on : x.plans[id].closed.includes(c))), ...(auto && !on && { [auto[0]]: false }) }),
      };
      return auto && open.get(p) ? [open, own(auto[0], auto[1], true)] : [open];
    }),
    own('lost', tr`Yo'qolgan tovarlar`),
  ];
}
const SHARED: Field[] = [
  { key: 'repliesPrice', label: tr`Obunasiz avtojavob, do'konga oyiga`, unit: SUM, get: (p) => p.repliesPrice, set: (p, n) => ({ ...p, repliesPrice: n }) },
  { key: 'refundDays', label: tr`Obuna pulini qaytarish muddati`, hint: tr`0 yozilsa, qaytarilmaydi`, unit: DAYS, get: (p) => p.refundDays, set: (p, n) => ({ ...p, refundDays: n }) },
  { key: 'off.3', label: tr`3 oyga olsa, arzonroq`, unit: '%', get: (p) => p.off[3], set: (p, n) => ({ ...p, off: { ...p.off, 3: n } }) },
  { key: 'off.12', label: tr`12 oyga olsa, arzonroq`, unit: '%', get: (p) => p.off[12], set: (p, n) => ({ ...p, off: { ...p.off, 12: n } }) },
];

/** Nima o'zgardi: tasdiqlash oynasida eski va yangi qiymati. */
function changesOf(old: Packages, next: Packages): [string, string][] {
  const say = (f: Field, p: Packages) => (f.unit === SUM ? tr`${money(f.get(p))} so'm` : f.unit === '%' ? `${num(f.get(p))}%` : num(f.get(p)));
  const yes = (on: boolean) => (on ? tr`bor` : tr`yo'q`);
  const list: [string, string][] = [];
  for (const id of TARIFF_IDS) {
    for (const f of numbersOf(id, next)) if (f.get(old) !== f.get(next)) list.push([`${TARIFF_NAME[id]}: ${f.label}`, tr`${say(f, old)} edi, ${say(f, next)} bo'ladi`]);
    for (const f of flagsOf(id, next)) if (f.get(old) !== f.get(next)) list.push([`${TARIFF_NAME[id]}: ${f.label}`, tr`${yes(f.get(old))} edi, ${yes(f.get(next))} bo'ladi`]);
  }
  for (const f of SHARED) if (f.get(old) !== f.get(next)) list.push([f.label, tr`${say(f, old)} edi, ${say(f, next)} bo'ladi`]);
  return list;
}

function PackagesForm({ saved, onSaved }: { saved: Packages; onSaved: (p: Packages) => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState(saved);
  const [asking, setAsking] = useState(false);
  const errors = packageErrors(draft);
  const changes = changesOf(saved, draft);
  const row = (f: Field) => <NumberRow key={f.key} field={f} value={f.get(draft)} error={errors[f.key]} onChange={(n) => setDraft((d) => f.set(d, n))} />;
  return (
    <div className="page admin">
      <div className="packs">
        {TARIFF_IDS.map((id) => (
          <section key={id} className="pack" aria-label={TARIFF_NAME[id]}>
            <h2>{TARIFF_NAME[id]}</h2>
            {numbersOf(id, draft).map(row)}
            <h3>{tr`Ochiq sahifalar`}</h3>
            {flagsOf(id, draft).map((f) => (
              <div key={f.key} className={`pack__row${f.inside ? ' is-inside' : ''}`}>
                <span>{f.label}</span>
                <button type="button" role="switch" className="switch" aria-checked={f.get(draft)} aria-label={`${TARIFF_NAME[id]}: ${f.label}`} onClick={() => setDraft((d) => f.set(d, !f.get(d)))}><span className="switch__thumb" /></button>
              </div>
            ))}
            <p>{tr`Ombor va Taymslotlar doim ochiq.`}</p>
          </section>
        ))}
        <section className="pack pack--shared" aria-labelledby="pack-shared">
          <h2 id="pack-shared">{tr`Umumiy narxlar`}</h2>
          <div>{SHARED.map(row)}</div>
        </section>
      </div>
      {changes.length > 0 && (
        <div className="admin__save" role="status">
          <span>{Object.keys(errors).length ? tr`Qizil yozilgan joylarni to'g'rilang` : tr`${num(changes.length)} ta o'zgarish saqlanmagan`}</span>
          <button type="button" className="btn btn--secondary" onClick={() => setDraft(saved)}>{tr`Bekor qilish`}</button>
          <button type="button" className="btn btn--primary" disabled={Object.keys(errors).length > 0} onClick={() => setAsking(true)}>{tr`Saqlash`}</button>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        title={tr`Paketlarni o'zgartirasizmi?`}
        confirmLabel={tr`O'zgartirish`}
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          const { packages } = await api.savePackages(draft);
          onSaved(packages);
          setDraft(packages);
          setAsking(false);
          toast.show({ tone: 'ok', message: tr`Paketlar yangilandi` });
        }}
      >
        <ul className="admin__changes">{changes.map(([name, text]) => <li key={name}><span>{name}</span><b>{text}</b></li>)}</ul>
        {saved.plans.start.price === 0 && draft.plans.start.price > 0 && <p className="admin__warn">{tr`Start pullik bo'ladi. Obuna olmagan hamma odamda bitta do'kon, Ombor va Taymslotlar ochiq qoladi, boshqa sahifalar yopiladi.`}</p>}
        <p>{tr`Saytda darrov ko'rinadi. Pullik obunasi borlar muddati tugaguncha eski shartida qoladi, bepul Start'dagilarga o'zgarish darrov ta'sir qiladi.`}</p>
      </ConfirmDialog>
    </div>
  );
}

function NumberRow({ field, value, error, onChange }: { field: Field; value: number; error?: string; onChange: (n: number) => void }) {
  const id = useId();
  const [typing, setTyping] = useState(false);
  const empty = !Number.isFinite(value);
  return (
    <div className="pack__row">
      <label htmlFor={id}>{field.label}{field.hint && <small>{field.hint}</small>}</label>
      <div className="pack__num">
        <input
          id={id} className={`input${field.unit === SUM ? '' : ' is-small'}`} inputMode="numeric" autoComplete="off"
          value={empty ? '' : typing ? String(value) : money(value)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined}
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
            onChange(digits ? Number(digits) : NaN);
          }}
        />
        <span>{field.unit}</span>
      </div>
      {error && <p className="field-error" id={`${id}-e`}>{error}</p>}
    </div>
  );
}

// ---------- VIP ----------

const nameOf = (p: VipPerson) => p.name || (p.username ? `@${p.username}` : tr`Ismi yozilmagan`);
const detailsOf = (p: VipPerson) => [p.name && p.username && `@${p.username}`, `ID ${p.id}`].filter(Boolean).join(', ');
const shopsOf = (p: VipPerson) => (p.shops.length ? tr`Do'konlari: ${p.shops.join(', ')}` : tr`Do'kon ulamagan`);

function Vips({ view, onView }: { view: VipsView; onView: (v: VipsView) => void }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<VipPerson[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [giving, setGiving] = useState<VipPerson | Vip | null>(null);
  const [taking, setTaking] = useState<Vip | null>(null);
  const run = useRef(0);
  const text = q.trim();
  const enough = text.length > 1;

  useEffect(() => {
    const mine = ++run.current;
    setError(null);
    if (!enough) return setFound(null);
    const t = window.setTimeout(() => {
      api.vips(text).then(
        (v) => { if (mine === run.current) { setFound(v.found); onView(v); } },
        (e) => { if (mine === run.current) setError(errorOf(e)); },
      );
    }, 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function save(input: { id: number; on: boolean; until?: number | null; note?: string | null }, message: string) {
    const v = await api.setVip({ ...input, q: enough ? text : '' });
    onView(v);
    if (enough) setFound(v.found);
    setGiving(null);
    setTaking(null);
    toast.show({ tone: 'ok', message });
  }

  return (
    <div className="vips">
      <section>
        <p>{tr`VIP foydalanuvchiga hamma sahifa ochiq, taymslot, avtojavob va obunadan pul olinmaydi. Balansidagi puliga tegilmaydi.`}</p>
        <SearchInput value={q} onChange={setQ} placeholder={tr`Ism, @username, ID yoki do'kon nomi`} />
        {error ? <ErrorBox error={error} /> : enough && (found === null ? <SkeletonList rows={2} /> : !found.length ? <p>{tr`Hech kim topilmadi. Odam avval saytga yoki botga kirgan bo'lishi kerak.`}</p> : (
          <ul>
            {found.map((p) => (
              <li key={p.id} className="vip">
                <div className="vip__who"><strong>{nameOf(p)}<small>{detailsOf(p)}</small></strong><small>{shopsOf(p)}</small><small>{tr`Obunasi: ${TARIFF_NAME[p.plan]}`}</small></div>
                <div className="vip__act">{p.admin ? tr`Admin, unga doim bepul` : p.vip ? 'VIP' : <button type="button" className="btn btn--primary btn--sm" onClick={() => setGiving(p)}>{tr`VIP qilish`}</button>}</div>
              </li>
            ))}
          </ul>
        ))}
      </section>
      <section>
        <h2>{view.vips.length ? tr`${num(view.vips.length)} ta VIP foydalanuvchi` : tr`Hali VIP foydalanuvchi yo'q`}</h2>
        {view.vips.length > 0 && (
          <ul>
            {view.vips.map((p) => (
              <li key={p.id} className="vip">
                <div className="vip__who">
                  <strong>{nameOf(p)}<small>{detailsOf(p)}</small></strong>
                  <small>{shopsOf(p)}</small>
                  <small>{p.until ? tr`${dateOf(p.until)} kunigacha` : tr`Muddatsiz`}{p.note && `. ${p.note}`}</small>
                </div>
                <div className="vip__act">
                  <button type="button" className="text-link" onClick={() => setGiving(p)}>{tr`Muddatini o'zgartirish`}</button>
                  <button type="button" className="text-link" onClick={() => setTaking(p)}>{tr`VIPni olib tashlash`}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {giving && <GiveDialog person={giving} onClose={() => setGiving(null)} onSave={(until, note) => save({ id: giving.id, on: true, until, note }, tr`${nameOf(giving)} endi VIP`)} />}
      {taking && (
        <ConfirmDialog open danger title={tr`${nameOf(taking)} VIPdan chiqarilsinmi?`} confirmLabel={tr`VIPni olib tashlash`} onClose={() => setTaking(null)} onConfirm={() => save({ id: taking.id, on: false }, tr`${nameOf(taking)} VIPdan chiqarildi`)}>
          <p>{tr`Shu zahoti o'z obunasiga qaytadi, keyingi xizmatlar pullik bo'ladi. Do'konlari va ma'lumotlari o'chmaydi.`}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

const TERMS: [number | null, string][] = [[null, tr`Muddatsiz`], [1, tr`1 oy`], [3, tr`3 oy`], [12, tr`1 yil`]];
function monthsLater(months: number): number {
  const d = new Date(), day = d.getDate();
  d.setMonth(d.getMonth() + months);
  // 31-yanvar + 1 oy — fevralning oxiri, mart emas.
  if (d.getDate() !== day) d.setDate(0);
  return d.getTime();
}

function GiveDialog({ person, onClose, onSave }: { person: VipPerson | Vip; onClose: () => void; onSave: (until: number | null, note: string | null) => Promise<void> }) {
  const [months, setMonths] = useState<number | null>(null);
  const [note, setNote] = useState('note' in person ? person.note ?? '' : '');
  const id = useId();
  return (
    <ConfirmDialog open title={tr`${nameOf(person)} VIP bo'lsinmi?`} confirmLabel={tr`VIP qilish`} onClose={onClose} onConfirm={() => onSave(months === null ? null : monthsLater(months), note.trim() || null)}>
      <div className="vip-terms" role="radiogroup" aria-label={tr`Qancha muddatga`}>
        {TERMS.map(([m, name]) => <button key={name} type="button" role="radio" aria-checked={m === months} onClick={() => setMonths(m)}>{name}</button>)}
      </div>
      <p>{months === null ? tr`Siz olib tashlaguningizcha hammasi ochiq va bepul.` : tr`${dateOf(monthsLater(months))} kunigacha hammasi ochiq va bepul, keyin o'z obunasiga qaytadi.`}</p>
      <div className="field">
        <label className="field-label" htmlFor={id}>{tr`Izoh`} <span className="optional">{tr`faqat adminlarga ko'rinadi`}</span></label>
        <input id={id} className="input" value={note} maxLength={MAX_VIP_NOTE} onChange={(e) => setNote(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}
