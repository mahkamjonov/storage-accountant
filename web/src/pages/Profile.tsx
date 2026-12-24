// Profil — sozlamalar sahifasi: hisob, Uzum Market ulanishi (holat, do'konlar, hisob sanasi, kalit), Telegram bildirishnomalari va ko'rinish.
// Kompyuterda har bir bo'lim: chapda nomi va izohi, o'ngda karta. Telefonda — ustma-ust.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AUTH_TEXT, formatDateLabel, UZUM_KEY_TEXT, USER_TEXT } from '../../../domain/index.ts';
import { api, type NotifyStatus, type UzumShopStatus } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { initialOf, PageHeader } from '../components/Layout.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num, timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useSession } from '../session.tsx';
import { openAccount, useShop } from '../shop.tsx';
import { applyTheme, readTheme, type Theme } from '../theme.ts';
import { useUzumSync } from '../uzumSync.ts';

const UZUM_LOGO = '/marketplaces/uzum.png';

export function ProfilePage() {
  const { hash } = useLocation();
  const { owner, accounts } = useShop();
  // /profil#omborlar kabi havola — o'sha bo'limga tushiriladi.
  useEffect(() => {
    if (!hash) return;
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }), 50);
    return () => window.clearTimeout(t);
  }, [hash]);
  return (
    <div className="page settings">
      <PageHeader title="Profil" subtitle={owner ? "Hisob, Uzum Market ulanishi, bildirishnomalar va ko'rinish" : "Hisob va ko'rinish"} />
      <Section id="account" title="Hisob" description="Telegram orqali kirasiz — parol kerak emas.">
        <AccountCard />
      </Section>
      {accounts.length > 0 && (
        <Section id="work" title="Qaysi hisobda ishlayapsiz" description="Do'kon egasi sizni xodim qilib qo'shgan. O'z hisobingizga ham o'tishingiz mumkin.">
          <AccountPicker />
        </Section>
      )}
      {owner && (
      <>
      <Section
        id="uzum"
        title={UZUM_KEY_TEXT.sectionTitle}
        description="Nakladnoy, sotuv va qaytarishlar Uzumdan o'zi yoziladi. Kalit shifrlangan holda saqlanadi."
      >
        <UzumConnection />
      </Section>
      <Section
        id="notify"
        title="Bildirishnomalar"
        description="Har kuni Slotbox botidan qisqa hisobot: nima tugadi, nima tez orada tugaydi va nimani Uzumga jo'natish vaqti keldi."
      >
        <Notifications />
      </Section>
      </>
      )}
      <Section id="theme" title="Ko'rinish" description="«Avto» — telefon yoki kompyuter sozlamasiga qarab.">
        <ThemePicker />
      </Section>
    </div>
  );
}

/** Bo'lim: kompyuterda chapda nomi va izohi, o'ngda mazmuni. */
function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} className="settings-section" aria-labelledby={`${id}-title`}>
      <header className="settings-section__head">
        <h2 id={`${id}-title`} className="settings-section__title">
          {title}
        </h2>
        <p className="settings-section__desc">{description}</p>
      </header>
      <div className="settings-section__body">{children}</div>
    </section>
  );
}

// ---------- Hisob ----------

function AccountCard() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const name = user?.displayName || USER_TEXT.fallbackName;
  return (
    <div className="panel">
      <div className="account">
        <span className="avatar avatar--lg" aria-hidden="true">
          {initialOf(name)}
        </span>
        <span className="account__text">
          <span className="account__name">{name}</span>
          <span className="account__meta">
            <Icon name="telegram" size={14} />
            {user?.username ? `@${user.username}` : USER_TEXT.viaTelegram}
          </span>
        </span>
        <button
          type="button"
          className="btn btn--secondary btn--sm account__logout"
          onClick={async () => {
            await logout();
            navigate('/kirish');
          }}
        >
          <Icon name="logout" size={16} />
          {USER_TEXT.logout}
        </button>
      </div>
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
            <span className="row__meta">{a.mine ? "O'z do'konlaringiz" : 'Xodim sifatida'}</span>
          </span>
          {a.id === account && <Icon name="check" size={20} />}
        </button>
      ))}
    </div>
  );
}

// ---------- Ko'rinish ----------

