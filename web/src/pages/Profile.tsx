// Profil: hisob, do'kon tanlash, o'z Uzum kalitini ulash (yangilash, hisob boshlangan sana) va chiqish. Faqat sozlamalar.
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AUTH_TEXT, formatDateLabel, UZUM_KEY_TEXT, USER_TEXT } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { initialOf, PageHeader } from '../components/Layout.tsx';
import { ShopSwitcher } from '../components/ShopSwitcher.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { timeAgo } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useSession } from '../session.tsx';
import { useShop } from '../shop.tsx';
import { applyTheme, readTheme, type Theme } from '../theme.ts';

export function ProfilePage() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const name = user?.displayName || USER_TEXT.fallbackName;

  return (
    <div className="page profile">
      <PageHeader title="Profil" />

      <section className="profile-user" aria-label="Hisob">
        <span className="avatar avatar--lg" aria-hidden="true">
          {initialOf(name)}
        </span>
        <span className="profile-user__text">
          <span className="profile-user__name">{name}</span>
          <span className="profile-user__hint">
            <Icon name="telegram" size={16} />
            {user?.username ? `@${user.username}` : USER_TEXT.viaTelegram}
          </span>
        </span>
      </section>

      <ShopSwitcher />

      <section className="profile-group" aria-labelledby="uzum-title">
        <h2 id="uzum-title" className="profile-group__title">
          {UZUM_KEY_TEXT.sectionTitle}
        </h2>
        <UzumConnection />
      </section>

      <section className="profile-group" aria-labelledby="theme-title">
        <h2 id="theme-title" className="profile-group__title">
          Ko'rinish
        </h2>
        <ThemePicker />
      </section>

      <button
        type="button"
        className="profile-logout"
        onClick={async () => {
          await logout();
          navigate('/kirish');
        }}
      >
        <Icon name="logout" size={20} />
        {USER_TEXT.logout}
      </button>
    </div>
  );
}

const THEMES: { id: Theme; label: string; icon: 'sync' | 'sun' | 'moon' }[] = [
  { id: 'system', label: 'Avto', icon: 'sync' },
  { id: 'light', label: "Yorug'", icon: 'sun' },
  { id: 'dark', label: "Qorong'i", icon: 'moon' },
];

/** Yorug' / qorong'i ko'rinish. "Avto" — telefon yoki kompyuter sozlamasi bo'yicha. */
function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  return (
    <div className="theme-picker" role="radiogroup" aria-label="Ko'rinish">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={theme === t.id}
          className={`theme-picker__option${theme === t.id ? ' is-active' : ''}`}
          onClick={() => {
            applyTheme(t.id);
            setTheme(t.id);
          }}
        >
          <Icon name={t.icon} size={18} />
          {t.label}
        </button>
      ))}
    </div>
  );
}

