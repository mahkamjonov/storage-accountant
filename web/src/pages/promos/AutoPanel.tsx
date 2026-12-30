// Avtomatik qayta qo'shish: yoqish, cheklovlar, o'tmagan tovarlar va tarix. Ishni Sellerbox boti har soatda bajaradi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { promoReason, promoStatus, type Promo, type PromoItem, type PromoLimits, type PromoLogEntry, type PromoProduct, type PromoTone, type ShopPromos } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ConfirmDialog, Thumb } from '../../components/ui.tsx';
import { money, num, timeAgo } from '../../format.ts';
import { useMediaQuery } from '../../hooks.ts';
import { PlanMark } from '../../components/Lit.tsx';
import { planWith, plansWith, usePackages } from '../../packages.ts';
import { useTariff } from '../../tariff.tsx';
import { Cover } from './Cover.tsx';
import { day, type Leaving } from './model.ts';
import { PromoPriceDialog, type Costs } from './PriceDialog.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Ochiq turadigan o'tmagan tovarlar; qolgani tugma bilan. */
const SHOWN = 4;

/** Tovarning avtomatik qo'shilishi: bosilgan zahoti ko'rinadi, xato bo'lsa qaytadi. */
export function AutoSwitch({ on, title, onAuto }: { on: boolean; title: string; onAuto: (on: boolean) => Promise<void> }) {
  const toast = useToast();
  const [wanted, setWanted] = useState<boolean | null>(null);
  useEffect(() => setWanted(null), [on]);
  const now = wanted ?? on;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={now}
      aria-label={tr`${title}: avtomatik qo'shish`}
      className="switch"
      disabled={wanted !== null}
      onClick={() => {
        setWanted(!now);
        onAuto(!now).catch((e: unknown) => {
          setWanted(null);
          toast.show({ tone: 'error', message: errorText(e) });
        });
      }}
    >
      <span className="switch__thumb" />
    </button>
  );
}

function limitsText({ profit, stock }: PromoLimits): string {
  const parts = [profit === null ? null : profit === 0 ? tr`Zarar qiladigan tovar qo'shilmaydi` : tr`Har sotuvdan kamida ${money(profit)} so'm qolishi kerak`, stock === null ? null : tr`Uzumda kamida ${num(stock)} dona bo'lishi kerak`].filter(Boolean);
  return parts.length ? parts.map((p) => `${p!.replace(/\.$/, '')}.`).join(' ') : tr`Cheklov yo'q: foyda va qoldiq tekshirilmaydi.`;
}

/** O'chiq holat: nima bo'lishi sarlavhada, ostida bitta aniq tugma. O'ngda (kompyuterda) aynan shu tovarlarning rasmlari; aksiyada tovar bo'lmasa, hozirgi aksiyalar muqovasi. */
function AutoOffer({ closed, soon, items, covers, onEnable, onLog }: { /** Obunada yo'q: tugma o'rniga obunalar. */ closed: boolean; soon: Leaving | null; /** Chiqadigan tovarlar; hali olinmagan bo'lsa — null. */ items: { id: number; image: string | null }[] | null; covers: Promo[]; onEnable: () => void; onLog: (() => void) | null }) {
  const { packages } = usePackages();
  const wide = useMediaQuery('(min-width: 960px)');
  const max = useMediaQuery('(min-width: 1200px)') ? 5 : 3;
  const total = items?.length ?? soon?.count ?? 0;
  const shown = Math.min(max, total);
  return (
    <section className={`promo-offer sb-night${closed ? ' lit' : ''}`} aria-labelledby="promo-offer-title">
      <div className="promo-offer__text">
        {closed && <PlanMark plan={planWith(packages, (p) => p.promos)} height={28} />}
        <h2 id="promo-offer-title">{soon ? tr`${day(soon.finish)}da ${num(soon.count)} ta tovaringiz aksiyadan chiqadi` : tr`Keyingi aksiyaga avtomatik qo'shish`}</h2>
        <p>
          {soon ? tr`Yoqsangiz, keyingi aksiyaga shu narx bilan avtomatik qo'shiladi.` : tr`Aksiya tugagach, tovarlaringiz keyingisiga shu narx bilan qo'shiladi. Hozir o'chiq.`}
          {onLog && <> <button type="button" className="text-link" onClick={onLog}>{tr`Tarix`}</button></>}
        </p>
        {closed ? (
          <>
            <p>{plansWith(packages, (p) => p.promos) ? tr`Avtomatik qo'shish ${plansWith(packages, (p) => p.promos)} obunasida bor. Qo'lda qo'shaverasiz.` : tr`Avtomatik qo'shish hozircha yopiq. Qo'lda qo'shaverasiz.`}</p>
            <Link className="btn promo-offer__on lit__go" to="/obuna">{tr`Obunalarni ko'rish`}</Link>
          </>
        ) : <button type="button" className="btn promo-offer__on" onClick={onEnable}>{tr`Avtomatik qo'shishni yoqish`}</button>}
      </div>
      {wide && (soon ? (
        <div className="promo-offer__goods" aria-hidden="true">
          {Array.from({ length: shown }, (_, i) => (
            <span key={items?.[i]?.id ?? i}>
              {items && <Thumb src={items[i]!.image} />}
              {items && i === shown - 1 && total > shown && <em>+{num(total - shown + 1)}</em>}
            </span>
          ))}
        </div>
      ) : covers.length > 0 && (
        <div className="promo-offer__covers" aria-hidden="true">{covers.slice(0, max === 5 ? 2 : 1).map((x) => <Cover key={x.id} src={x.image} large />)}</div>
      ))}
    </section>
  );
}