const THEMES: { id: Theme; label: string; icon: IconName }[] = [
  { id: 'system', label: 'Avto', icon: 'sync' },
  { id: 'light', label: "Yorug'", icon: 'sun' },
  { id: 'dark', label: "Qorong'i", icon: 'moon' },
];

function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  return (
    <div className="panel panel--pad">
      <div className="segmented segmented--fill" role="radiogroup" aria-label="Ko'rinish">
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
    </div>
  );
}

// ---------- Telegram bildirishnomalari ----------

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);
const DAY_OPTIONS = [7, 14, 21, 30];
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

function Notifications() {
  const toast = useToast();
  const state = useAsync(() => api.notifications(), []);
  const [saved, setSaved] = useState<NotifyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const s = saved ?? state.data;

  if (state.loading && !s) return <SkeletonList rows={2} />;
  if (state.error && !s) return <ErrorBox error={state.error} onRetry={state.reload} />;
  if (!s) return null;

  async function save(patch: Partial<Pick<NotifyStatus, 'enabled' | 'hour' | 'days'>>) {
    setBusy(true);
    try {
      const next = await api.saveNotifications(patch);
      setSaved(next);
      if (patch.enabled === true) toast.show({ tone: 'ok', message: `Yoqildi: har kuni ${hh(next.hour)} da` });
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
      toast.show({ tone: 'ok', message: "Hisobot Telegram'ga yuborildi" });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
      state.reload();
      setSaved(null);
    } finally {
      setTesting(false);
    }
  }

  const off = !s.available;
  return (
    <div className="panel">
      <div className="integration">
        <span className="integration__icon" aria-hidden="true">
          <Icon name="telegram" size={20} />
        </span>
        <span className="integration__text">
          <span className="integration__name">Kunlik hisobot</span>
          <span className="integration__meta">
            {off ? 'Hozircha mavjud emas' : s.enabled ? `Har kuni ${hh(s.hour)} da, Slotbox botidan` : "O'chiq"}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={s.enabled}
          aria-label="Kunlik hisobot"
          className="switch"
          disabled={off || busy}
          onClick={() => save({ enabled: !s.enabled })}
        >
          <span className="switch__thumb" />
        </button>
      </div>
      {off && <p className="panel__note">Telegram bildirishnomalari serverda hali yoqilmagan (bot tokeni kerak).</p>}
      {!off && s.lastError && (
        <p className="panel__alert" role="alert">
          <Icon name="close" size={14} />
          {s.lastError}
        </p>
      )}
      {!off && (
        <dl className="setting-list">
          <div className="setting">
            <dt className="setting__label">Yuborish vaqti</dt>
            <dd className="setting__value">
              <select
                className="input input--short"
                value={s.hour}
                disabled={busy}
                aria-label="Yuborish vaqti"
                onChange={(e) => save({ hour: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {hh(h)}
                  </option>
                ))}
              </select>
              <span className="setting__hint">Toshkent vaqti. Kechagi sotuv va foyda, zararga sotilayotgan, tugayotgan va yo'qolgan tovarlar keladi.</span>
            </dd>
          </div>
          <div className="setting">
            <dt className="setting__label">Ogohlantirish</dt>
            <dd className="setting__value">
              <select
                className="input input--short"
                value={s.days}
                disabled={busy}
                aria-label="Necha kun ichida tugaydiganlar"
                onChange={(e) => save({ days: Number(e.target.value) })}
              >
                {DAY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} kun
                  </option>
                ))}
              </select>
              <span className="setting__hint">Shuncha kun ichida tugaydigan mahsulotlar haqida. Oxirgi 30 kunlik sotuv bo'yicha.</span>
            </dd>
          </div>
        </dl>
      )}
      {!off && (
        <div className="panel__footer">
          <span className="panel__footer-text">
            {s.lastSentAt ? `Oxirgi hisobot: ${timeAgo(s.lastSentAt)}` : 'Hali yuborilmagan'}
          </span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={test} disabled={testing}>
            <Icon name="telegram" size={16} />
            {testing ? 'Yuborilmoqda…' : 'Hozir yuborish'}
          </button>
        </div>
      )}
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
  return (
    <>
      <div className="panel">
        <UzumHeader status={s} busy={busy} onSync={sync} />
        {s.lastError && (
          <p className="panel__alert" role="alert">
            <Icon name="close" size={14} />
            {s.lastError}
          </p>
        )}
        <UzumStats status={s} />
        <LinkedShops status={s} />
        <dl className="setting-list">
          <SyncFrom value={s.syncFrom} onSaved={status.reload} />
          <div className="setting">
            <dt className="setting__label">API kaliti</dt>
            <dd className="setting__value">
              <span className="setting__mono" aria-label="Kalit yashirilgan">
                ••••••••••••
              </span>
              <span className="setting__hint">{UZUM_KEY_TEXT.keySafe}</span>
            </dd>
            <dd className="setting__action">
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setReplacing(true)}>
                Almashtirish
              </button>
            </dd>
          </div>
        </dl>
      </div>

      <div className="danger-zone">
        <span className="danger-zone__text">
          <span className="danger-zone__title">{UZUM_KEY_TEXT.disconnect}</span>
          <span className="danger-zone__hint">Do'konlar ro'yxatdan yo'qoladi, ma'lumotlar o'chmaydi.</span>
        </span>
        <button type="button" className="btn btn--danger-outline btn--sm" onClick={() => setConfirmDisconnect(true)}>
          Uzish
        </button>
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
        <span className="integration__name">
          Uzum Market
          <span className={`status status--${tone === 'ok' ? 'connected' : 'danger'}`}>
            {s.lastError ? "Bog'lanishda muammo" : 'Ulangan'}
          </span>
        </span>
        <span className="integration__meta">
          {busy ? 'Yangilanmoqda…' : s.lastSyncAt ? `Oxirgi yangilanish: ${timeAgo(s.lastSyncAt)}` : 'Hali yangilanmagan'}
        </span>
      </span>
      <button type="button" className="btn btn--secondary btn--sm integration__action" onClick={onSync} disabled={busy} aria-label="Uzum'dan yangilash">
        <Icon name="sync" size={16} className={busy ? 'spin' : undefined} />
        <span className="btn__label">Yangilash</span>
      </button>
    </div>
  );
}

