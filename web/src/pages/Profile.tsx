// Profil: kim ekani, til, ko'rinish, Uzum ulanishi va Telegram hisoboti. Kompyuterda ikki ustun (chapda ish sozlamalari,
// o'ngda shaxsiylari), telefonda bitta: avval shaxsiylari.
import { DayField } from '../components/Calendar.tsx';
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AUTH_TEXT, formatDateLabel, translate, UZUM_KEY_TEXT, USER_TEXT } from '../../../domain/index.ts';
import { api, type NotifyStatus, type UzumShopStatus } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { LangPicker } from '../components/LangPicker.tsx';
import { initialOf, PageHeader } from '../components/Layout.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num, timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useSession } from '../session.tsx';
import { openAccount, useShop } from '../shop.tsx';
import { useTariff } from '../tariff.tsx';
import { tariffMeta, tariffTitle } from '../tariffText.ts';
import { applyTheme, readTheme, type Theme } from '../theme.ts';
import { useUzumSync } from '../uzumSync.ts';

const UZUM_LOGO = '/marketplaces/uzum.png';

export function ProfilePage() {
  const { hash } = useLocation();
  const { owner, accounts, supply } = useShop();
  // /profil#omborlar kabi havola — o'sha bo'limga tushiriladi.
  useEffect(() => {
    if (!hash) return;
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }), 50);
    return () => window.clearTimeout(t);
  }, [hash]);
  return (
    <div className="page profile">
      <PageHeader title={tr`Profil`} />
      <div className={`profile__grid${owner ? '' : ' profile__grid--single'}`}>
        <div className="profile__side">
          <AccountCard />
          {accounts.length > 0 && (
            <Section id="work" title={tr`Qaysi hisobda ishlayapsiz`}>
              <AccountPicker />
            </Section>
          )}
          <Section id="til" title={tr`Til`}>
            <LangPicker before={owner ? (next) => api.saveNotifications({ lang: next }) : undefined} />
          </Section>
          <Section id="theme" title={tr`Ko'rinish`}>
            <ThemePicker />
          </Section>
        </div>
        {owner && (
          <div className="profile__main">
            {supply && (
              <Section id="obuna" title={tr`Obuna`}>
                <TariffLine />
              </Section>
            )}
            <Section id="uzum" title="Uzum Market">
              <UzumConnection />
            </Section>
            <Section id="notify" title={tr`Telegram hisoboti`}>
              <DailyReport />
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="profile__section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="profile__title">{title}</h2>
      {children}
    </section>
  );
}

function TariffLine() {
  const { data } = useTariff();
  return (
    <Link to="/obuna" className="profile__tariff">
      <span>
        <strong>{data?.tariff ? tariffTitle(data.tariff) : tr`Obunalar va narxlar`}</strong>
        {data?.tariff && <small>{tariffMeta(data.tariff)}</small>}
      </span>
      <Icon name="chevron" size={18} />
    </Link>
  );
}

// ---------- Hisob ----------

function AccountCard() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const name = user?.displayName || USER_TEXT.fallbackName;
  return (
    <div className="panel profile-card">
      <span className="avatar avatar--lg" aria-hidden="true">{initialOf(name)}</span>
      <span className="profile-card__text">
        <strong className="profile-card__name">{name}</strong>
        <span className="profile-card__meta">
          <Icon name="telegram" size={14} />
          {user?.username ? `@${user.username}` : USER_TEXT.viaTelegram}
        </span>
      </span>
      <button
        type="button"
        className="icon-btn"
        aria-label={USER_TEXT.logout}
        title={USER_TEXT.logout}
        onClick={async () => {
          await logout();
          navigate('/kirish');
        }}
      >
        <Icon name="logout" size={20} />
      </button>
    </div>
  );
}

/** Xodim: o'z hisobi va u ishlaydigan do'konlar egalari. */
function AccountPicker() {
  const { accounts, account } = useShop();
  return (
    <div className="panel">
      {accounts.map((a) => (
        <button key={a.id} type="button" className="row row--button" aria-current={a.id === account} onClick={() => a.id !== account && openAccount(a.id)}>
          <span className="row__main">
            <span className="row__title">{a.name}</span>
            <span className="row__meta">{a.mine ? tr`O'z do'konlaringiz` : tr`Xodim sifatida`}</span>
          </span>
          {a.id === account && <Icon name="check" size={20} />}
        </button>
      ))}
    </div>
  );
}

