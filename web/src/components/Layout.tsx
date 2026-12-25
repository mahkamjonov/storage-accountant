import { tr } from '../../../domain/i18n.ts';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { USER_TEXT, type StaffSection } from '../../../domain/index.ts';
import { SkeletonList } from './ui.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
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
  /** Xodimga shu bo'lim ochiq bo'lsa ko'rinadi; 'owner' — faqat egasiga, 'bot' — Slotbox boti ulangan bo'lsa hammaga. */
  need: StaffSection | 'owner' | 'bot';
}

/** Menyu guruhlari, Uzum kabinetidagidek: avval tovar bilan ishlash, keyin savdo, oxirida jamoa va aloqa. Orasi bo'sh joy bilan ajraladi. */
const GROUPS: NavItem[][] = [
  [
    { to: '/mahsulotlar', label: tr`Ombor`, icon: 'box', need: 'ombor' },
    { to: '/taminot', label: tr`Ta'minlashlar`, short: tr`Ta'minlash`, icon: 'truck', need: 'taminot' },
    { to: '/taymslotlar', label: tr`Taymslotlar`, short: tr`Taymslot`, icon: 'clock', need: 'taminot' },
    { to: '/yoqolgan', label: tr`Yo'qolgan tovarlar`, short: tr`Yo'qolgan`, icon: 'lost', need: 'yoqolgan' },
  ],
  [
    { to: '/narx', label: tr`Narx va foyda`, short: tr`Narx`, icon: 'tag', need: 'narx' },
    { to: '/aksiyalar', label: tr`Aksiyalar`, icon: 'percent', need: 'owner' },
    { to: '/sharhlar', label: tr`Sharhlar`, icon: 'chat', need: 'sharhlar' },
    { to: '/hisobotlar', label: tr`Hisobotlar`, icon: 'chart', need: 'hisobotlar' },
    { to: '/tolovlar', label: tr`To'lovlar kalendari`, short: tr`To'lovlar`, icon: 'calendar', need: 'hisobotlar' },
  ],
  [
    { to: '/xodimlar', label: tr`Xodimlar`, icon: 'team', need: 'owner' },
    { to: '/boglanish', label: tr`Bog'lanish`, icon: 'phone', need: 'bot' },
    { to: '/taklif-qoldirish', label: tr`Taklif qoldirish`, icon: 'bulb', need: 'bot' },
  ],
];
/** Telefonda eng ko'p ochiladigani oldin. */
const TAB_ORDER = ['/mahsulotlar', '/taminot', '/taymslotlar', '/narx'];
const PROFILE: Omit<NavItem, 'need'> = { to: '/profil', label: tr`Profil`, icon: 'user' };

/** Telefonda bundan ko'p bo'lim bo'lsa, dastlabki to'rttasi tabda, qolgani "Yana"da. */
const MAX_TABS = 5;

/** Shu odamga ochiq bo'limlar, guruhlari bilan. */
function useGroups(): NavItem[][] {
  const { owner, can, supply } = useShop();
  const open = (n: NavItem) => (n.need === 'owner' ? owner : n.need === 'bot' ? supply : can(n.need));
  return GROUPS.map((g) => g.filter(open)).filter((g) => g.length > 0);
}

/** Shu odamga ochiq asosiy bo'limlar (aloqa sahifalarisiz). */
export function useNav(): NavItem[] {
  return useGroups().flat().filter((n) => n.need !== 'bot');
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
  const groups = useGroups();
  const nav = groups.flat();
  const rank = (n: NavItem) => (TAB_ORDER.indexOf(n.to) + 1 || TAB_ORDER.length + 1);
  const tabs = nav.length > MAX_TABS ? [...nav].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_TABS - 1) : nav;
  const rest = groups.map((g) => g.filter((n) => !tabs.includes(n))).filter((g) => g.length > 0);
  const employer = owner ? null : accounts.find((a) => a.id === account)?.name;
  const name = user?.displayName || USER_TEXT.fallbackName;
  // Kiritish ekranlarida telefondagi pastki menyu yashiriladi: diqqat bitta vazifada, "Saqlash" pastda.
  const focus = pathname.endsWith('/yangi') || pathname.endsWith('/tahrirlash') || pathname.startsWith('/taminot/');

  return (
    <div className={`shell${focus ? ' shell--focus' : ''}${hasWallet ? ' shell--wallet' : ''}`}>
      <aside className="sidebar" aria-label={tr`Asosiy menyu`}>
        <Link to="/" className="brand" aria-label={tr`Slotbox — bosh sahifa`}>
          <Logo size={32} />
          <span className="brand__name">Slotbox</span>
        </Link>
        <nav className="sidebar__nav">
          {groups.map((g) => (
            <div key={g[0]!.to} className="sidebar__group">
              {g.map((n) => (
                <NavLink key={n.to} to={n.to} className="sidebar__link">
                  <Icon name={n.icon} />
                  <span>{n.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {hasWallet && <Wallet state={wallet} />}
        <NavLink to={PROFILE.to} className="sidebar__account">
          <span className="avatar avatar--sm" aria-hidden="true">
            {initialOf(name)}
          </span>
          <span className="sidebar__account-text">
            <span className="sidebar__account-name">{name}</span>
            <span className="sidebar__account-hint">{employer ? tr`Xodim: ${employer}` : PROFILE.label}</span>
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
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<SkeletonList rows={5} />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      <nav className="tabbar" aria-label={tr`Asosiy menyu`}>
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} className="tabbar__link">
            <span className="tabbar__icon">
              <Icon name={n.icon} />
            </span>
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
        {rest.length > 0 && <MoreTab groups={rest} active={rest.flat().some((n) => pathname.startsWith(n.to))} />}
      </nav>
    </div>
  );
}

/** Telefon: tabga sig'magan bo'limlar pastdan chiqadigan oynada. */
function MoreTab({ groups, active }: { groups: NavItem[][]; active: boolean }) {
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
        <span>{tr`Yana`}</span>
      </button>
      <dialog ref={ref} className="dialog more-sheet" onClose={() => setOpen(false)} onClick={(e) => e.target === e.currentTarget && setOpen(false)} aria-labelledby="more-title">
        <div className="dialog__header">
          <h2 id="more-title" className="dialog__title">{tr`Boshqa bo'limlar`}</h2>
          <button type="button" className="icon-btn" aria-label={tr`Yopish`} onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>
        {groups.map((g) => (
          <ul key={g[0]!.to} role="list" className="more-sheet__group">
            {g.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} className="more-sheet__link" onClick={() => setOpen(false)}>
                  <Icon name={n.icon} />
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        ))}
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
          aria-label={tr`Orqaga`}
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