export function AutoPanel({ s, name, joined, soon, items, all, costs, asking, onAsk, onChange, onAuto, onJoined }: { s: ShopPromos; name: string; /** Shu yerda ochilgan aksiyalardagi tovarlar. */ joined: Set<number>; soon: Leaving | null; items: PromoItem[] | null; all: Promo[]; costs: Costs; asking: boolean; onAsk: (open: boolean) => void; onChange: () => void; onAuto: (id: number, on: boolean) => Promise<void>; onJoined: (saleId: number) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'limits' | 'log' | null>(null);
  const [fixing, setFixing] = useState<PromoProduct | null>(null);
  const [allStuck, setAllStuck] = useState(false);
  // Kuzatuvdagilar: aksiyadagisi ham, keyingisini kutayotgani ham.
  const watched = s.products.filter((p) => p.auto && (p.state !== 'left' || joined.has(p.id))).length;
  const out = s.products.filter((p) => p.state !== 'in' && !joined.has(p.id)).map((p) => ({ p, status: promoStatus(p, day, money) }));
  const stuck = out.filter((x) => x.status.tone === 'problem');
  const rest = out.filter((x) => x.status.tone !== 'problem').sort((a, b) => Number(b.status.tone === 'wait') - Number(a.status.tone === 'wait'));

  const closed = useTariff().data?.tariff?.promos === false;

  async function off() {
    setBusy(true);
    try {
      await api.savePromos(s.shopId, { on: false });
      toast.show({ tone: 'ok', message: tr`${name}: avtomatik qo'shish o'chirildi` });
    } catch (e) {
      toast.show({ tone: 'error', message: errorText(e) });
    }
    setBusy(false);
    onChange();
  }

  const row = ({ p, status }: (typeof out)[number]) => (
    <li key={p.id} className="promo-wait">
      <Thumb src={p.image} />
      <span className="promo-row__name">
        <span className="clamp-2">{p.title}</span>
        <small><span className={`badge ${TONE[status.tone]}`}>{status.label}</span> {status.text}</small>
      </span>
      <span className="promo-wait__acts">
        {status.tone === 'problem' && p.reason !== 'limit' && p.reason !== 'stock' && all.some((x) => x.id === p.tried) && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFixing(p)}>{tr`Narx qo'yish`}</button>
        )}
        <AutoSwitch on={p.auto && p.state !== 'left'} title={p.title} onAuto={(on) => onAuto(p.id, on)} />
      </span>
    </li>
  );

  return (
    <>
      {!s.enabled ? (
        <AutoOffer closed={closed} soon={soon} items={items} covers={all.filter((x) => x.image)} onEnable={() => onAsk(true)} onLog={s.log.length ? () => setDialog('log') : null} />
      ) : (
        <section className="panel promo-auto" aria-labelledby="promo-auto-title">
          <div className="promo-auto__main">
            <button type="button" role="switch" aria-checked aria-labelledby="promo-auto-title" className="switch" disabled={busy} onClick={() => void off()}><span className="switch__thumb" /></button>
            <div className="promo-auto__text">
              <h2 id="promo-auto-title">{tr`Keyingi aksiyaga avtomatik qo'shish`}</h2>
              <p>{s.checked === null ? tr`Tovarlar tekshirilmoqda…` : tr`${num(watched)} ta tovar kuzatuvda. ${timeAgo(new Date(s.checked).toISOString())} tekshirildi.`}</p>
            </div>
          </div>
          <div className="promo-auto__limits">
            <p>{limitsText(s.limits)}</p>
            <button type="button" className="text-link" onClick={() => setDialog('limits')}>{tr`O'zgartirish`}</button>
            <button type="button" className="text-link promo-auto__log" onClick={() => setDialog('log')}><Icon name="clock" size={16} />{tr`Tarix`}</button>
          </div>
        </section>
      )}

      {s.enabled && stuck.length > 0 && (
        <section className="promo-stuck" aria-labelledby="promo-stuck-title">
          <h2 id="promo-stuck-title">{tr`${num(stuck.length)} ta tovar qo'shilmadi`}</h2>
          <ul className="panel" role="list">
            {(allStuck ? stuck : stuck.slice(0, SHOWN)).map(row)}
            {!allStuck && stuck.length > SHOWN && <li><button type="button" className="promo-more" onClick={() => setAllStuck(true)}>{tr`Yana ${num(stuck.length - SHOWN)} tasini ko'rsatish`}</button></li>}
          </ul>
        </section>
      )}
      {s.enabled && rest.length > 0 && (
        <details className="promo-rest">
          <summary>{tr`Hozir aksiyada emas: ${num(rest.length)} ta tovar`}<Icon name="expand" size={18} /></summary>
          <ul className="panel" role="list">{rest.map(row)}</ul>
        </details>
      )}

      <ConfirmDialog
        open={asking}
        title={tr`Avtomatik qo'shish yoqilsinmi?`}
        confirmLabel={tr`Yoqish`}
        onClose={() => onAsk(false)}
        onConfirm={async () => {
          await api.savePromos(s.shopId, { on: true });
          toast.show({ tone: 'ok', message: tr`${name}: avtomatik qo'shish yoqildi` });
          onAsk(false);
          onChange();
        }}
      >
        <p>{tr`«${name}»da aksiya tugagach, undagi tovarlar keyingisiga xuddi shu narx bilan qo'shiladi. Haftalik aksiyadagi tovar shu aksiyaning keyingi haftasiga qo'shiladi.`}</p>
        <p>{tr`Uzum arzonroq narx so'rasa, sotuv zarar qilsa yoki Uzumda tovar tugagan bo'lsa, qo'shilmaydi. Sababi shu yerda chiqadi.`}</p>
      </ConfirmDialog>
      {dialog === 'limits' && (
        <LimitsDialog
          limits={s.limits}
          onClose={() => setDialog(null)}
          onSave={async (limits) => {
            await api.setPromoLimits(s.shopId, limits);
            setDialog(null);
            toast.show({ tone: 'ok', message: tr`Cheklovlar saqlandi` });
            onChange();
          }}
        />
      )}
      {dialog === 'log' && <LogDialog log={s.log} onClose={() => setDialog(null)} />}
      {fixing && (
        <PromoPriceDialog
          shopId={s.shopId}
          sale={{ id: fixing.tried!, title: all.find((x) => x.id === fixing.tried)?.title ?? '', minPrice: 0 }}
          product={fixing}
          skus={null}
          costs={costs}
          auto={{ shop: true, on: true }}
          onClose={() => setFixing(null)}
          onSaved={() => {
            const saleId = fixing.tried!;
            setFixing(null);
            toast.show({ tone: 'ok', message: tr`Tovar «${all.find((x) => x.id === saleId)?.title ?? ''}» aksiyasiga qo'shildi` });
            onJoined(saleId);
          }}
        />
      )}
    </>
  );
}

