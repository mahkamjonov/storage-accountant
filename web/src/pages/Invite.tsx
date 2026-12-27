// Taklif havolasi (/taklif/...): xodim kim qo'shayotganini va nima ochilishini ko'rib, qabul qiladi.
import { tr } from '../../../domain/i18n.ts';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { STAFF_SECTION_TEXT } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { Brand } from '../components/Brand.tsx';
import { Loading } from '../components/ui.tsx';
import { useAsync } from '../hooks.ts';
import { useSession } from '../session.tsx';
import { openAccount } from '../shop.tsx';

export function InvitePage() {
  const { token = '' } = useParams();
  const { user, logout } = useSession();
  const state = useAsync(() => api.invite(token), [token]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invite = state.data?.invite;

  async function join() {
    setBusy(true);
    setError(null);
    try {
      openAccount((await api.acceptInvite(token)).account);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <main className="invite">
      <div className="invite__card">
        <Brand height={36} />
        {!invite ? (
          state.error ? (
            <>
              <h1 className="invite__title">{tr`Havola ishlamayapti`}</h1>
              <p className="invite__lead" role="alert">{state.error.message}</p>
              <Link to="/" className="btn btn--secondary btn--block">{tr`Sellerbox'ni ochish`}</Link>
            </>
          ) : (
            <Loading />
          )
        ) : invite.own ? (
          <>
            <h1 className="invite__title">{tr`Bu havola xodimingiz uchun`}</h1>
            <p className="invite__lead">{tr`Uni xodimga yuboring: u o'z Telegrami bilan kirib qabul qiladi.`}</p>
            <Link to="/xodimlar" className="btn btn--secondary btn--block">{tr`Xodimlarga qaytish`}</Link>
          </>
        ) : (
          <>
            <h1 className="invite__title">{tr`${invite.owner} sizni xodim qilib qo'shmoqchi`}</h1>
            <p className="invite__lead">{invite.shops.length > 1 ? tr`Do'konlar` : tr`Do'kon`}: {invite.shops.join(', ')}</p>
            <ul className="invite__sections" role="list">
              {invite.sections.map((s) => <li key={s}><Icon name="check" size={18} />{STAFF_SECTION_TEXT[s].name}</li>)}
            </ul>
            {error && <p className="notice notice--error" role="alert">{error}</p>}
            <button type="button" className="btn btn--primary btn--block btn--lg" disabled={busy} onClick={() => void join()}>{busy ? tr`Qo'shilmoqda…` : tr`Qo'shilish`}</button>
            <p className="invite__who">{tr`${user?.displayName ?? ''} sifatida kirgansiz. `}<button type="button" className="text-link" onClick={() => void logout()}>{tr`Boshqa Telegram bilan kirish`}</button>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
