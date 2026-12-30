// Profil menyusi: hisobga tegishli hamma narsa bitta oynada. Kompyuterda yon paneldagi ism ustida, telefonda pastdan chiqadi.
// Til va ko'rinish shu yerning o'zida almashadi; qolgani o'z sahifasini ochadi. Yon panelda faqat har kungi ish qoladi.
import { tr } from '../../../domain/i18n.ts';
import type { ReactNode, RefObject } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { USER_TEXT } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { money } from '../format.ts';
import { useSession } from '../session.tsx';
import { openAccount, useShop } from '../shop.tsx';
import { useTariff } from '../tariff.tsx';
import { tariffTitle } from '../tariffText.ts';
import { Icon, type IconName } from './Icon.tsx';
import { LangPicker } from './LangPicker.tsx';
import { Pop } from './Pop.tsx';
import { ThemePicker } from './ThemePicker.tsx';

/** Menyudan ochiladigan sahifalar: ulardan birida turilsa, ism ham belgilangan bo'ladi. */
export const PROFILE_PATHS = ['/profil', '/obuna', '/dokonlar', '/boshqaruv', '/boglanish', '/taklif-qoldirish'];

/** Ism bosh harfi — avatar uchun. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S';
}

export function ProfileMenu({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { user, logout } = useSession();
  const { owner, supply, accounts, account } = useShop();
  const { data } = useTariff();
  const navigate = useNavigate();
  const name = user?.displayName || USER_TEXT.fallbackName;
  const row = (to: string, icon: IconName, label: string, side?: ReactNode) => (
    <li>
      <NavLink to={to} className={({ isActive }) => `pm-row${isActive && !to.includes('#') ? ' is-here' : ''}`} onClick={onClose}>
        <Icon name={icon} size={20} /><span>{label}</span>{side}
      </NavLink>
    </li>
  );
  return (
    <Pop anchor={anchor} label={tr`Profil menyusi`} className="pm" onClose={onClose}>
      <div className="pm-who">
        <span className="avatar" aria-hidden="true">{initialOf(name)}</span>
        <span><b>{name}</b><small>{user?.username ? `@${user.username}` : USER_TEXT.viaTelegram}</small></span>
        <button type="button" className="pm-close" aria-label={tr`Yopish`} onClick={onClose}><Icon name="close" size={20} /></button>
      </div>
      {accounts.length > 1 && (
        <ul role="list" aria-label={tr`Qaysi hisobda ishlayapsiz`}>
          {accounts.map((a) => (
            <li key={a.id}>
              <button type="button" className="pm-row" aria-current={a.id === account} onClick={() => (a.id === account ? onClose() : openAccount(a.id))}>
                <Icon name="store" size={20} /><span>{a.name}</span>{a.id === account && <Icon name="check" size={18} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {owner && (
        <ul role="list">
          {row('/obuna', 'coins', tr`Obuna`, data?.tariff && <em>{tariffTitle(data.tariff)}</em>)}
          {data?.topUpUrl && (
            <li>
              <a href={data.topUpUrl} target="_blank" rel="noopener noreferrer" className="pm-row" title={tr`Telegram botda to'ldiriladi`} onClick={onClose}>
                <Icon name="wallet" size={20} /><span>{tr`Balansni to'ldirish`}</span><em>{tr`${money(data.balance)} so'm`}</em>
              </a>
            </li>
          )}
          {supply && row('/dokonlar', 'store', tr`Do'kon ulash`)}
          {row('/profil#uzum', 'link', tr`Uzum API kaliti`)}
          {row('/profil#notify', 'telegram', tr`Telegram hisoboti`)}
          {data?.admin && row('/boshqaruv', 'sliders', tr`Boshqaruv`)}
        </ul>
      )}
      <div className="pm-set">
        <div className="pm-pick"><Icon name="globe" size={20} /><span>{tr`Til`}</span><LangPicker compact before={owner ? (next) => api.saveNotifications({ lang: next }) : undefined} /></div>
        <div className="pm-pick"><Icon name="sun" size={20} /><span>{tr`Ko'rinish`}</span><ThemePicker compact /></div>
      </div>
      <ul role="list">
        {supply && row('/boglanish', 'phone', tr`Bog'lanish`)}
        {supply && row('/taklif-qoldirish', 'bulb', tr`Taklif qoldirish`)}
        <li>
          <button type="button" className="pm-row" onClick={() => void logout().then(() => navigate('/kirish'))}><Icon name="logout" size={20} /><span>{USER_TEXT.logout}</span></button>
        </li>
      </ul>
    </Pop>
  );
}
