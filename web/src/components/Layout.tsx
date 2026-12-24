import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { USER_TEXT } from '../../../domain/index.ts';
import { useSession } from '../session.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Logo } from './Logo.tsx';

interface NavItem {
  to: string;
  label: string;
  /** Telefondagi pastki tabda (tor joy). */
  short?: string;
  icon: IconName;
}

/** Asosiy bo'limlar. Profil bu yerda emas: kompyuterda chap menyuning pastida, telefonda — yuqori o'ng burchakda. */
const NAV: NavItem[] = [
  { to: '/mahsulotlar', label: 'Ombor', icon: 'box' },
  { to: '/narx', label: 'Narx va foyda', short: 'Narx', icon: 'tag' },
  { to: '/taminot', label: "Ta'minlashlar", short: "Ta'minlash", icon: 'truck' },
  { to: '/taymslotlar', label: 'Taymslotlar', short: 'Taymslot', icon: 'clock' },
  { to: '/yoqolgan', label: "Yo'qolgan tovarlar", short: "Yo'qolgan", icon: 'lost' },
  { to: '/hisobotlar', label: 'Hisobotlar', icon: 'chart' },
];
const PROFILE: NavItem = { to: '/profil', label: 'Profil', icon: 'user' };

/** Ism bosh harfi — avatar uchun. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S';
}

/** Asosiy sahifalar: telefonda pastda tablar, kompyuterda chapda menyu. */
export function Layout() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const name = user?.displayName || USER_TEXT.fallbackName;
  // Kiritish ekranlarida telefondagi pastki menyu yashiriladi: diqqat bitta vazifada, "Saqlash" pastda.
  const focus = pathname.endsWith('/yangi') || pathname.endsWith('/tahrirlash') || pathname.startsWith('/taminot/');

  return (
    <div className={`shell${focus ? ' shell--focus' : ''}`}>
      <aside className="sidebar" aria-label="Asosiy menyu">
        <Link to="/" className="brand" aria-label="Slotbox — bosh sahifa">
          <Logo size={32} />
          <span className="brand__name">Slotbox</span>
        </Link>
        <nav className="sidebar__nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className="sidebar__link">
              <Icon name={n.icon} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <NavLink to={PROFILE.to} className="sidebar__account">
          <span className="avatar avatar--sm" aria-hidden="true">
            {initialOf(name)}
          </span>
          <span className="sidebar__account-text">
            <span className="sidebar__account-name">{name}</span>
            <span className="sidebar__account-hint">{PROFILE.label}</span>
          </span>
        </NavLink>
      </aside>

      <main className="main">
        {!focus && (
          <NavLink to={PROFILE.to} className="profile-btn" aria-label={PROFILE.label}>
            <Icon name={PROFILE.icon} />
          </NavLink>
        )}
        <Outlet />
      </main>

      <nav className="tabbar" aria-label="Asosiy menyu">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className="tabbar__link">
            <span className="tabbar__icon">
              <Icon name={n.icon} />
            </span>
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({
  title,
  back,
  actions,
  subtitle,
}: {
  title: ReactNode;
  back?: string | (() => void);
  actions?: ReactNode;
  subtitle?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="page-header">
      {back && (
        <button
          type="button"
          className="icon-btn page-header__back"
          aria-label="Orqaga"
          onClick={() => (typeof back === 'function' ? back() : navigate(back))}
        >
          <Icon name="back" />
        </button>
      )}
      <div className="page-header__text">
        <h1 className="page-header__title">{title}</h1>
        {subtitle && <div className="page-header__sub">{subtitle}</div>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}