function UzumConnection() {
  const toast = useToast();
  const { shops, shop } = useShop();
  // Holat joriy do'kon bo'yicha (bog'langanmi) — do'kon almashsa qayta yuklanadi.
  const status = useAsync(() => api.uzumStatus(), [shop?.id]);
  const [syncing, setSyncing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const s = status.data;

  if (status.loading && !s) return <SkeletonList rows={2} />;
  if (status.error) return <ErrorBox error={status.error} onRetry={status.reload} />;
  if (!s) return null;
  if (!s.available) return <p className="profile-row__hint">{UZUM_KEY_TEXT.unavailable}</p>;

  async function sync() {
    setSyncing(true);
    try {
      // Serverda bitta so'rov vaqt bilan cheklangan bo'lishi mumkin (Netlify) — tugaguncha davom ettiramiz.
      let imported = 0;
      let applied = 0;
      for (let i = 0; i < 20; i++) {
        const { report } = await api.uzumSync();
        imported += report.imported;
        applied += report.changes.applied;
        if (report.done) break;
      }
      const parts = [imported && `${imported} ta yangi SKU`, applied && `${applied} ta yangi yozuv`].filter(Boolean);
      toast.show({ tone: 'ok', message: parts.length ? `Yangilandi: ${parts.join(', ')}` : 'Yangilandi' });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSyncing(false);
      status.reload();
    }
  }

  if (!s.configured || s.invalid || replacing) {
    return (
      <ConnectForm
        invalid={s.invalid && !replacing}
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
  const linkedNames = shops.filter((x) => x.uzumShopId != null && s.shopIds.includes(x.uzumShopId)).map((x) => x.name);
  return (
    <>
      <div className="profile-card">
        <div className="profile-row">
          <span className={`profile-row__icon ${s.lastError ? 'is-error' : 'is-ok'}`} aria-hidden="true">
            <Icon name={s.lastError ? 'written_off' : 'check'} size={18} />
          </span>
          <span className="profile-row__text">
            <span className="profile-row__title">{s.lastError ? "Bog'lanishda muammo" : "Bog'langan"}</span>
            <span className="profile-row__hint">
              {busy ? 'Yangilanmoqda…' : s.lastSyncAt ? `Yangilandi ${timeAgo(s.lastSyncAt)}` : 'Hali yangilanmagan'}
            </span>
            {linkedNames.length > 0 && <span className="profile-row__hint">{UZUM_KEY_TEXT.linkedShops(linkedNames.join(', '))}</span>}
          </span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={sync} disabled={busy}>
            <Icon name="sync" size={18} className={busy ? 'spin' : undefined} />
            Yangilash
          </button>
        </div>
        {s.lastError && <p className="profile-card__error">{s.lastError}</p>}
        {!s.shopLinked && <p className="profile-row__hint">{UZUM_KEY_TEXT.shopNotLinked}</p>}
        <SyncFrom value={s.syncFrom} onSaved={status.reload} />
        <div className="profile-row uzum-key-actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setReplacing(true)}>
            <Icon name="edit" size={18} />
            {UZUM_KEY_TEXT.replaceKey}
          </button>
          <button type="button" className="btn btn--ghost btn--sm uzum-key-actions__danger" onClick={() => setConfirmDisconnect(true)}>
            <Icon name="close" size={18} />
            {UZUM_KEY_TEXT.disconnect}
          </button>
        </div>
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

/** O'z Uzum API kalitini kiritish. Kalit serverda tekshiriladi va shifrlab saqlanadi; brauzerga qaytarilmaydi. */
function ConnectForm({
  invalid,
  onCancel,
  onConnected,
}: {
  invalid: boolean;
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
    <div className="profile-card">
      <form className="setup uzum-connect" onSubmit={submit} noValidate>
        <p className="profile-row__title">{UZUM_KEY_TEXT.connectTitle}</p>
        {invalid ? (
          <p className="notice notice--error" role="alert">
            {UZUM_KEY_TEXT.invalid}
          </p>
        ) : (
          <p className="profile-row__hint">{UZUM_KEY_TEXT.connectHint}</p>
        )}
        <ol className="steps">
          {UZUM_KEY_TEXT.steps.map((step) => (
            <li key={step}>{step}</li>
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
        <div className="row-actions">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? UZUM_KEY_TEXT.connecting : UZUM_KEY_TEXT.connectButton}
          </button>
          {onCancel && (
            <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
              {AUTH_TEXT.cancel}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function SyncFrom({ value, onSaved }: { value: string | null; onSaved: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(value ?? '');

  return (
    <div className="profile-row profile-row--stack">
      <button type="button" className="profile-row__button" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
        <span className="profile-row__icon" aria-hidden="true">
          <Icon name="calendar" size={18} />
        </span>
        <span className="profile-row__text">
          <span className="profile-row__title">Hisob boshlangan sana</span>
          <span className="profile-row__hint">{value ? formatDateLabel(value) : 'Belgilanmagan'}</span>
        </span>
        <Icon name="expand" size={18} className={`profile-row__chevron${editing ? ' is-open' : ''}`} />
      </button>
      {editing && (
        <div className="profile-row__editor">
          <p className="profile-row__hint">
            Shu sanadan oldingi Uzum hujjatlari hisobga olinmaydi. Oldinga surish yozilganlarni o'chirmaydi; orqaga surish eski hujjatlarni
            ham yozadi.
          </p>
          <div className="row-actions">
            <input type="date" className="input input--short" value={date} onChange={(e) => setDate(e.target.value)} />
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={async () => {
                try {
                  await api.uzumSetSyncFrom(date);
                  toast.show({ tone: 'ok', message: 'Sana saqlandi' });
                  setEditing(false);
                  onSaved();
                } catch (err) {
                  toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
                }
              }}
            >
              Saqlash
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
