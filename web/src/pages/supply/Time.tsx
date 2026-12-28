// Qachon olib boriladi: yangi nakladnoy uchun (Ta'minlashlardan) yoki borining vaqtini o'zgartirish. Hammasi bitta ekranda, surilmasdan.
// Hamma kun bir xil ko'rinadi. Tanlangan kunda bo'sh vaqt bormi yoki taymslotni biz qidiramizmi, yonidagi blokda aytiladi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { addDays, searchRoom, type Supply, type SupplyAccess, type SupplyLine, type SupplySlot } from '../../../../domain/index.ts';
import { api, ApiError } from '../../api.ts';
import { BoxMark } from '../../components/Brand.tsx';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ErrorBox, SkeletonList } from '../../components/ui.tsx';
import { money, num } from '../../format.ts';
import { useAsync, useMediaQuery } from '../../hooks.ts';
import { useShop } from '../../shop.tsx';
import { AccessDialog } from './AccessDialog.tsx';
import { goodsOf, groupBy, Photos } from './bits.tsx';
import { dateOf, dayFull, dayNum, daysText, dayText, hours, isLate, monthOf, WEEK, weekday } from './dates.ts';

export interface SupplyGroup {
  shopId: string;
  lines: SupplyLine[];
}
export interface TimeState {
  /** Navbatdagi nakladnoylar: har do'konga (va har 100 ta SKU'ga) bittadan. */
  groups?: SupplyGroup[];
  total?: number;
  /** Ta'minlashlar Telegram xabaridan ochilgan bo'lsa, orqaga o'sha ro'yxatga qaytiladi. */
  query?: string;
  /** Mavjud nakladnoyda: qidiruv kunlarini o'zgartirish. */
  search?: boolean;
  /** Nakladnoy Taymslotlar sahifasidan ochilgan: keyin ham o'sha yerga qaytiladi. */
  from?: 'taymslot';
}

/** Kalendar shuncha hafta ko'rsatadi, qolgani o'q bilan: hammasi bitta ekranda tursin. */
const WEEKS = 5;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function TimePage() {
  const { shopId, id } = useParams();
  const state = useLocation().state as TimeState | null;
  const group = state?.groups?.[0];
  const target = shopId ?? group?.shopId;
  if (!target || (!id && !group?.lines.length)) return <Navigate to="/taminot" replace />;
  return <Loader key={`${target}:${id ?? state!.groups!.length}`} shopId={target} id={id} state={state ?? {}} />;
}

function Loader({ shopId, id, state }: { shopId: string; id?: string; state: TimeState }) {
  const navigate = useNavigate();
  const { shops } = useShop();
  const lines = state.groups?.[0]?.lines;
  const data = useAsync(async () => {
    const access = await api.supplyAccess(shopId);
    if (!access.connected) return { access, supply: null, slots: null };
    const supply = id ? (await api.supply(shopId, id)).supply : null;
    return { access, supply, slots: await api.supplySlots(shopId, supply ? { invoiceId: supply.id } : { lines: lines! }) };
  }, []);
  const back = () => (id ? navigate(`/taminot/${shopId}/${id}`, { replace: true, state: { from: state.from } }) : navigate(`/taminot/yangi${state.query ?? ''}`));
  const d = data.data;
  const shopName = shops.find((s) => s.id === shopId)?.name ?? tr`Do'kon`;

  return (
    <div className="page when sb">
      <header className="when__head">
        <button type="button" className="icon-btn" aria-label={id ? tr`Nakladnoyga qaytish` : tr`Ta'minlashlarga qaytish`} onClick={back}><Icon name="back" size={20} /></button>
        <h1 className="plan-header__title">{tr`Qachon olib borasiz?`}</h1>
        {state.groups && (state.total ?? 1) > 1 && <span>{tr`${state.total! - state.groups.length + 1}-nakladnoy, jami ${state.total!} ta: ${shopName}`}</span>}
        <p>{tr`Kunni tanlang: bo'sh vaqti bo'lsa soatini olasiz, bo'lmasa taymslotni biz qidiramiz.`}</p>
      </header>
      {data.error ? (
        <div className="when__error">
          <ErrorBox error={data.error} onRetry={data.reload} />
          {!id && <button type="button" className="btn btn--secondary" onClick={() => navigate(`/taminot/yangi${state.query ?? ''}`, { state: { excel: true } })}><Icon name="download" size={18} />{tr`Excel faylini olish`}</button>}
        </div>
      ) : !d ? (
        <SkeletonList rows={6} />
      ) : !d.slots ? (
        <AccessDialog shopId={shopId} shopName={shopName} phone={d.access.phone} onClose={back} onReady={data.reload} />
      ) : (
        <Picker shopId={shopId} shopName={shopName} access={d.access} supply={d.supply} lines={d.supply?.lines ?? lines ?? []} stock={d.slots.stock} slots={d.slots.slots} state={state} onStale={data.reload} />
      )}
    </div>
  );
}