// ---------- Ko'rinish ----------

const THEMES: { id: Theme; label: string; icon: IconName }[] = [
  { id: 'system', label: tr`Avto`, icon: 'sync' },
  { id: 'light', label: tr`Yorug'`, icon: 'sun' },
  { id: 'dark', label: tr`Qorong'i`, icon: 'moon' },
];

function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  return (
      <div className="segmented segmented--fill" role="radiogroup" aria-label={tr`Ko'rinish`}>
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            className={`segmented__option${theme === t.id ? ' is-active' : ''}`}
            onClick={() => {
              applyTheme(t.id);
              setTheme(t.id);
            }}
          >
            <Icon name={t.icon} size={16} />
            {t.label}
          </button>
        ))}
      </div>
  );
}

// ---------- Telegram hisoboti ----------

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);
const DAY_OPTIONS = [7, 14, 21, 30];
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Hisobot hammaga o'zi boradi: bu yerda faqat vaqti va necha kun oldin ogohlantirishi. */
function DailyReport() {
  const toast = useToast();
  const state = useAsync(() => api.notifications(), []);
  const [saved, setSaved] = useState<NotifyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const s = saved ?? state.data;

  if (state.loading && !s) return <SkeletonList rows={2} />;
  if (state.error && !s) return <ErrorBox error={state.error} onRetry={state.reload} />;
  if (!s) return null;
  if (!s.available) return <p className="panel panel--pad notice--muted">{tr`Telegram hisoboti hozircha mavjud emas.`}</p>;

  async function save(patch: Partial<Pick<NotifyStatus, 'hour' | 'days'>>) {
    setBusy(true);
    try {
      setSaved(await api.saveNotifications(patch));
      toast.show({ tone: 'ok', message: tr`Saqlandi` });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setTesting(true);
    try {
      setSaved(await api.testNotification());
      toast.show({ tone: 'ok', message: tr`Hisobot Telegram'ga yuborildi` });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
      state.reload();
      setSaved(null);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="panel">
      <p className="profile-lead">{tr`Har kuni ${hh(s.hour)} da Telegram botimizdan o'zi keladi: kechagi savdo va foyda, tugayotgan va zararga sotilayotgan tovarlar.`} {tr`Tovar tugay boshlasa, zararga sotilsa yoki nakladnoy holati o'zgarsa, kutmasdan alohida yozamiz.`}</p>
      {s.lastError && (
        <p className="panel__alert" role="alert">
          <Icon name="close" size={14} />
          <span>{translate(s.lastError)}</span>
        </p>
      )}
      <dl className="profile-rows">
        <div className="profile-row">
          <dt>{tr`Kelish vaqti`}</dt>
          <dd>
            <select className="input input--short" value={s.hour} disabled={busy} aria-label={tr`Kelish vaqti`} onChange={(e) => save({ hour: Number(e.target.value) })}>
              {HOURS.map((h) => (
                <option key={h} value={h}>{hh(h)}</option>
              ))}
            </select>
          </dd>
        </div>
        <div className="profile-row">
          <dt>{tr`Necha kun oldin ogohlantirsin`}</dt>
          <dd>
            <select className="input input--short" value={s.days} disabled={busy} aria-label={tr`Necha kun oldin ogohlantirsin`} onChange={(e) => save({ days: Number(e.target.value) })}>
              {DAY_OPTIONS.map((d) => (
                <option key={d} value={d}>{tr`${d} kun`}</option>
              ))}
            </select>
          </dd>
        </div>
        <div className="profile-row">
          <dt>{tr`Oxirgi hisobot`}<small>{s.lastSentAt ? timeAgo(s.lastSentAt) : tr`Hali yuborilmagan`}</small>
          </dt>
          <dd>
            <button type="button" className="btn btn--secondary btn--sm" onClick={test} disabled={testing}>{testing ? tr`Yuborilmoqda…` : tr`Hozir yuborish`}</button>
          </dd>
        </div>
      </dl>
    </div>
  );
}

// ---------- Uzum Market ----------

function UzumConnection() {
  const toast = useToast();
  const { shop } = useShop();
  const status = useAsync(() => api.uzumStatus(), [shop?.id]);
  const { syncing, sync } = useUzumSync(status.reload);
  const [replacing, setReplacing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const s = status.data;

  if (status.loading && !s) return <SkeletonList rows={3} />;
  if (status.error) return <ErrorBox error={status.error} onRetry={status.reload} />;
  if (!s) return null;
  if (!s.available) return <p className="panel panel--pad notice--muted">{UZUM_KEY_TEXT.unavailable}</p>;

  if (!s.configured || s.invalid || replacing) {
    return (
      <ConnectForm
        invalid={s.invalid && !replacing}
        replacing={replacing}
        onCancel={replacing ? () => setReplacing(false) : undefined}
        onConnected={(count) => {
          setReplacing(false);
          toast.show({ tone: 'ok', message: UZUM_KEY_TEXT.connected(count) });
          status.reload();
          // Kalit ulangach mahsulotlar va hujjatlar darhol yuklanadi.
          void sync();
        }}
      />
    );
  }

  const busy = syncing || s.running;
  const waiting = s.counts.pending + s.counts.unmatched;
  return (
    <>
      <div className="panel">
        <UzumHeader status={s} busy={busy} onSync={sync} />
        {s.lastError && (
          <p className="panel__alert" role="alert">
            <Icon name="close" size={14} />
            <span>{plainError(s.lastError)}</span>
          </p>
        )}
        <LinkedShops status={s} />
        <dl className="profile-rows">
          {waiting > 0 && (
            <div className="profile-row">
              <dt>{tr`Kutayotgan hujjatlar`}<small>{tr`Mahsuloti topilsa yoki qoldig'i yetsa, o'zi yoziladi`}</small>
              </dt>
              <dd>{tr`${num(waiting)} ta`}</dd>
            </div>
          )}
          <SyncFrom value={s.syncFrom} onSaved={status.reload} />
          <div className="profile-row">
            <dt>{tr`API kaliti`}<small>{UZUM_KEY_TEXT.keySafe}</small>
            </dt>
            <dd>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setReplacing(true)}>{tr`Almashtirish`}</button>
            </dd>
          </div>
          <div className="profile-row">
            <dt>
              {UZUM_KEY_TEXT.disconnect}
              <small>{tr`Do'konlar ro'yxatdan yo'qoladi, ma'lumotlar o'chmaydi`}</small>
            </dt>
            <dd>
              <button type="button" className="btn btn--danger-outline btn--sm" onClick={() => setConfirmDisconnect(true)}>{tr`Uzish`}</button>
            </dd>
          </div>
        </dl>
      </div>

      <ConfirmDialog
        open={confirmDisconnect}
        title={`${UZUM_KEY_TEXT.disconnect}?`}
        confirmLabel={UZUM_KEY_TEXT.disconnect}
        danger
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={async () => {
          await api.uzumDisconnect();
          setConfirmDisconnect(false);
          toast.show({ tone: 'ok', message: UZUM_KEY_TEXT.disconnected });
          status.reload();
        }}
      >
        <p>{UZUM_KEY_TEXT.disconnectConfirm}</p>
      </ConfirmDialog>
    </>
  );
}

function UzumHeader({ status: s, busy, onSync }: { status: UzumShopStatus; busy: boolean; onSync: () => void }) {
  const tone = s.lastError ? 'danger' : 'ok';
  return (
    <div className="integration">
      <img src={UZUM_LOGO} alt="" className="integration__logo" />
      <span className="integration__text">
        <span className="integration__name">{tr`Uzum Market`}<span className={`status status--${tone === 'ok' ? 'connected' : 'danger'}`}>
            {s.lastError ? tr`Bog'lanishda muammo` : tr`Ulangan`}
          </span>
        </span>
        <span className="integration__meta">
          {busy ? tr`Yangilanmoqda…` : s.lastSyncAt ? tr`Oxirgi yangilanish: ${timeAgo(s.lastSyncAt)}` : tr`Hali yangilanmagan`}
        </span>
      </span>
      <button type="button" className="btn btn--secondary btn--sm integration__action" onClick={onSync} disabled={busy} aria-label={tr`Uzum'dan yangilash`}>
        <Icon name="sync" size={16} className={busy ? 'spin' : undefined} />
        <span className="btn__label">{tr`Yangilash`}</span>
      </button>
    </div>
  );
}

/** Ulangan Uzum do'konlari: bosilsa — shu do'kon tanlanadi. */
function LinkedShops({ status: s }: { status: UzumShopStatus }) {
  const { shops, shop, select, allShops } = useShop();
  const linked = shops.filter((x) => x.uzumShopId != null && s.shopIds.includes(x.uzumShopId));
  if (!linked.length) return <p className="panel__note">{UZUM_KEY_TEXT.shopNotLinked}</p>;
  return (
    <div className="shop-list">
      <ul role="list" aria-label={tr`Do'konlar`}>
        {linked.map((x) => {
          const current = !allShops && x.id === shop?.id;
          return (
            <li key={x.id}>
              <button type="button" className={`shop-list__item${current ? ' is-current' : ''}`} onClick={() => select(x.id)} aria-current={current}>
                <Icon name="store" size={16} />
                <span className="shop-list__name">{x.name}</span>
                <span className="shop-list__count">{x.productCount ? tr`${num(x.productCount)} ta mahsulot` : tr`Mahsulot yo'q`}</span>
                {current && <span className="shop-list__badge">{tr`Tanlangan`}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SyncFrom({ value, onSaved }: { value: string | null; onSaved: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(value ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.uzumSetSyncFrom(date);
      toast.show({ tone: 'ok', message: tr`Sana saqlandi` });
      setEditing(false);
      onSaved();
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="profile-row">
      <dt>{tr`Hisob boshlangan sana`}<small>
          {editing
            ? tr`Shu sanadan oldingi hujjatlar qoldiqqa yozilmaydi, sotuvlari hisobotda baribir chiqadi. Oldinga surish yozilganlarni o'chirmaydi; orqaga surish eski hujjatlarni ham yozadi.`
            : value ? formatDateLabel(value) : tr`Belgilanmagan`}
        </small>
      </dt>
      <dd>
        {editing ? (
          <>
            <DayField className="input input--short" label={tr`Hisob boshlangan sana`} value={date} onChange={setDate} />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)} disabled={saving}>{tr`Bekor`}</button>
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving || !date}>{saving ? tr`Saqlanmoqda…` : tr`Saqlash`}</button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              setDate(value ?? '');
              setEditing(true);
            }}
          >{tr`O'zgartirish`}</button>
        )}
      </dd>
    </div>
  );
}

/** O'z Uzum API kalitini kiritish. Kalit serverda tekshiriladi va shifrlab saqlanadi; brauzerga qaytarilmaydi. */
function ConnectForm({
  invalid,
  replacing,
  onCancel,
  onConnected,
}: {
  invalid: boolean;
  replacing: boolean;
  onCancel?: () => void;
  onConnected: (shops: number) => void;
}) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = key.trim();
    if (!value) {
      setError(UZUM_KEY_TEXT.keyRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.uzumConnect(value);
      setKey('');
      onConnected(r.shops.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <div className="integration">
        <img src={UZUM_LOGO} alt="" className="integration__logo" />
        <span className="integration__text">
          <span className="integration__name">{replacing ? UZUM_KEY_TEXT.replaceKey : UZUM_KEY_TEXT.connectTitle}</span>
          <span className="integration__meta">{UZUM_KEY_TEXT.connectHint}</span>
        </span>
      </div>
      <div className="connect">
        {invalid && (
          <p className="notice notice--error" role="alert">
            {UZUM_KEY_TEXT.invalid}
          </p>
        )}
        <ol className="connect__steps">
          {UZUM_KEY_TEXT.steps.map((step, i) => (
            <li key={step}>
              <span className="connect__num" aria-hidden="true">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <div className="field">
          <label htmlFor="uzum-key" className="field-label">
            {UZUM_KEY_TEXT.keyLabel}
          </label>
          <input
            id="uzum-key"
            className="input"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <span className="field-hint">{UZUM_KEY_TEXT.keySafe}</span>
        </div>
        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="panel__footer">
        {onCancel && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel} disabled={busy}>
            {AUTH_TEXT.cancel}
          </button>
        )}
        <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
          {busy ? UZUM_KEY_TEXT.connecting : UZUM_KEY_TEXT.connectButton}
        </button>
      </div>
    </form>
  );
}

/** Uzum serverining xom javobi ("(500) — /v1/…{json}") o'rniga nima bo'lgani va nima qilish kerakligi. */
function plainError(message: string): string {
  const code = /^Uzum xato qaytardi \((\d+)\)/.exec(message)?.[1];
  return code ? tr`Uzum hozir ma'lumot bermayapti (xato ${code}). Birozdan keyin o'zimiz yana urinamiz.` : translate(message);
}
