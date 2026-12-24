import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { USER_TEXT, type StaffSection } from '../../../domain/index.ts';
import { useSession } from '../session.tsx';
import { useShop } from '../shop.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import { useBalance, Wallet } from './Wallet.tsx';

interface NavItem {
  to: string;
  label: string;
  /** Telefondagi pastki tabda (tor joy). */
  short?: string;
  icon: IconName;
  /** Xodimga shu bo'lim ochiq bo'lsa ko'rinadi; 'owner' — faqat egasiga. */
  need?: StaffSection | 'owner';
}

/** Asosiy bo'limlar. Profil bu yerda emas: kompyuterda chap menyuning pastida, telefonda — yuqori o'ng burchakda. */
const NAV: NavItem[] = [
  { to: '/mahsulotlar', label: 'Ombor', icon: 'box', need: 'ombor' },
  { to: '/narx', label: 'Narx va foyda', short: 'Narx', icon: 'tag', need: 'narx' },
  { to: '/taminot', label: "Ta'minlashlar", short: "Ta'minlash", icon: 'truck', need: 'taminot' },
  { to: '/taymslotlar', label: 'Taymslotlar', short: 'Taymslot', icon: 'clock', need: 'taminot' },
  { to: '/aksiyalar', label: 'Aksiyalar', icon: 'percent', need: 'owner' },
  { to: '/sharhlar', label: 'Sharhlar', icon: 'chat', need: 'sharhlar' },
  { to: '/yoqolgan', label: "Yo'qolgan tovarlar", short: "Yo'qolgan", icon: 'lost', need: 'yoqolgan' },
  { to: '/hisobotlar', label: 'Hisobotlar', icon: 'chart', need: 'hisobotlar' },
  { to: '/xodimlar', label: 'Xodimlar', icon: 'team', need: 'owner' },
];
/** Biz bilan aloqa: har kimga ochiq, asosiy bo'limlardan past turadi. Slotbox boti orqali ishlaydi. */
const SUPPORT: NavItem[] = [
  { to: '/taklif-qoldirish', label: 'Taklif qoldirish', icon: 'bulb' },
  { to: '/boglanish', label: "Bog'lanish", icon: 'phone' },
];
const PROFILE: NavItem = { to: '/profil', label: 'Profil', icon: 'user' };

/** Telefonda bundan ko'p bo'lim bo'lsa, dastlabki to'rttasi tabda, qolgani "Yana"da. */
const MAX_TABS = 5;

/** Shu odamga ochiq bo'limlar. */
export function useNav(): NavItem[] {
  const { owner, can } = useShop();
  return NAV.filter((n) => (n.need === 'owner' ? owner : !n.need || can(n.need)));
}

/** Ism bosh harfi — avatar uchun. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S';
}

/** Asosiy sahifalar: telefonda pastda tablar, kompyuterda chapda menyu. */
export function Layout() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const { accounts, account, owner, supply } = useShop();
  // Balans egasiniki; bot ulanmagan bo'lsa, ko'rsatadigan narsa yo'q.
  const hasWallet = owner && supply;
  const wallet = useBalance(hasWallet);
  const nav = useNav();
  const support = supply ? SUPPORT : [];
  const tabs = nav.length + (support.length ? 1 : 0) > MAX_TABS ? nav.slice(0, MAX_TABS - 1) : nav;
  const rest = nav.slice(tabs.length);
  const employer = owner ? null : accounts.find((a) => a.id === account)?.name;
  const name = user?.displayName || USER_TEXT.fallbackName;
  // Kiritish ekranlarida telefondagi pastki menyu yashiriladi: diqqat bitta vazifada, "Saqlash" pastda.
  const focus = pathname.endsWith('/yangi') || pathname.endsWith('/tahrirlash') || pathname.startsWith('/taminot/');

  return (
    <div className={`shell${focus ? ' shell--focus' : ''}${hasWallet ? ' shell--wallet' : ''}`}>
      <aside className="sidebar" aria-label="Asosiy menyu">
        <Link to="/" className="brand" aria-label="Slotbox — bosh sahifa">
          <Logo size={32} />
          <span className="brand__name">Slotbox</span>
        </Link>
        <nav className="sidebar__nav">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} className="sidebar__link">
              <Icon name={n.icon} />
              {n.label}
            </NavLink>
          ))}
          {support.length > 0 && (
            <div className="sidebar__support">
              {support.map((n) => (
                <NavLink key={n.to} to={n.to} className="sidebar__link">
                  <Icon name={n.icon} />
                  {n.label}
                </NavLink>
              ))}
            </div>
          )}
        </nav>
        {hasWallet && <Wallet state={wallet} />}
        <NavLink to={PROFILE.to} className="sidebar__account">
          <span className="avatar avatar--sm" aria-hidden="true">
            {initialOf(name)}
          </span>
          <span className="sidebar__account-text">
            <span className="sidebar__account-name">{name}</span>
            <span className="sidebar__account-hint">{employer ? `Xodim: ${employer}` : PROFILE.label}</span>
          </span>
        </NavLink>
      </aside>

      <main className="main">
        {!focus && hasWallet && <Wallet state={wallet} phone />}
        {!focus && (
          <NavLink to={PROFILE.to} className="profile-btn" aria-label={PROFILE.label}>
            <Icon name={PROFILE.icon} />
          </NavLink>
        )}
        <Outlet />
      </main>

      <nav className="tabbar" aria-label="Asosiy menyu">
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} className="tabbar__link">
            <span className="tabbar__icon">
              <Icon name={n.icon} />
            </span>
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
        {rest.length + support.length > 0 && <MoreTab items={rest} support={support} active={[...rest, ...support].some((n) => pathname.startsWith(n.to))} />}
      </nav>
    </div>
  );
}

/** Telefon: tabga sig'magan bo'limlar pastdan chiqadigan oynada. */
function MoreTab({ items, support, active }: { items: NavItem[]; support: NavItem[]; active: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className={`tabbar__link${active ? ' active' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <span className="tabbar__icon">
          <Icon name="menu" />
        </span>
        <span>Yana</span>
      </button>
      <dialog ref={ref} className="dialog more-sheet" onClose={() => setOpen(false)} onClick={(e) => e.target === e.currentTarget && setOpen(false)} aria-labelledby="more-title">
        <div className="dialog__header">
          <h2 id="more-title" className="dialog__title">
            Boshqa bo'limlar
          </h2>
          <button type="button" className="icon-btn" aria-label="Yopish" onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>
        <ul role="list">
          {[...items, ...support].map((n) => (
            <li key={n.to} className={items.length > 0 && n === support[0] ? 'more-sheet__support' : undefined}>
              <NavLink to={n.to} className="more-sheet__link" onClick={() => setOpen(false)}>
                <Icon name={n.icon} />
                {n.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </dialog>
    </>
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
