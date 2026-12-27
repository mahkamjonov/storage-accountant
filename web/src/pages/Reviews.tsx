// Sharhlar: avtojavobni yoqish, javobsiz sharhlarga qo'lda javob va tayyor javoblar. Hammasi Telegram botimizdagi xizmatning o'zi:
// sozlama, balans va narx botdagi bilan bitta.
import { tr } from '../../../domain/i18n.ts';
import { useRef, useState } from 'react';
import { Stars } from '../components/Stars.tsx';
import { formatDateLabel, MAX_REPLY, RATINGS, todayIso, type Rating, type ReplyLang, type ReviewsOverview, type ShopReviews, type WaitingReview } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { money, num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { VoiceView } from './reviews/Voice.tsx';
import { AccessDialog } from './supply/AccessDialog.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const day = (ms: number) => formatDateLabel(todayIso(new Date(ms)));

export function ReviewsPage() {
  const { allShops, shop, shops } = useShop();
  const state = useAsync(() => api.reviews(), []);
  const [tab, setTab] = useState<'auto' | 'waiting' | 'voice'>('auto');
  const nameOf = (id: string) => shops.find((s) => s.id === id)?.name ?? '';
  const list = (state.data?.shops ?? []).filter((s) => (allShops ? shops.some((x) => x.id === s.shopId) : s.shopId === shop?.id));
  const connected = list.filter((s) => s.connected);
  const key = connected.map((s) => s.shopId).join();

  return (
    <div className="page reviews-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Sharhlar`}</h1>
          <ScopePicker />
        </div>
      </header>
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : list.length === 0 ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`}>{tr`Sharhlar Uzumdan olinadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : (
        <>
          {connected.length > 0 && (
            <div className="segmented reviews-tabs" role="tablist" aria-label={tr`Sharhlar`}>
              {([['auto', tr`Avtojavob`], ['waiting', tr`Javobsiz`], ['voice', tr`Xulosa`]] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} className={`segmented__option${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {connected.length > 0 && tab === 'voice' && <VoiceView key={key} shops={connected} />}
          {connected.length > 0 && tab === 'waiting' && <Waiting key={key} shops={connected} nameOf={list.length > 1 ? nameOf : undefined} />}
          {(connected.length === 0 || tab === 'auto') && (
            <>
              <div className="panel reviews-shops">
                {list.map((s) => (
                  <ShopSwitch key={s.shopId} s={s} all={state.data!} name={nameOf(s.shopId)} onChange={state.reload} />
                ))}
              </div>
              {connected.length > 0 && <Texts key={key} shops={connected} onSaved={state.reload} />}
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Yoqish ----------

function ShopSwitch({ s, all, name, onChange }: { s: ShopReviews; all: ReviewsOverview; name: string; onChange: () => void }) {
  const toast = useToast();
  const { owner } = useShop();
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [access, setAccess] = useState(false);
  const cost = s.paidUntil ? 0 : all.price;
  const short = Math.max(0, cost - all.balance);

  async function set(on: boolean, price: number) {
    await api.switchReviews([s.shopId], on, price);
    toast.show({ tone: 'ok', message: on ? tr`${name}: avtojavob yoqildi` : tr`${name}: avtojavob o'chirildi` });
    onChange();
  }

  async function flip() {
    if (!s.enabled && cost > 0) return setPaying(true);
    setBusy(true);
    try {
      await set(!s.enabled, 0);
    } catch (e) {
      toast.show({ tone: 'error', message: errorText(e) });
      onChange();
    }
    setBusy(false);
  }

  const paid = s.paidUntil ? tr`${day(s.paidUntil).split(',')[0]!}gacha to'langan` : all.price ? tr`oyiga ${money(all.price)} so'm` : tr`bepul`;
  const meta = s.connected
    ? [owner && paid, s.replied > 0 && tr`${num(s.replied)} ta javob yozilgan`].filter(Boolean).join(', ')
    : tr`Sellerbox bu do'konda hali xodim emas`;

  return (
    <div className="reviews-shop">
      <div className="integration">
        {s.connected && owner && (
          <button type="button" role="switch" aria-checked={s.enabled} aria-label={tr`${name}: avtojavob`} aria-busy={busy} className="switch" disabled={busy} onClick={() => void flip()}>
            <span className="switch__thumb" />
          </button>
        )}
        <span className="integration__text">
          <span className="integration__name">{name}{s.connected && <span className={`badge ${s.enabled ? 'badge--ok' : 'badge--muted'}`}>{s.enabled ? tr`Yoqilgan` : tr`O'chiq`}</span>}</span>
          <span className="integration__meta">{meta}</span>
        </span>
        {!s.connected && <button type="button" className="btn btn--secondary btn--sm" onClick={() => setAccess(true)}>{tr`Ruxsat berish`}</button>}
      </div>
      {s.connected && s.forbidden && (
        <p className="panel__alert" role="alert">
          <span>{tr`Uzum javob yozishga ruxsat bermadi. Uzum kabinetida `}<a href="https://seller.uzum.uz/seller/employees" target="_blank" rel="noopener noreferrer">{tr`«Xodimlar»`}</a>{tr` bo'limida Sellerbox raqamining rolini «Menejer»ga o'zgartiring.`}</span>
        </p>
      )}
      {access && (
        <AccessDialog
          purpose="reviews"
          shopId={s.shopId}
          shopName={name}
          phone={all.phone}
          onClose={() => setAccess(false)}
          onReady={() => {
            setAccess(false);
            onChange();
          }}
        />
      )}
      <ConfirmDialog
        open={paying && short === 0}
        title={tr`Avtojavobni yoqasizmi?`}
        confirmLabel={tr`${money(cost)} so'mga yoqish`}
        onClose={() => setPaying(false)}
        onConfirm={async () => {
          await set(true, cost);
          setPaying(false);
        }}
      >
        <p>{tr`«${name}» uchun bir oyga ${money(cost)} so'm Sellerbox balansingizdan yechiladi. Balansda ${money(all.balance)} so'm bor.`}</p>
        <p>{tr`Balansda pul yetsa, har oy o'zi uzayadi. Istalgan payt o'chirasiz.`}</p>
      </ConfirmDialog>
      {paying && short > 0 && <ShortDialog cost={cost} balance={all.balance} short={short} topUpUrl={all.topUpUrl} onClose={() => setPaying(false)} />}
    </div>
  );
}

function ShortDialog({ cost, balance, short, topUpUrl, onClose }: { cost: number; balance: number; short: number; topUpUrl: string | null; onClose: () => void }) {
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="dialog" onClose={onClose} aria-labelledby="short-title">
      <h2 id="short-title" className="dialog__title">{tr`Balansda ${money(short)} so'm yetmayapti`}</h2>
      <div className="dialog__body">
        <p>{tr`Avtojavob oyiga ${money(cost)} so'm, balansingizda ${money(balance)} so'm bor. Balans Telegram botimizda to'ldiriladi, keyin shu yerga qaytib yoqasiz.`}</p>
      </div>
      <div className="dialog__actions">
        <button type="button" className="btn btn--secondary" onClick={onClose}>{tr`Yopish`}</button>
        {topUpUrl && (
          <a href={topUpUrl} target="_blank" rel="noopener noreferrer" className="btn btn--primary">
            <Icon name="telegram" size={18} />{tr`Balansni to'ldirish`}</a>
        )}
      </div>
    </dialog>
  );
}

// ---------- Javobsiz sharhlar ----------

type Row = WaitingReview & { shopId: string };

function Waiting({ shops, nameOf }: { shops: ShopReviews[]; nameOf?: (id: string) => string }) {
  const state = useAsync(async () => {
    const parts = await Promise.all(shops.map(async (s) => ({ s, r: await api.waitingReviews(s.shopId) })));
    const rows: Row[] = parts.flatMap(({ s, r }) => r.reviews.map((x) => ({ ...x, shopId: s.shopId })));
    return { rows: rows.sort((a, b) => (b.created ?? 0) - (a.created ?? 0)), more: parts.some((p) => p.r.more) };
  }, []);
  /** Hozir javob yozilganlari: Uzum ro'yxatni kechroq yangilashi mumkin. */
  const [sent, setSent] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);

  if (!state.data) return state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={3} />;
  const rows = state.data.rows.filter((r) => !sent.has(r.id));
  if (!rows.length) return <Empty title={tr`Javobsiz sharh yo'q`}>{tr`Yangi sharh kelsa, shu yerda chiqadi.`}</Empty>;
  return (
    <>
      <p className="reviews-hint">{state.data.more ? tr`Eng yangi ${num(rows.length)} ta javobsiz sharh. Javob yozilgach, qolganlari chiqadi.` : tr`${num(rows.length)} ta sharh javob kutyapti`}</p>
      <ul className="review-list" role="list">
        {rows.map((r) => (
          <ReviewCard
            key={r.id}
            r={r}
            shop={nameOf?.(r.shopId)}
            draft={shops.find((s) => s.shopId === r.shopId)?.ratings?.[r.rating].texts}
            open={open === r.id}
            onOpen={(v) => setOpen(v ? r.id : null)}
            onSent={() => {
              // Keyingi sharh darrov ochiladi: ketma-ket javob yozish uchun.
              const next = rows[rows.indexOf(r) + 1] ?? rows.find((x) => x.id !== r.id);
              setSent((x) => new Set(x).add(r.id));
              setOpen(next?.id ?? null);
            }}
          />
        ))}
      </ul>
    </>
  );
}

const langOf = (text: string): ReplyLang => (/[а-яё]/i.test(text) ? 'ru' : 'uz');

function ReviewCard({ r, shop, draft, open, onOpen, onSent }: { r: Row; shop?: string; draft?: Record<ReplyLang, string>; open: boolean; onOpen: (open: boolean) => void; onSent: () => void }) {
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = text ?? draft?.[langOf(r.text)] ?? '';
  const max = 2 * MAX_REPLY;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api.replyReview(r.shopId, r.id, value.trim());
      toast.show({ tone: 'ok', message: tr`Javob Uzumga yuborildi` });
      onSent();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <li className="review">
      <Thumb src={r.image} />
      <div className="review__body">
        <div className="review__head">
          <Stars rating={r.rating} />
          <span className="review__meta">{[r.created && day(r.created), shop].filter(Boolean).join(', ')}</span>
        </div>
        <p className={`review__text${r.text.trim() ? '' : ' is-empty'}`}>{r.text.trim() || tr`Izohsiz, faqat baho qo'yilgan`}</p>
        {r.product && <p className="review__meta clamp-2">{r.product}</p>}
        {open ? (
          <form
            className="review__reply"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="field">
              <span className="field-label">{tr`Javobingiz`}</span>
              <textarea className="input reply-text" rows={4} maxLength={max} value={value} autoFocus onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !busy && value.trim()) { e.preventDefault(); void send(); } }} />
              <span className="field-hint">{tr`Uzumda hamma xaridorga ko'rinadi, keyin o'zgartirib bo'lmaydi.`}</span>
            </label>
            {error && <p className="notice notice--error" role="alert">{error}</p>}
            <div className="review__actions">
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !value.trim()}>{busy ? tr`Yuborilmoqda…` : tr`Javobni yuborish`}</button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => onOpen(false)}>{tr`Bekor qilish`}</button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn--secondary btn--sm review__open" onClick={() => onOpen(true)}>{tr`Javob yozish`}</button>
        )}
      </div>
    </li>
  );
}