const TONE: Record<PromoTone, string> = { ok: 'badge--ok', wait: 'badge--uzum', problem: 'badge--danger', off: 'badge--muted' };

function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return ref;
}

const digits = (v: string) => Number(v.replace(/\D/g, '').slice(0, 9) || 0);

function LimitsDialog({ limits, onClose, onSave }: { limits: PromoLimits; onClose: () => void; onSave: (l: PromoLimits) => Promise<void> }) {
  const ref = useDialog();
  const [draft, setDraft] = useState(limits);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof PromoLimits, label: string, unit: string, start: number) => (
    <div className="promo-limit">
      <button type="button" role="switch" aria-checked={draft[key] !== null} aria-label={label} className="switch" onClick={() => setDraft({ ...draft, [key]: draft[key] === null ? start : null })}><span className="switch__thumb" /></button>
      <span className={draft[key] === null ? 'is-off' : ''}>{label}</span>
      <span className="promo-limit__value">
        <input className="input" inputMode="numeric" aria-label={label} disabled={draft[key] === null} value={draft[key] === null ? '' : money(draft[key])} onChange={(e) => setDraft({ ...draft, [key]: digits(e.target.value) })} />
        {unit}
      </span>
    </div>
  );
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="limits-title">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await onSave(draft);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <h2 id="limits-title" className="dialog__title">{tr`Qachon qo'shilsin?`}</h2>
        <div className="dialog__body">
          {field('profit', tr`Har sotuvdan qoladigan foyda kamida`, tr`so'm`, 0)}
          {field('stock', tr`Uzumdagi qoldiq kamida`, tr`dona`, 1)}
          <p>{tr`Tannarxi yozilmagan tovarda foyda tekshirilmaydi. Narxning o'zi hech qachon o'zgartirilmaydi.`}</p>
          {error && <p className="notice notice--error" role="alert">{error}</p>}
        </div>
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={onClose}>{tr`Bekor qilish`}</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? tr`Saqlanmoqda…` : tr`Saqlash`}</button>
        </div>
      </form>
    </dialog>
  );
}

