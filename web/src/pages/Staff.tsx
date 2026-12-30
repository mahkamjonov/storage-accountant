// Xodimlar (faqat egasiga): taklif havolasi, kimga qaysi do'kon va bo'lim ochiq. Xodim o'z Telegrami bilan kiradi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { INVITE_DAYS, STAFF_SECTION_TEXT, STAFF_SECTIONS, type StaffMember, type StaffSection } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { initialOf } from '../components/ProfileMenu.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { num } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { LitOffer } from '../components/Lit.tsx';
import { planWith, plansWith, usePackages } from '../packages.ts';
import { useShop } from '../shop.tsx';
import { useTariff } from '../tariff.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function StaffPage() {
  const { packages } = usePackages();
  const state = useAsync(() => api.staff(), []);
  /** Ochiq oyna: yangi xodim yoki tahrirlanayotgani. */
  const [dialog, setDialog] = useState<StaffMember | 'new' | null>(null);
  const staff = state.data?.staff ?? [];
  const limit = useTariff().data?.tariff?.staff ?? null;
  const full = limit !== null && staff.length >= limit;
  /** Ko'proq xodim sig'adigan obuna; eng kattasi to'lgan bo'lsa — yo'q. */
  const more = planWith(packages, (p) => p.staff === null || p.staff > staff.length);
  const add = (
    <button type="button" className="btn btn--primary" disabled={!state.data} onClick={() => setDialog('new')}>
      <Icon name="plus" size={18} />{tr`Xodim qo'shish`}</button>
  );
  return (
    <div className="page staff-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">{tr`Xodimlar`}</h1>
          <p className="plan-header__sub">{tr`Xodim o'z Telegrami bilan kiradi va faqat siz ochgan bo'limlarni ko'radi. Uzum kaliti va xodimlar ro'yxati unga ko'rinmaydi.`}</p>
        </div>
        {staff.length > 0 && !full && add}
      </header>
      {full && staff.length > 0 && <p className={more ? 'lit lit-line sb-night' : 'notice notice--muted'}><span>{limit ? tr`Obunangizda ${num(limit)} ta xodim bor. Ko'proq xodim uchun obunani yangilang.` : tr`Obunangizda xodim yo'q: qo'shganlaringiz ro'yxatda turadi, lekin kira olmaydi.`}</span>{more && <Link className="btn lit__go" to="/obuna">{tr`Obunalarni ko'rish`}</Link>}</p>}
      {!state.data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={3} />
      ) : staff.length === 0 && full ? (
        <LitOffer plan={more} title={more ? tr`Xodim qo'shish ${plansWith(packages, (p) => p.staff !== 0)} obunasida bor` : tr`Xodim qo'shish hozircha yopiq.`}>
          {tr`Omborchi yoki menejeringiz o'z Telegrami bilan kiradi, siz ochgan bo'limlarda ishlaydi.`}
        </LitOffer>
      ) : staff.length === 0 ? (
        <Empty title={tr`Hali xodim yo'q`} action={add}>{tr`Omborchi yoki menejeringizni qo'shing. Unga bitta havola yuborasiz, parol kerak emas.`}</Empty>
      ) : (
        <ul className="panel staff-list" role="list">
          {staff.map((m) => <StaffRow key={m.id} m={m} onOpen={() => setDialog(m)} />)}
        </ul>
      )}
      {dialog && <StaffDialog member={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} onChange={state.reload} />}
    </div>
  );
}

function inviteState(m: StaffMember): { text: string; tone: string } | null {
  if (!m.inviteUntil) return null;
  const left = Math.ceil((Date.parse(m.inviteUntil) - Date.now()) / 86_400_000);
  return left > 0 ? { text: tr`Hali qo'shilmagan, havola yana ${left} kun ishlaydi`, tone: 'warn' } : { text: tr`Havola eskirgan`, tone: 'danger' };
}

function StaffRow({ m, onOpen }: { m: StaffMember; onOpen: () => void }) {
  const { shops } = useShop();
  const invite = inviteState(m);
  const names = m.shopIds.flatMap((id) => shops.find((s) => s.id === id)?.name ?? []);
  const where = shops.length > 1 ? (names.length === shops.length ? tr`Hamma do'kon` : names.join(', ')) : '';
  const what = m.sections.length === STAFF_SECTIONS.length ? tr`Hamma bo'lim` : m.sections.map((s) => STAFF_SECTION_TEXT[s].name).join(', ');
  return (
    <li>
      <button type="button" className="staff-row" onClick={onOpen}>
        <span className="avatar" aria-hidden="true">{initialOf(m.name)}</span>
        <span className="staff-row__text">
          <strong>{m.name}</strong>
          {invite ? <span className={`staff-row__state is-${invite.tone}`}>{invite.text}</span> : m.person && <span>{m.person.username ? `@${m.person.username}` : m.person.name}</span>}
          <span>{[where, what].filter(Boolean).join(': ')}</span>
        </span>
        <Icon name="chevron" size={18} />
      </button>
    </li>
  );
}

