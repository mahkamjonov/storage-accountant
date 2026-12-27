// Bog'lanish: Sellerbox kontaktlari. Admin shu sahifaning o'zida kiritadi va o'zgartiradi.
import { tr } from '../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cleanContact, contactLink, CONTACT_FIELDS, phoneLabel, type ContactField, type Contacts } from '../../../domain/index.ts';
import { api, type ContactsView } from '../api.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { useToast } from '../components/Toast.tsx';
import { ErrorBox, SkeletonList } from '../components/ui.tsx';
import { useAsync } from '../hooks.ts';

const FIELDS: Record<ContactField, { label: string; icon: IconName; example: string; type?: string }> = {
  telegram: { label: 'Telegram', icon: 'telegram', example: '@slotbox_yordam' },
  phone: { label: tr`Telefon`, icon: 'phone', example: '+998 90 123 45 67', type: 'tel' },
  email: { label: 'Email', icon: 'mail', example: 'yordam@slotbox.uz', type: 'email' },
  instagram: { label: 'Instagram', icon: 'camera', example: '@slotbox.uz' },
  hours: { label: tr`Ish vaqti`, icon: 'clock', example: tr`Dushanba–shanba, 9:00–18:00` },
  address: { label: tr`Manzil`, icon: 'pin', example: tr`Toshkent shahri, …` },
};

const show = (f: ContactField, v: string) => (f === 'phone' ? phoneLabel(v) : f === 'telegram' || f === 'instagram' ? `@${v}` : v);

export function ContactsPage() {
  const state = useAsync(() => api.contacts(), []);
  const [saved, setSaved] = useState<ContactsView | null>(null);
  const [editing, setEditing] = useState(false);
  const view = saved ?? state.data;
  const filled = view ? CONTACT_FIELDS.filter((f) => view.contacts[f]) : [];

  return (
    <div className="page desk-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Bog'lanish`}</h1>
          <p className="plan-header__sub">{tr`Savolingiz bo'lsa, qulay usulda yozing yoki qo'ng'iroq qiling.`}</p>
        </div>
      </header>
      {!view ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={3} />
      ) : editing ? (
        <Edit
          contacts={view.contacts}
          onClose={() => setEditing(false)}
          onSaved={(v) => {
            setSaved(v);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <ul className="panel desk-list" role="list">
            {filled.map((f) => <Contact key={f} icon={FIELDS[f].icon} label={FIELDS[f].label} value={show(f, view.contacts[f]!)} href={contactLink(f, view.contacts[f]!)} />)}
            {filled.length === 0 && view.botUrl && <Contact icon="telegram" label={tr`Telegram bot`} value={`@${view.botUrl.split('/').pop()}`} href={view.botUrl} />}
            <li>
              <Link to="/taklif-qoldirish" className="desk-contact">
                <Icon name="bulb" />
                <span className="desk-contact__text"><small>{tr`Shu yerdan yozish`}</small><strong>{tr`Taklif, xato yoki savol`}</strong></span>
                <Icon name="chevron" size={18} />
              </Link>
            </li>
          </ul>
          {view.admin && (
            <button type="button" className="btn btn--secondary desk-edit" onClick={() => setEditing(true)}>
              <Icon name="edit" size={18} />
              {filled.length ? tr`Kontaktlarni o'zgartirish` : tr`Kontaktlarni kiritish`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Contact({ icon, label, value, href }: { icon: IconName; label: string; value: string; href: string | null }) {
  const body = (
    <>
      <Icon name={icon} />
      <span className="desk-contact__text"><small>{label}</small><strong>{value}</strong></span>
    </>
  );
  if (!href) return <li className="desk-contact">{body}</li>;
  const outside = href.startsWith('https:');
  return (
    <li>
      <a href={href} className="desk-contact" {...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {body}
        <Icon name="chevron" size={18} />
      </a>
    </li>
  );
}

function Edit({ contacts, onClose, onSaved }: { contacts: Contacts; onClose: () => void; onSaved: (v: ContactsView) => void }) {
  const toast = useToast();
  const [form, setForm] = useState(() => Object.fromEntries(CONTACT_FIELDS.map((f) => [f, contacts[f] ? show(f, contacts[f]) : ''])) as Record<ContactField, string>);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = Object.fromEntries(CONTACT_FIELDS.map((f) => [f, cleanContact(f, form[f])])) as Record<ContactField, ReturnType<typeof cleanContact>>;

  async function save() {
    setChecked(true);
    if (CONTACT_FIELDS.some((f) => clean[f].error)) return;
    setBusy(true);
    setError(null);
    try {
      const v = await api.saveContacts(Object.fromEntries(CONTACT_FIELDS.map((f) => [f, clean[f].value])) as Contacts);
      toast.show({ tone: 'ok', message: tr`Kontaktlar saqlandi` });
      onSaved(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="desk-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="field-hint">{tr`Kontaktlar saytdan foydalanadigan hammaga ko'rinadi. Bo'sh qoldirilgani chiqmaydi.`}</p>
      {CONTACT_FIELDS.map((f) => {
        const wrong = checked ? clean[f].error : undefined;
        return (
          <label key={f} className="field">
            <span className="field-label">{FIELDS[f].label}</span>
            <input className="input" type={FIELDS[f].type ?? 'text'} value={form[f]} placeholder={FIELDS[f].example} autoComplete="off" disabled={busy} aria-invalid={wrong ? true : undefined} onChange={(e) => setForm({ ...form, [f]: e.target.value })} />
            {wrong && <span className="field-error" role="alert">{wrong}</span>}
          </label>
        );
      })}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <div className="review__actions">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? tr`Saqlanmoqda…` : tr`Saqlash`}</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onClose}>{tr`Bekor qilish`}</button>
      </div>
    </form>
  );
}