/** Uzumdan kelgan hujjatlar: nechtasi yozildi, nechtasi kutmoqda. */
function UzumStats({ status: s }: { status: UzumShopStatus }) {
  const waiting = s.counts.pending + s.counts.unmatched;
  return (
    <div className="stat-row">
      <div className="stat">
        <span className="stat__value">{num(s.shopIds.length)}</span>
        <span className="stat__label">Do'konlar</span>
      </div>
      <div className="stat">
        <span className="stat__value">{num(s.counts.applied)}</span>
        <span className="stat__label">Yozilgan hujjatlar</span>
      </div>
      <div className="stat">
        <span className={`stat__value${waiting ? ' is-warn' : ''}`}>{num(waiting)}</span>
        <span className="stat__label">Kutilmoqda</span>
      </div>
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
      <p className="shop-list__title">Do'konlar</p>
      <ul role="list">
        {linked.map((x) => {
          const current = !allShops && x.id === shop?.id;
          return (
            <li key={x.id}>
              <button type="button" className={`shop-list__item${current ? ' is-current' : ''}`} onClick={() => select(x.id)} aria-current={current}>
                <Icon name="store" size={16} />
                <span className="shop-list__name">{x.name}</span>
                <span className="shop-list__count">{x.productCount ? `${num(x.productCount)} ta mahsulot` : "Mahsulot yo'q"}</span>
                {current && <span className="shop-list__badge">Tanlangan</span>}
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
      toast.show({ tone: 'ok', message: 'Sana saqlandi' });
      setEditing(false);
      onSaved();
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`setting${editing ? ' is-editing' : ''}`}>
      <dt className="setting__label">Hisob boshlangan sana</dt>
      <dd className="setting__value">
        {editing ? (
          <>
            <input type="date" className="input input--short" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Hisob boshlangan sana" />
            <span className="setting__hint">
              Shu sanadan oldingi hujjatlar qoldiqqa yozilmaydi, sotuvlari hisobotda baribir chiqadi. Oldinga surish yozilganlarni o'chirmaydi; orqaga surish eski hujjatlarni ham yozadi.
            </span>
          </>
        ) : (
          <span>{value ? formatDateLabel(value) : 'Belgilanmagan'}</span>
        )}
      </dd>
      <dd className="setting__action">
        {editing ? (
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)} disabled={saving}>
              Bekor
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving || !date}>
              {saving ? 'Saqlanmoqda…' : 'Saqlash'}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              setDate(value ?? '');
              setEditing(true);
            }}
          >
            O'zgartirish
          </button>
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
