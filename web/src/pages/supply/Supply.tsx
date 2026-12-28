// Bitta nakladnoy: qachon va qayerga, olib borishgacha ikki ish (nakleyka, dalolatnoma), ichida nima bor. Kompyuterda bitta ekranga sig'adi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { SupplyStep } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ConfirmDialog, ErrorBox, SkeletonList } from '../../components/ui.tsx';
import { money, num } from '../../format.ts';
import { useAsync, useMediaQuery } from '../../hooks.ts';
import { useShop } from '../../shop.tsx';
import { justFound, useSearches } from '../../searches.tsx';
import { goodsOf, Label, Leaf, Pic, Sheet } from './bits.tsx';
import { dateOf, daysText, dayText, hours, isLate, until, weekName } from './dates.ts';
import { Checked, HuntLens } from './Hunt.tsx';
import { LabelsDialog } from './LabelsDialog.tsx';
import { canPrint, printPdf } from './pdf.ts';
import type { TimeState } from './Time.tsx';

/** Sahifada shu ikkisi. Oldingi 'box' ("Qutiga joylang") belgisi bazada bo'lishi mumkin: ko'rsatilmaydi, sanalmaydi. */
const STEPS: SupplyStep[] = ['qr', 'act'];

export function SupplyPage() {
  const { shopId = '', id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { shops } = useShop();
  const from = useLocation().state as { fresh?: boolean; noSearch?: boolean; from?: 'taymslot' } | null;
  const home = from?.from ? '/taymslotlar' : '/taminot';
  const state = useAsync(() => api.supply(shopId, id), [shopId, id]);
  const products = useAsync(() => api.products({ all: true }), []);
  const wide = useMediaQuery('(min-width: 1160px)');
  const [done, setDone] = useState<SupplyStep[]>([]);
  const [labels, setLabels] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<'act' | 'stop' | null>(null);
  const s = state.data?.supply;
  useEffect(() => {
    if (s) setDone(s.done);
  }, [s]);
  // Bot qidiruvni tugatgan (joy topilgan yoki muddati chiqqan) bo'lsa, nakladnoy qayta o'qiladi.
  const { data: live } = useSearches();
  const active = s?.search?.state === 'active';
  useEffect(() => {
    if (active && live && !live.active.some((a) => a.id === Number(id))) state.reload();
  }, [active, live, id, state.reload]);

  const shopName = shops.find((x) => x.id === shopId)?.name ?? '';
  const head = (
    <header className="supply__head">
      <button type="button" className="icon-btn" aria-label={from?.from ? tr`Taymslotlarga qaytish` : tr`Ta'minlashlarga qaytish`} onClick={() => navigate(home)}><Icon name="back" size={20} /></button>
      <h1 className="plan-header__title">{from?.fresh ? tr`Nakladnoy yaratildi` : tr`Nakladnoy`}</h1>
      {s && <p>№ {s.number}, {shopName}</p>}
      {s?.status === 'CREATED' && <button type="button" className="btn btn--secondary supply__cancel" aria-label={tr`Nakladnoyni bekor qilish`} onClick={() => setAsking(true)}><Icon name="close" size={18} /><span>{tr`Nakladnoyni bekor qilish`}</span><span>{tr`Bekor qilish`}</span></button>}
    </header>
  );
  if (!s) return <div className="page supply sb">{head}{state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={5} />}</div>;

  const goods = goodsOf(products.data?.products ?? [], s.lines ?? []);
  const first = goods[0]?.items[0];
  const units = s.units ?? (s.lines ?? []).reduce((n, l) => n + l.quantity, 0);
  const cost = goods.reduce((n, p) => n + p.items.reduce((m, i) => m + i.qty * (i.cost ?? 0), 0), 0);
  /** Tannarxi noma'lum dona: summaga kirmagan. */
  const noCost = units - goods.reduce((n, p) => n + p.items.reduce((m, i) => m + (i.cost === null ? 0 : i.qty), 0), 0);
  const day = s.slot && dateOf(s.slot[0]);
  const found = !active && justFound(live, s);
  const closed = s.status !== 'CREATED';
  const time = (t: TimeState = {}) => navigate(`/taminot/${shopId}/${id}/vaqt`, { state: { ...t, from: from?.from } satisfies TimeState });
  const fail = (e: unknown) => toast.show({ tone: 'error', message: e instanceof Error ? e.message : String(e) });

  function mark(key: SupplyStep, on: boolean) {
    const before = done;
    const next = on ? [...new Set([...done, key])] : done.filter((x) => x !== key);
    setDone(next);
    api.setSupplyDone(shopId, s!.id, next).catch((e: unknown) => {
      setDone(before);
      fail(e);
    });
  }
  async function act() {
    setBusy('act');
    try {
      printPdf((await api.supplyAct(shopId, s!.id)).pdf, `dalolatnoma-${s!.number}.pdf`);
      mark('act', true);
    } catch (e) {
      fail(e);
    }
    setBusy(null);
  }
  async function stop() {
    setBusy('stop');
    try {
      await api.stopSupplySearch(shopId, s!.id);
    } catch (e) {
      fail(e);
    }
    setBusy(null);
  }

  const step = (key: SupplyStep, art: ReactNode, title: string, text: ReactNode, action: ReactNode) => (
    <li key={key} className={`prep${done.includes(key) ? ' is-done' : ''}`}>
      <span className="prep__art">{art}</span>
      <div className="prep__text">
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="prep__do">
          {action}
          <button type="button" className="prep__check" role="checkbox" aria-checked={done.includes(key)} aria-label={tr`${title}: tayyor`} onClick={() => mark(key, !done.includes(key))}><i><Icon name="check" size={16} /></i>{tr`Tayyor`}</button>
        </div>
      </div>
    </li>
  );
  const left = STEPS.filter((k) => !done.includes(k)).length;
  const print = canPrint();
  const printIcon = <Icon name={print ? 'print' : 'download'} size={18} />;

  return (
    <div className="page supply sb">
      {head}
      <section className={`visit sb-night${active || found ? ' is-hunting' : ''}`} aria-live="polite">
        {active ? <HuntLens /> : <Leaf day={day} tone={s.hasTime ? undefined : 'warn'} />}
        <div className="visit__when">
          {active ? (
            <><strong>{tr`${daysText(s.search!.days)}ga joy qidiryapmiz`}</strong><p><Checked id={s.id} /></p><p>{tr`Joy ochilishi bilan band qilib, Telegram'da yozamiz.`}</p></>
          ) : found ? (
            <><strong>{tr`Joy topildi: ${dayText(day!)}, ${hours(s.slot!)}`}</strong><p>{tr`Vaqtni band qildik`}: {weekName(day!)}, {until(day!)}</p></>
          ) : s.slot ? (
            <><strong>{hours(s.slot)}</strong><p>{dayText(day!)}, {until(day!)}</p>{s.search?.state === 'timed_out' && <p>{tr`Boshqa vaqt topilmadi, shu vaqtingiz qoldi.`}</p>}</>
          ) : s.hasTime ? (
            <><strong>{tr`Vaqti tanlangan`}</strong><p>{tr`Aniq vaqtini Uzum kabinetida ko'rasiz.`}</p></>
          ) : from?.noSearch ? (
            <><strong>{tr`Qidiruv boshlanmadi`}</strong><p>{tr`Nakladnoy yaratildi, lekin taymslot qidirilmayapti. Kunlarni qayta belgilang.`}</p></>
          ) : s.search?.state === 'timed_out' ? (
            <><strong>{tr`Joy topilmadi`}</strong><p>{tr`${daysText(s.search.days)} uchun qidiruv tugadi. Davom ettiring yoki boshqa kun tanlang.`}</p></>
          ) : (
            <><strong>{tr`Vaqti tanlanmagan`}</strong><p>{tr`Uzum tovarni vaqti band qilingan nakladnoy bilan qabul qiladi.`}</p></>
          )}
          {!closed && (
            <div className="visit__actions">
              {s.hasTime && !active ? (
                s.updatesLeft === 0 ? <p>{tr`Uzum bu nakladnoy vaqtini boshqa o'zgartirtirmaydi.`}</p> : <button type="button" className="btn btn--secondary" onClick={() => time()}><Icon name="calendar" size={18} />{tr`Vaqtni o'zgartirish`}</button>
              ) : active ? (
                s.search!.mine && (
                  <>
                    <button type="button" className="btn btn--secondary" onClick={() => time({ search: true })}>{tr`Kunlarni o'zgartirish`}</button>
                    <button type="button" className="btn btn--ghost visit__stop" disabled={busy !== null} onClick={() => void stop()}>{busy === 'stop' ? tr`To'xtatilmoqda…` : tr`To'xtatish`}</button>
                  </>
                )
              ) : (
                <button type="button" className="btn btn--invoice" onClick={() => time({ search: s.search?.state === 'timed_out' || from?.noSearch })}>{s.search?.state === 'timed_out' ? tr`Davom ettirish` : tr`Vaqt tanlash`}</button>
              )}
            </div>
          )}
        </div>
        {s.stock && (
          <div className="visit__where">
            <span>{tr`Qayerga`}</span>
            <h2>{s.stock.title}</h2>
            {s.stock.address && <p>{s.stock.address}</p>}
          </div>
        )}
      </section>

      <div className="supply__grid">
        <section aria-labelledby="prep-title">
          <div className="supply__title">
            <h2 id="prep-title">{tr`Olib borishdan oldin`}</h2>
            <span className={`supply__left${left ? '' : ' is-done'}`}>{left ? tr`${left} ta ish qoldi` : tr`Hammasi tayyor`}</span>
          </div>
          <ul role="list" className="preps">
            {step('qr', <Label code={first?.code ?? ''} barcode={first?.barcode ?? ''} length={43} width={25} />, tr`QR nakleyka yopishtiring`, <>{tr`Har bir donaga bittadan, jami ${num(units)} ta.`}</>,
              <button type="button" className="btn btn--primary" disabled={!first} onClick={() => setLabels(true)}>{printIcon}<span>{print ? tr`Chop etish` : tr`Yuklab olish`}</span></button>)}
            {step('act', <Sheet number={s.number} />, tr`Dalolatnomani imzolang`, s.hasTime ? tr`2 nusxa chiqaring: biri quti ichiga, biri ustiga plastik faylda.` : tr`Uzum dalolatnomani vaqti tanlangan nakladnoyga beradi. Avval vaqtini tanlang.`,
              <button type="button" className="btn btn--primary" disabled={busy !== null || !s.hasTime} onClick={() => void act()}>{printIcon}<span>{busy === 'act' ? tr`Olinmoqda…` : print ? tr`Chop etish` : tr`Yuklab olish`}</span></button>)}
          </ul>
        </section>

        <section className="supply__goods" aria-labelledby="goods-title">
          <div className="supply__title">
            <h2 id="goods-title">{tr`${num(units)} dona tovar`}</h2>
            {cost > 0 && <span>{tr`tannarxi ${money(cost)} so'm`}{noCost > 0 && tr` (${num(noCost)} donaniki noma'lum)`}</span>}
          </div>
          {goods.length > 0 ? (
            <div className="goods" tabIndex={0} role="group" aria-labelledby="goods-title">
              {goods.map((p) => (
                <details key={p.id} open={wide && goods.length < 3}>
                  <summary><Pic src={p.image} /><span>{p.name}</span><b>{tr`${num(p.items.reduce((n, i) => n + i.qty, 0))} dona`}</b><Icon name="expand" size={18} /></summary>
                  <ul role="list">{p.items.map((i) => <li key={i.id}><Pic src={i.image} /><span>{i.name}</span><b>{tr`${num(i.qty)} dona`}</b></li>)}</ul>
                </details>
              ))}
            </div>
          ) : (
            products.data && <p className="supply__none">{tr`Tarkibi keyingi yangilanishda chiqadi.`}</p>
          )}
        </section>
      </div>

      {labels && <LabelsDialog shopId={shopId} number={s.number} goods={goods} onClose={() => setLabels(false)} onPrinted={() => { setLabels(false); mark('qr', true); }} />}
      <ConfirmDialog
        open={asking}
        title={tr`Nakladnoyni bekor qilasizmi?`}
        confirmLabel={tr`Bekor qilish`}
        danger
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          await api.cancelSupply(shopId, s.id);
          toast.show({ tone: 'ok', message: tr`№ ${s.number} bekor qilindi` });
          navigate(home, { replace: true });
        }}
      >{tr`Uzumdagi ${s.number} raqamli nakladnoy bekor bo'ladi`}{s.hasTime && tr`, band qilingan vaqti bo'shaydi`}{tr`. Buni qaytarib bo'lmaydi.`}{s.slot && isLate(s.slot[0]) && <>{tr` Olib borishga 2 kundan kam qoldi: Uzum jarima olishi mumkin.`}</>}
      </ConfirmDialog>
    </div>
  );
}