function StaffDialog({ member, onClose, onChange }: { member: StaffMember | null; onClose: () => void; onChange: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const { shops } = useShop();
  const [name, setName] = useState(member?.name ?? '');
  const [sections, setSections] = useState<StaffSection[]>(member?.sections ?? ['ombor']);
  const [shopIds, setShopIds] = useState<string[]>(member?.shopIds ?? shops.map((s) => s.id));
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const ready = name.trim() !== '' && sections.length > 0 && shopIds.length > 0;
  const linkOf = (token: string) => `${window.location.origin}/taklif/${token}`;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }
  const submit = () =>
    run(async () => {
      const input = { name, sections, shopIds };
      if (member) {
        await api.updateStaff(member.id, input);
        toast.show({ tone: 'ok', message: tr`Saqlandi` });
        onChange();
        ref.current?.close();
      } else {
        const { token } = await api.addStaff(input);
        setLink(linkOf(token));
        onChange();
      }
    });
  const renew = () =>
    run(async () => {
      setLink(linkOf((await api.renewInvite(member!.id)).token));
      onChange();
    });

  return (
    <dialog ref={ref} className="dialog staff-dialog" onClose={(e) => e.target === ref.current && onClose()} aria-labelledby="staff-title">
      <div className="dialog__header">
        <h2 id="staff-title" className="dialog__title">{link ? tr`Havolani ${name.trim()}ga yuboring` : member ? member.name : tr`Xodim qo'shish`}</h2>
        <button type="button" className="icon-btn" aria-label={tr`Yopish`} onClick={() => ref.current?.close()}><Icon name="close" size={20} /></button>
      </div>
      {link ? (
        <InviteLink link={link} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="field">
            <span className="field-label">{tr`Ismi`}</span>
            <input className="input" value={name} maxLength={60} autoComplete="off" placeholder={tr`Masalan, Aziz`} onChange={(e) => setName(e.target.value)} />
          </label>
          {shops.length > 1 && (
            <fieldset className="staff-picks staff-picks--shops">
              <legend className="field-label">{tr`Qaysi do'konlar`}</legend>
              {shops.map((s) => (
                <label key={s.id} className="staff-pick">
                  <input type="checkbox" checked={shopIds.includes(s.id)} onChange={() => setShopIds(flip(shopIds, s.id))} />
                  <span><strong>{s.name}</strong></span>
                </label>
              ))}
            </fieldset>
          )}
          <fieldset className="staff-picks">
            <legend className="field-label">{tr`Qaysi bo'limlar`}</legend>
            {STAFF_SECTIONS.map((s) => (
              <label key={s} className="staff-pick">
                <input type="checkbox" checked={sections.includes(s)} onChange={() => setSections(flip(sections, s))} />
                <span>
                  <strong>{STAFF_SECTION_TEXT[s].name}</strong>
                  <small>{STAFF_SECTION_TEXT[s].hint}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <div className="dialog__actions staff-dialog__actions">
            {member && <button type="button" className="btn btn--ghost staff-dialog__remove" disabled={busy} onClick={() => setRemoving(true)}>{tr`O'chirish`}</button>}
            {member?.inviteUntil && <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void renew()}>{tr`Yangi havola`}</button>}
            <button type="submit" className="btn btn--primary" disabled={busy || !ready}>{busy ? tr`Kuting…` : member ? tr`Saqlash` : tr`Havola yaratish`}</button>
          </div>
        </form>
      )}
      {member && (
        <ConfirmDialog
          open={removing}
          danger
          title={tr`${member.name} o'chirilsinmi?`}
          confirmLabel={tr`O'chirish`}
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await api.removeStaff(member.id);
            toast.show({ tone: 'ok', message: tr`${member.name} o'chirildi` });
            onChange();
            onClose();
          }}
        >
          <p>{tr`${member.person ? tr`U do'koningizga darrov kira olmay qoladi.` : tr`Yuborilgan havola ishlamay qoladi.`} U kiritgan ma'lumotlar saqlanadi.`}</p>
        </ConfirmDialog>
      )}
    </dialog>
  );
}

function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr`Sellerbox'da do'konimga xodim bo'lib qo'shiling`)}`;
  return (
    <>
      <p className="dialog__lead">{tr`Havola ${num(INVITE_DAYS)} kun ishlaydi va faqat bir kishi uchun. Uni boshqa hech kimga bermang.`}</p>
      <input className="input staff-link" readOnly value={link} aria-label={tr`Taklif havolasi`} onFocus={(e) => e.currentTarget.select()} />
      <div className="dialog__actions">
        <button type="button" className="btn btn--secondary" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => undefined)}>
          <Icon name={copied ? 'check' : 'copy'} size={18} />
          {copied ? tr`Nusxalandi` : tr`Nusxalash`}
        </button>
        <a href={share} target="_blank" rel="noopener noreferrer" className="btn btn--primary">
          <Icon name="telegram" size={18} />{tr`Telegramda yuborish`}</a>
      </div>
    </>
  );
}
