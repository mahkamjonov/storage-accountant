// Qachon olib boriladi: yangi nakladnoy uchun (Ta'minlashlardan) yoki borining vaqtini o'zgartirish. Hammasi bitta ekranda, surilmasdan.
// Bo'sh kun bosilsa soatlari chiqadi, band kun bosilsa taymslot qidirishga qo'shiladi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { addDays, type Supply, type SupplyAccess, type SupplyLine, type SupplySlot } from '../../../../domain/index.ts';
import { api, ApiError } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ErrorBox, SkeletonList } from '../../components/ui.tsx';
import { money, num } from '../../format.ts';
import { useAsync, useMediaQuery } from '../../hooks.ts';
import { useShop } from '../../shop.tsx';
import { AccessDialog } from './AccessDialog.tsx';
import { goodsOf, groupBy, Photos } from './bits.tsx';
import { dateOf, dayFull, dayNum, daysText, dayText, hours, isLate, monthOf, until, WEEK, weekday } from './dates.ts';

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
  const back = () => (id ? navigate(`/taminot/${shopId}/${id}`, { replace: true, state: { from: state.from } }) : navigate(`/taminot${state.query ?? ''}`));
  const d = data.data;
  const shopName = shops.find((s) => s.id === shopId)?.name ?? tr`Do'kon`;

  return (
    <div className="page when">
      <header className="when__head">
        <button type="button" className="icon-btn" aria-label={id ? tr`Nakladnoyga qaytish` : tr`Ta'minlashlarga qaytish`} onClick={back}><Icon name="back" size={20} /></button>
        <h1 className="plan-header__title">{tr`Qachon olib borasiz?`}</h1>
        {state.groups && (state.total ?? 1) > 1 && <span>{tr`${state.total! - state.groups.length + 1}-nakladnoy, jami ${state.total!} ta: ${shopName}`}</span>}
      </header>
      {data.error ? (
        <div className="when__error">
          <ErrorBox error={data.error} onRetry={data.reload} />
          {!id && <button type="button" className="btn btn--secondary" onClick={() => navigate(`/taminot${state.query ?? ''}`, { state: { excel: true } })}><Icon name="download" size={18} />{tr`Excel faylini olish`}</button>}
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
  slots,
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
  // Keng ekranda ikki oy yonma-yon, torda bittadan.
  const wide = useMediaQuery('(min-width: 700px)');
  const today = dateOf(Date.now());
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
  const months = useMemo(() => [...new Set(days.map((d) => d.date.slice(0, 7)))], [days]);
  const nearest = useMemo(() => days.filter((d) => d.slots.length).slice(0, 3), [days]);
  // Vaqti bor nakladnoyga taymslot qidirilmaydi: Uzum uni band deb hisoblaydi.
  const canSearch = !supply?.hasTime;
  const [searching, setSearching] = useState(canSearch && (state.search === true || nearest.length === 0));
  const [slot, setSlot] = useState<SupplySlot | null>(nearest[0]?.slots[0] ?? null);
  const [wanted, setWanted] = useState<string[]>((state.search && supply?.search?.days.filter((d) => d >= today)) || []);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<'main' | 'later' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(crypto.randomUUID());
  // Ro'yxat yangilansa (vaqt band bo'lib qolgan), tanlov hali borligiga ishonch hosil qilinadi.
  useEffect(() => {
    setSlot((s) => (s && slots.some((x) => x[0] === s[0]) ? s : (nearest[0]?.slots[0] ?? null)));
  }, [slots, nearest]);

  const lowBalance = access.price > 0 && !access.free && access.short > 0;
  // Botda balans to'ldirib qaytilsa, yangi balans o'zi ko'rinadi.
  useEffect(() => {
    if (!lowBalance) return;
    const f = () => document.visibilityState === 'visible' && onStale();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [lowBalance, onStale]);

  const day = slot && dateOf(slot[0]);
  const units = lines.length ? lines.reduce((n, l) => n + l.quantity, 0) : (supply?.units ?? 0);
  const last = Math.max(0, months.length - (wide ? 2 : 1));
  const at = Math.min(page, last);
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
  // Kunning o'zi nima bo'lishini hal qiladi: bo'sh kun soatlarini ochadi, band kun qidiruvga qo'shiladi.
  const press = (d: Day) => {
    if (d.slots.length) return pick(d.slots[0]!);
    setWanted((w) => (!searching ? [d.date] : w.includes(d.date) ? w.filter((x) => x !== d.date) : [...w, d.date]));
    setSearching(true);
    setError(null);
  };

  // Sahifa surilmasin: kun balandligi shu oylardagi eng ko'p haftaga qarab bo'linadi (telefonda o'tgan haftalar chiqmaydi).
  const monday = addDays(today, -weekday(today));
  const cellsOf = (m: string) => {
    const [y, n] = m.split('-').map(Number) as [number, number];
    return Array.from({ length: new Date(y, n, 0).getDate() }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`).filter((date) => date >= monday);
  };
  const visible = months.slice(at, at + (wide ? 2 : 1));
  const weeks = Math.max(...visible.map((m) => { const c = cellsOf(m); return Math.ceil((weekday(c[0]!) + c.length) / 7); }));

  const month = (m: string) => {
    const cells = cellsOf(m);
    return (
      <div key={m} className="month">
        <h2>{monthOf(cells[0]!)} {m.slice(0, 4)}</h2>
        <div className="month__grid" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
        <div className="month__grid">
          {cells.map((date, i) => {
            const d = byDate.get(date);
            const style = i === 0 ? { gridColumnStart: weekday(date) + 1 } : undefined;
            const free = Boolean(d?.slots.length);
            if (!d || (!free && !canSearch)) return <span key={date} className="day is-off" style={style}>{dayNum(date)}</span>;
            const on = free ? !searching && date === day : searching && wanted.includes(date);
            return (
              <button key={date} type="button" style={style} className={`day ${free ? 'is-free' : 'is-busy'}`} aria-pressed={on} aria-label={`${dayFull(date)}, ${free ? tr`bo'sh vaqt bor` : tr`band, Slotbox joy qidiradi`}`} onClick={() => press(d)}>
                {dayNum(date)}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const main = searching ? (wanted.length ? tr`Qidirishni boshlash` : tr`Kunni belgilang`) : !slot ? tr`Kunni tanlang` : supply ? tr`Vaqtni saqlash` : tr`Nakladnoy yaratish`;
  const price = !costs ? null : access.free ? tr`Birinchi taymslot tekin.` : tr`Joy topilsa ${money(access.price)} so'm, balansda ${money(access.balance)} so'm.`;

  return (
    <div className="when__grid" style={{ '--weeks': weeks } as CSSProperties}>
      <div className="when__main">
        <div className="near">
          {nearest.map((d) => {
            const s = d.slots[0]!;
            return (
              <button key={d.date} type="button" className="near__card" aria-pressed={!searching && slot?.[0] === s[0]} onClick={() => pick(s)}>
                <span>{until(d.date)}</span>
                <strong>{dayText(d.date)}</strong>
                <b>{hours(s)}</b>
              </button>
            );
          })}
          {canSearch && (
            <button type="button" className="near__card near__card--find" aria-pressed={searching} onClick={() => setSearching(true)}>
              <span><Icon name="search" size={18} />{tr`Taymslot qidirish`}</span>
              <strong>{tr`Binafsha kunlar band`}</strong>
              <b>{tr`Taymslotni qidirib, ilib olamiz`}</b>
            </button>
          )}
        </div>

        <section className="cal" aria-label={tr`Kunni tanlang`}>
          <button type="button" className="cal__nav cal__nav--prev" aria-label={tr`Oldingi oy`} disabled={at === 0} onClick={() => setPage(at - 1)}><Icon name="chevron" size={20} /></button>
          <button type="button" className="cal__nav cal__nav--next" aria-label={tr`Keyingi oy`} disabled={at >= last} onClick={() => setPage(at + 1)}><Icon name="chevron" size={20} /></button>
          <div className="cal__months">{visible.map(month)}</div>
          <p className="cal__key">
            <span><i className="is-free">7</i>{tr`Bo'sh vaqt bor`}</span>
            {canSearch ? <span><i className="is-busy">7</i>{tr`Band, Slotbox joy qidiradi`}</span> : <span><i className="is-off">7</i>{tr`Band`}</span>}
          </p>
          <div className="cal__pick" aria-live="polite">
            {searching ? (
              <>
                <h2>{wanted.length ? daysText(wanted) : tr`Qaysi kunlari bora olasiz?`}</h2>
                <p>{wanted.length ? tr`Joy ${num(access.searchHours)} soat qidiriladi. Topilsa, band qilib Telegram'da yozamiz.` : tr`Binafsha kunlarni bosing, bir nechta bo'lsa ham mayli.`}</p>
              </>
            ) : slot ? (
              <>
                <h2>{dayFull(day!)}</h2>
                <div className="hours" role="radiogroup" aria-label={tr`Soatni tanlang`}>
                  {byDate.get(day!)!.slots.map((s) => (
                    <button key={s[0]} type="button" role="radio" aria-checked={slot[0] === s[0]} className="hour" onClick={() => pick(s)}>{hours(s)}</button>
                  ))}
                </div>
              </>
            ) : (
              <h2>{tr`Hozir bo'sh vaqt yo'q`}</h2>
            )}
          </div>
        </section>
      </div>

      <aside className="sum" aria-label={tr`Nakladnoy`}>
        <Photos goods={goods} />
        <p className="sum__units"><strong>{tr`${num(units)} dona`}</strong> {lines.length > 0 && tr`${num(lines.length)} ta SKU, `}{shopName}</p>
        <dl>
          {stock && <div className="sum__where"><dt>{tr`Qayerga`}</dt><dd>{stock.title}</dd></div>}
          <div>
            <dt>{searching ? tr`Qidiriladigan kunlar` : tr`Qachon`}</dt>
            <dd>{searching ? (wanted.length ? daysText(wanted) : tr`Belgilanmagan`) : slot ? `${dayText(day!)}, ${hours(slot)}` : tr`Tanlanmagan`}</dd>
          </div>
        </dl>
        {searching && (price || !supply) && (
          <p className="sum__note">
            {!supply && tr`Nakladnoy hozir yaratiladi, vaqti topilgach yoziladi. `}
            {price && <b>{price}</b>}
          </p>
        )}
        {!searching && supply?.slot && isLate(supply.slot[0]) && <p className="sum__note is-warn">{tr`Olib borishga 2 kundan kam qoldi. Uzum vaqt o'zgartirilgani uchun jarima olishi mumkin.`}</p>}
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="sum__go">
          <p aria-hidden="true"><b>{tr`${num(units)} dona`}{stock?.title && `, ${stock.title}`}</b>{searching ? (price ?? (wanted.length ? daysText(wanted) : '')) : slot ? `${dayText(day!)}, ${hours(slot)}` : ''}</p>
          {short && access.topUpUrl ? (
            <a className="btn btn--invoice" href={access.topUpUrl} target="_blank" rel="noopener noreferrer">{tr`Balansni to'ldirish`}</a>
          ) : (
            <button type="button" className="btn btn--invoice" disabled={busy !== null || (searching ? !wanted.length : !slot) || (!supply && !stock)} onClick={() => void go('main')}>
              {busy === 'main' ? (supply ? tr`Saqlanmoqda…` : tr`Yaratilmoqda…`) : main}
            </button>
          )}
          {!supply && (
            <button type="button" className="btn btn--ghost" disabled={busy !== null || !stock} onClick={() => void go('later')}>
              {busy === 'later' ? tr`Yaratilmoqda…` : wide ? tr`Vaqtni keyinroq tanlash` : tr`Vaqtsiz yaratish`}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