function logText(e: PromoLogEntry): string {
  switch (e.kind) {
    case 'joined':
      return tr`«${e.sale}» aksiyasiga avtomatik qo'shildi`;
    case 'blocked':
      return `${tr`«${e.sale}» aksiyasiga qo'shilmadi`}. ${promoReason(e.reason, e.detail, money) ?? tr`Keyinroq qayta uriniladi`}`;
    case 'on':
      return tr`Avtomatik qo'shish yoqildi`;
    case 'off':
      return tr`Avtomatik qo'shish o'chirildi`;
    case 'limits': {
      try {
        return `${tr`Cheklov o'zgardi`}. ${limitsText(JSON.parse(e.detail ?? '') as PromoLimits)}`;
      } catch {
        return tr`Cheklov o'zgardi`;
      }
    }
    case 'product_on':
      return tr`Shu tovar uchun avtomatik qo'shish yoqildi`;
    case 'product_off':
      return tr`Shu tovar uchun avtomatik qo'shish o'chirildi`;
    case 'added':
      return tr`Siz «${e.sale}» aksiyasiga qo'shdingiz`;
    case 'repriced':
      return tr`Siz «${e.sale}» aksiyasidagi narxni o'zgartirdingiz`;
    case 'removed':
      return tr`Siz «${e.sale}» aksiyasidan olib tashladingiz`;
  }
}

const clock = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });

function LogDialog({ log, onClose }: { log: PromoLogEntry[]; onClose: () => void }) {
  const ref = useDialog();
  return (
    <dialog ref={ref} className="dialog promo-log" onClose={onClose} aria-labelledby="log-title">
      <h2 id="log-title" className="dialog__title">{tr`Tarix`}</h2>
      {log.length === 0 ? (
        <p className="dialog__body">{tr`Hali hech narsa o'zgarmagan. Har bir qo'shish va rad shu yerda yoziladi.`}</p>
      ) : (
        <ol role="list">
          {log.map((e) => (
            <li key={e.id}>
              <time dateTime={new Date(e.at).toISOString()}>{day(e.at)}, {clock.format(e.at)}</time>
              {e.title && <strong className="clamp-2">{e.title}</strong>}
              <span className={e.kind === 'blocked' ? 'is-danger' : ''}>{logText(e)}{e.price !== null && `, ${tr`${money(e.price)} so'm`}`}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="dialog__actions"><button type="button" className="btn btn--secondary" onClick={onClose}>{tr`Yopish`}</button></div>
    </dialog>
  );
}