interface Day {
  date: string;
  slots: SupplySlot[];
}

function Picker({
  shopId,
  shopName,
  access,
  supply,
  lines,
  stock,
  slots: open,
  state,
  onStale,
}: {
  shopId: string;
  shopName: string;
  access: SupplyAccess;
  supply: Supply | null;
  lines: SupplyLine[];
  stock: { id: number; title: string | null; address: string | null } | null;
  slots: SupplySlot[];
  state: TimeState;
  onStale: () => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const products = useAsync(() => api.products({ all: true }), []);
  const goods = useMemo(() => goodsOf(products.data?.products ?? [], lines), [products.data, lines]);
  const wide = useMediaQuery('(min-width: 700px)');
  const today = dateOf(Date.now());
  // Nakladnoyning hozirgi vaqti yangi tanlov sifatida taklif qilinmaydi.
  const current = supply?.slot ?? null;
  const slots = useMemo(() => open.filter((s) => s[0] !== current?.[0]), [open, current]);
  const days = useMemo(() => {
    const free = groupBy([...slots].sort((a, b) => a[0] - b[0]), (s) => dateOf(s[0]));
    const [y, m] = today.split('-').map(Number) as [number, number];
    // Kelasi oy oxirigacha; Uzum undan keyingi vaqtlarni ochgan bo'lsa — o'shangacha.
    const next = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const last = [next, ...free.keys()].sort().at(-1)!;
    const all: Day[] = [];
    for (let date = today; date <= last; date = addDays(date, 1)) all.push({ date, slots: free.get(date) ?? [] });
    return all;
  }, [slots, today]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const nearest = useMemo(() => days.find((d) => d.slots.length)?.slots[0] ?? null, [days]);
  // Vaqti bor nakladnoyni bot joy topgandagina ko'chiradi (Uzumda eski vaqti turadi), lekin qidirilayotganda sahifada eski vaqt yozilmaydi.
  const room = searchRoom(supply, Date.now());
  const canSearch = room > 0;
  /** Yangi nakladnoyda eng yaqin vaqt oldindan tanlangan; borini o'zgartirishda kunni odamning o'zi tanlaydi. */
  const start = supply?.hasTime ? null : nearest;
  const [searching, setSearching] = useState(canSearch && (state.search === true || !nearest));
  const [slot, setSlot] = useState<SupplySlot | null>(start);
  const [wanted, setWanted] = useState<string[]>((state.search && supply?.search?.days.filter((d) => d >= today)) || []);
  /** Bo'sh vaqti yo'q va qidirib ham bo'lmaydigan kun bosilgan. */
  const [closed, setClosed] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<'main' | 'later' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(crypto.randomUUID());
  // Ro'yxat yangilansa (vaqt band bo'lib qolgan), tanlov hali borligiga ishonch hosil qilinadi.
  useEffect(() => {
    setSlot((s) => (s && slots.some((x) => x[0] === s[0]) ? s : start));
  }, [slots, start]);

  const lowBalance = access.price > 0 && !access.free && !access.package && access.short > 0;
  // Botda balans to'ldirib qaytilsa, yangi balans o'zi ko'rinadi.
  useEffect(() => {
    if (!lowBalance) return;
    const f = () => document.visibilityState === 'visible' && onStale();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [lowBalance, onStale]);

  // Past ekranda tanlangan kunning izohi pastki panel ostida qolmasin.
  const pickRef = useRef<HTMLElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (touched.current) pickRef.current?.scrollIntoView({ block: 'nearest' });
  }, [slot, wanted, searching]);

  const day = slot && dateOf(slot[0]);
  const units = lines.length ? lines.reduce((n, l) => n + l.quantity, 0) : (supply?.units ?? 0);
  const costs = searching && access.price > 0 && supply?.search?.state !== 'active';
  const short = costs && lowBalance;

  /** Javob kechiksa, o'sha so'rov qayta yuboriladi: bot bir xil raqamli so'rovga ikkinchi nakladnoy yaratmaydi. */
  async function create(pick: { timeFrom?: number; days?: string[] }): Promise<Supply> {
    for (let i = 0; ; i++) {
      try {
        return (await api.createSupply(shopId, { requestId: request.current, stockId: stock!.id, lines, ...pick })).supply;
      } catch (e) {
        const again = e instanceof ApiError && (e.code === 'SUPPLY_WAIT' || e.code === 'OFFLINE' || e.status === 504 || (e.status === 502 && e.code === 'UNKNOWN'));
        if (!again) request.current = crypto.randomUUID();
        if (!again || i >= 5) throw e;
        await wait(1500);
      }
    }
  }

  async function go(what: 'main' | 'later') {
    if (busy) return;
    setBusy(what);
    setError(null);
    const find = what === 'main' && searching ? [...wanted].sort() : undefined;
    const time = what === 'main' && !searching ? slot![0] : undefined;
    try {
      if (supply) {
        await (find ? api.searchSupplyTime(shopId, supply.id, find) : api.setSupplyTime(shopId, supply.id, time!));
        navigate(`/taminot/${shopId}/${supply.id}`, { replace: true, state: { from: state.from } });
        return;
      }
      const made = await create({ timeFrom: time, days: find });
      const rest = state.groups!.slice(1);
      if (rest.length) {
        toast.show({ tone: 'ok', message: tr`№ ${made.number} yaratildi. Endi keyingi nakladnoy vaqtini tanlang.` });
        navigate('/taminot/vaqt', { replace: true, state: { groups: rest, total: state.total, query: state.query } satisfies TimeState });
      } else {
        navigate(`/taminot/${shopId}/${made.id}`, { replace: true, state: { fresh: true, noSearch: Boolean(find) && made.search?.state !== 'active' } });
      }
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : String(e));
      if (e instanceof ApiError && e.code === 'SLOT_TAKEN') onStale();
    }
  }

  const pick = (s: SupplySlot) => {
    setSearching(false);
    setSlot(s);
    setError(null);
  };
  // Kunning o'zi nima bo'lishini hal qiladi: vaqti bor kun soatlarini ochadi, qolgani qidiruvga qo'shiladi.
  const press = (d: Day) => {
    touched.current = true;
    setClosed(null);
    if (d.slots.length) return pick(d.slots[0]!);
    if (!canSearch) {
      setSlot(null);
      setClosed(d.date);
      return setError(null);
    }
    const next = !searching ? [d.date] : wanted.includes(d.date) ? wanted.filter((x) => x !== d.date) : [...wanted, d.date];
    setWanted(next);
    if (supply?.hasTime) setSlot(null);
    // Oxirgi belgisi olindi: eng yaqin bo'sh vaqtga qaytiladi.
    setSearching(next.length > 0 || !nearest);
    setError(null);
  };

  // Oylarga bo'linmagan yaxlit kalendar, shu haftadan boshlab. Oxirgi sahifa ham to'liq chiqadi: balandlik sakramaydi.
  const monday = addDays(today, -weekday(today));
  const total = Math.ceil((weekday(today) + days.length) / 7);
  const rows = Math.min(WEEKS, total);
  const last = Math.ceil(total / rows) - 1;
  const at = Math.min(page, last);
  const first = addDays(monday, Math.min(at * rows, total - rows) * 7);
  const dates = Array.from({ length: rows * 7 }, (_, i) => addDays(first, i));
  const title = [...new Set(dates.filter((d) => byDate.has(d)).map(monthOf))].join(' – ');

  const cell = (date: string) => {
    const d = byDate.get(date);
    const newMonth = date.endsWith('-01');
    const label = !newMonth ? dayNum(date) : <>{dayNum(date)}<i>{monthOf(date).slice(0, 3)}</i></>;
    if (!d) return <span key={date} className="when-day is-off" aria-hidden="true">{dayNum(date)}</span>;
    const on = searching ? wanted.includes(date) : date === (day ?? closed);
    return (
      <button key={date} type="button" className="when-day" aria-pressed={on} aria-label={dayFull(date)} onClick={() => press(d)}>
        <b>{label}</b>
      </button>
    );
  };

  const main = searching ? (wanted.length ? tr`Qidirishni boshlash` : tr`Kunni belgilang`) : !slot ? tr`Kunni tanlang` : supply ? tr`Vaqtni saqlash` : tr`Nakladnoy yaratish`;
  const price = !costs ? null : access.free ? tr`Birinchi taymslot tekin.` : access.package ? tr`Obunangiz ichida, pul yechilmaydi` : tr`${money(access.price)} so'm, joy topilsa`;

  return (
    <div className="when__grid" style={{ '--weeks': rows } as CSSProperties}>
      <div className="when__main">
        <section className="when-cal" aria-label={tr`Kunni tanlang`}>
          <header className="when-cal__head">
            <h2>{title}</h2>
            {last > 0 && (
              <span>
                <button type="button" className="when-cal__nav when-cal__nav--prev" aria-label={tr`Oldingi haftalar`} disabled={at === 0} onClick={() => setPage(at - 1)}><Icon name="chevron" size={20} /></button>
                <button type="button" className="when-cal__nav" aria-label={tr`Keyingi haftalar`} disabled={at >= last} onClick={() => setPage(at + 1)}><Icon name="chevron" size={20} /></button>
              </span>
            )}
          </header>
          <div className="when-cal__grid when-cal__week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="when-cal__grid">{dates.map(cell)}</div>
        </section>

        <section ref={pickRef} className={`pick${searching ? ' is-find' : ''}`} aria-live="polite">
          {searching ? (
            wanted.length ? (
              <>
                <h2>{wanted.length === 1 ? dayFull(wanted[0]!) : daysText(wanted)}</h2>
                <p className="pick__state is-find"><Icon name="search" size={18} />{tr`Bo'sh vaqt yo'q, taymslotni biz qidiramiz`}</p>
                <ol className="pick__steps" role="list">
                  {!supply && <li>{tr`Nakladnoy hozir yaratiladi`}</li>}
                  <li>{tr`Joyni ${num(Math.min(access.searchHours, room))} soat qidiramiz`}</li>
                  <li>{tr`Joy ochilsa, band qilib Telegram'da yozamiz`}</li>
                </ol>
                <p>{tr`Yana kun qo'shsangiz bo'ladi.`}</p>
              </>
            ) : (
              <>
                <h2>{tr`Qaysi kunlari bora olasiz?`}</h2>
                <p>{nearest ? tr`Kunlarni belgilang, bir nechta bo'lsa ham mayli. Joy ochilsa, band qilib beramiz.` : tr`Hozir ochiq vaqt yo'q. Kunlarni belgilang, joy ochilsa band qilib beramiz.`}</p>
              </>
            )
          ) : slot ? (
            <>
              <h2>{dayFull(day!)}</h2>
              <p className="pick__state is-free"><Icon name="check" size={18} />{tr`Bo'sh vaqt bor, soatini tanlang`}</p>
              <div className="hours" role="radiogroup" aria-label={tr`Soatni tanlang`}>
                {byDate.get(day!)!.slots.map((s) => (
                  <button key={s[0]} type="button" role="radio" aria-checked={slot[0] === s[0]} className="hour" onClick={() => pick(s)}>{hours(s)}</button>
                ))}
              </div>
            </>
          ) : closed ? (
            <><h2>{dayFull(closed)}</h2><p>{tr`Bu kunda bo'sh vaqt yo'q. Boshqa kunni tanlang.`}</p></>
          ) : (
            <><h2>{tr`Yangi kunni tanlang`}</h2><p>{tr`Bo'sh vaqti bor-yo'qligi shu yerda chiqadi.`}</p></>
          )}
        </section>
      </div>

      <aside className="sum sb-night" aria-label={tr`Nakladnoy`}>
        <Photos goods={goods} />
        <p className="sum__units"><strong>{tr`${num(units)} dona`}</strong> {lines.length > 0 && tr`${num(lines.length)} ta SKU, `}{shopName}</p>
        <dl>
          {stock && <div className="sum__where"><dt>{tr`Qayerga`}</dt><dd>{stock.title}</dd></div>}
          {current && !searching && <div><dt>{tr`Hozirgi vaqti`}</dt><dd>{dayText(dateOf(current[0]))}, {hours(current)}</dd></div>}
          <div>
            <dt>{searching ? tr`Qidiriladigan kunlar` : current ? tr`Yangi vaqti` : tr`Qachon`}</dt>
            <dd>{searching ? (wanted.length ? daysText(wanted) : tr`Belgilanmagan`) : slot ? `${dayText(day!)}, ${hours(slot)}` : tr`Tanlanmagan`}</dd>
          </div>
          {costs && <div><dt>{tr`Taymslot narxi`}</dt><dd>{access.free ? tr`Birinchisi tekin` : access.package ? tr`Obunangizdan, yana ${num(access.slots)} ta bor` : tr`${money(access.price)} so'm, joy topilsa`}</dd></div>}
          {costs && !access.free && !access.package && <div><dt>{tr`Balansingizda`}</dt><dd>{tr`${money(access.balance)} so'm`}</dd></div>}
        </dl>
        {current && isLate(current[0], searching ? Math.min(access.searchHours, room) : 0) && <p className="sum__note is-warn">{tr`Olib borishga oz qoldi. Vaqt oxirgi 2 kunda o'zgarsa, Uzum jarima olishi mumkin.`}</p>}
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="sum__go">
          <p aria-hidden="true"><b>{tr`${num(units)} dona`}{stock?.title && `, ${stock.title}`}</b>{searching ? (price ?? (wanted.length ? daysText(wanted) : '')) : slot ? `${dayText(day!)}, ${hours(slot)}` : ''}</p>
          {short && access.topUpUrl ? (
            <a className="btn sum__main" href={access.topUpUrl} target="_blank" rel="noopener noreferrer">{tr`Balansni to'ldirish`}</a>
          ) : (
            <button type="button" className="btn sum__main" disabled={busy !== null || (searching ? !wanted.length : !slot) || (!supply && !stock)} onClick={() => void go('main')}>
              {!supply && <BoxMark size={26} open={searching ? wanted.length > 0 : slot !== null} />}
              {busy === 'main' ? (supply ? tr`Saqlanmoqda…` : tr`Yaratilmoqda…`) : main}
            </button>
          )}
          {!supply && (
            <button type="button" className="btn sum__later" disabled={busy !== null || !stock} onClick={() => void go('later')}>
              {busy === 'later' ? tr`Yaratilmoqda…` : wide ? tr`Vaqtni keyinroq tanlash` : tr`Vaqtsiz yaratish`}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