// ---------- Tayyor javoblar ----------

function Texts({ shops, onSaved }: { shops: ShopReviews[]; onSaved: () => void }) {
  const [open, setOpen] = useState<Rating | null>(null);
  const known = shops.filter((s) => s.ratings);
  if (!known.length) return null;
  const differ = known.some((s) => JSON.stringify(s.ratings) !== JSON.stringify(known[0]!.ratings));
  return (
    <>
      <h2 className="voice__subtitle">{tr`Tayyor javoblar`}</h2>
      <p className="reviews-hint">{tr`Sellerbox xaridor tiliga qarab o'zbekcha yoki ruscha javobni tanlaydi. ${differ ? tr`Do'konlaringizda javoblar har xil: bu yerda saqlasangiz, hammasiga bir xil yoziladi.` : known.length > 1 ? tr`O'zgarish hamma do'konga yoziladi.` : ''}`}</p>
      <ul className="panel reply-list" role="list">
        {RATINGS.map((rating) => <ReplyRow key={rating} rating={rating} shops={known} open={open === rating} onOpen={(v) => setOpen(v ? rating : null)} onSaved={onSaved} />)}
      </ul>
    </>
  );
}

const LANG_NAME: Record<ReplyLang, string> = { uz: tr`O'zbekcha`, ru: tr`Ruscha` };

function ReplyRow({ rating, shops, open, onOpen, onSaved }: { rating: Rating; shops: ShopReviews[]; open: boolean; onOpen: (open: boolean) => void; onSaved: () => void }) {
  const toast = useToast();
  const saved = shops[0]!.ratings![rating];
  const ids = shops.map((s) => s.shopId);
  const [texts, setTexts] = useState(saved.texts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const custom = saved.texts.uz !== saved.standard.uz || saved.texts.ru !== saved.standard.ru;

  async function save(patch: Parameters<typeof api.saveReply>[2], message: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await api.saveReply(ids, rating, patch);
      toast.show({ tone: 'ok', message });
      onSaved();
      return true;
    } catch (e) {
      if (open) setError(errorText(e));
      else toast.show({ tone: 'error', message: errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function close() {
    onOpen(false);
    toggle.current?.focus();
  }

  return (
    <li className={`reply-row${saved.enabled ? '' : ' is-off'}`}>
      <div className="reply-row__head">
        <button type="button" role="switch" aria-checked={saved.enabled} aria-label={tr`${rating} bahoga javob yozish`} className="switch" disabled={busy} onClick={() => void save({ enabled: !saved.enabled }, saved.enabled ? tr`${rating} bahoga javob yozilmaydi` : tr`${rating} bahoga javob yoziladi`)}>
          <span className="switch__thumb" />
        </button>
        <button
          ref={toggle}
          type="button"
          className="reply-row__toggle"
          aria-expanded={open}
          onClick={() => {
            if (!open) {
              setTexts(saved.texts);
              setError(null);
            }
            onOpen(!open);
          }}
        >
          <Stars rating={rating} />
          <span className="reply-row__text">{saved.enabled ? saved.texts.uz : tr`Bu bahoga javob yozilmaydi`}</span>
          <Icon name="expand" size={18} className={open ? 'is-open' : undefined} />
        </button>
      </div>
      {open && (
        <form
          className="reply-row__form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({ uz: texts.uz.trim(), ru: texts.ru.trim() }, tr`Javob saqlandi`)) close();
          }}
        >
          {(['uz', 'ru'] as const).map((lang) => (
            <label key={lang} className="field">
              <span className="field-label">{LANG_NAME[lang]}</span>
              <textarea className="input reply-text" rows={4} lang={lang} maxLength={MAX_REPLY} value={texts[lang]} onChange={(e) => setTexts({ ...texts, [lang]: e.target.value })} />
              {texts[lang].length > MAX_REPLY - 100 && <span className="field-hint">{tr`${num(texts[lang].length)} / ${MAX_REPLY} belgi`}</span>}
            </label>
          ))}
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <div className="review__actions">
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !texts.uz.trim() || !texts.ru.trim()}>{busy ? tr`Saqlanmoqda…` : tr`Saqlash`}</button>
            <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={close}>{tr`Bekor qilish`}</button>
            {custom && (
              <button type="button" className="text-link reply-row__reset" disabled={busy} onClick={async () => { if (await save({ uz: null, ru: null }, tr`Dastlabki javob qaytarildi`)) close(); }}>{tr`Dastlabki matnni qaytarish`}</button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}
