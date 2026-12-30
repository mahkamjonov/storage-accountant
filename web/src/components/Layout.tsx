import { tr } from '../../../domain/i18n.ts';
import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { USER_TEXT, type StaffSection } from '../../../domain/index.ts';
import { SkeletonList } from './ui.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { useSession } from '../session.tsx';
import { SearchesProvider, useSearches } from '../searches.tsx';
import { useShop } from '../shop.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Brand } from './Brand.tsx';
import { initialOf, PROFILE_PATHS, ProfileMenu } from './ProfileMenu.tsx';
import { Upsell, useOffer, type Offer } from './Upsell.tsx';
import { Wallet } from './Wallet.tsx';
import { TariffProvider, useTariff } from '../tariff.tsx';
import { tariffTitle } from '../tariffText.ts';
import { money, num } from '../format.ts';

interface NavItem {
  to: string;
  label: string;
  /** Telefondagi pastki tabda (tor joy). */
  short?: string;
  icon: IconName;
  /** Xodimga shu bo'lim ochiq bo'lsa ko'rinadi; 'owner' — faqat egasiga. */
  need: StaffSection | 'owner';
}

/** Menyu guruhlari: faqat har kungi ish. Hisob, obuna, til va yordam — profil menyusida (`ProfileMenu`). */
const GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: tr`Tovar`,
    items: [
      { to: '/mahsulotlar', label: tr`Ombor`, icon: 'box', need: 'ombor' },
      { to: '/taminot', label: tr`Ta'minlashlar`, short: tr`Ta'minlash`, icon: 'truck', need: 'taminot' },
      { to: '/taymslotlar', label: tr`Taymslotlar`, short: tr`Taymslot`, icon: 'clock', need: 'taminot' },
    ],
  },
  {
    name: tr`Pul va foyda`,
    items: [
      { to: '/moliya', label: tr`Moliya`, icon: 'wallet', need: 'hisobotlar' },
      { to: '/tahlil', label: tr`Tovarlar tahlili`, short: tr`Tahlil`, icon: 'chart', need: 'hisobotlar' },
      { to: '/narx', label: tr`Haqiqiy tannarx`, short: tr`Tannarx`, icon: 'tag', need: 'narx' },
      { to: '/tolovlar', label: tr`To'lovlar kalendari`, short: tr`To'lovlar`, icon: 'calendar', need: 'hisobotlar' },
    ],
  },
  {
    name: tr`Savdo`,
    items: [
      { to: '/aksiyalar', label: tr`Aksiyalar`, icon: 'percent', need: 'owner' },
      { to: '/sharhlar', label: tr`Sharhlar`, icon: 'chat', need: 'sharhlar' },
      { to: '/yoqolgan', label: tr`Yo'qolgan tovarlar`, short: tr`Yo'qolgan`, icon: 'lost', need: 'yoqolgan' },
    ],
  },
  {
    name: tr`Jamoa`,
    items: [
      { to: '/xodimlar', label: tr`Xodimlar`, icon: 'team', need: 'owner' },
    ],
  },
];
/** Telefonda eng ko'p ochiladigani oldin. */
const TAB_ORDER = ['/mahsulotlar', '/taminot', '/moliya', '/narx'];

/** Telefonda bundan ko'p bo'lim bo'lsa, dastlabki to'rttasi tabda, qolgani "Yana"da. */
const MAX_TABS = 5;

/** Shu odamga ochiq bo'limlar, guruhlari bilan. */
function useGroups(): typeof GROUPS {
  const { owner, can } = useShop();
  const open = (n: NavItem) => (n.need === 'owner' ? owner : can(n.need));
  return GROUPS.map((g) => ({ ...g, items: g.items.filter(open) })).filter((g) => g.items.length > 0);
}

/** Shu odamga ochiq asosiy bo'limlar. */
export function useNav(): NavItem[] {
  return useGroups().flatMap((g) => g.items);
}

/** Taymslotlar yonidagi son: nechta qidirilmoqda va (yashil) nechta topildi. Topilgani sahifa ko'rilgach o'chadi. */
function SlotCount({ phone }: { phone?: boolean }) {
  const { data, fresh } = useSearches();
  const active = data?.active.length ?? 0;
  if (!active && !fresh.size) return null;
  return (
    <span className="nav-counts">
      {active > 0 && !(phone && fresh.size) && <i title={tr`${num(active)} ta taymslot qidirilmoqda`}><span aria-hidden="true">{num(active)}</span><span className="sr-only">{tr`${num(active)} ta taymslot qidirilmoqda`}</span></i>}
      {fresh.size > 0 && <i className="is-found" title={tr`${num(fresh.size)} ta taymslot topildi`}><span aria-hidden="true">{num(fresh.size)}</span><span className="sr-only">{tr`${num(fresh.size)} ta taymslot topildi`}</span></i>}
    </span>
  );
}

export function Layout() {
  const { can, owner, supply } = useShop();
  return <SearchesProvider on={supply && can('taminot')}><TariffProvider on={owner && supply}><Shell /></TariffProvider></SearchesProvider>;
}

/** Asosiy sahifalar: telefonda tepada logotip, balans va Profil, pastda tablar; kompyuterda chapda menyu. */
function Shell() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const { accounts, account, owner, supply, locked } = useShop();
  // Balans egasiniki; bot ulanmagan bo'lsa, ko'rsatadigan narsa yo'q.
  const hasWallet = owner && supply;
  const wallet = useTariff();
  // Obuna sahifasining o'zida taklif takrorlanmaydi.
  const offered = useOffer(hasWallet ? wallet.data : null);
  const offer = pathname === '/obuna' ? null : offered;
  const groups = useGroups();
  const nav = groups.flatMap((g) => g.items);
  const rank = (n: NavItem) => (TAB_ORDER.indexOf(n.to) + 1 || TAB_ORDER.length + 1);
  const tabs = nav.length > MAX_TABS ? [...nav].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_TABS - 1) : nav;
  const rest = groups.map((g) => ({ ...g, items: g.items.filter((n) => !tabs.includes(n)) })).filter((g) => g.items.length > 0);
  const employer = owner ? null : accounts.find((a) => a.id === account)?.name;
  const name = user?.displayName || USER_TEXT.fallbackName;
  const hint = employer ? tr`Xodim: ${employer}` : wallet.data?.tariff ? tariffTitle(wallet.data.tariff) : tr`Profil`;
  const side = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLButtonElement>(null);
  /** Profil menyusi qaysi tugmadan ochilgan. */
  const [menu, setMenu] = useState<typeof side | null>(null);
  const here = PROFILE_PATHS.some((p) => pathname.startsWith(p));
  // Kiritish ekranlarida telefondagi pastki menyu yashiriladi: diqqat bitta vazifada, "Saqlash" pastda.
  const focus = pathname.endsWith('/yangi') || pathname.endsWith('/tahrirlash') || pathname.startsWith('/taminot/');

  return (
    <div className={`shell${focus ? ' shell--focus' : ''}${hasWallet ? ' shell--wallet' : ''}`}>
      <aside className={`sidebar sb-night${offer ? ' has-offer' : ''}`} aria-label={tr`Asosiy menyu`} style={{ '--n': nav.length } as CSSProperties}>
        <Link to="/" className="brand" aria-label={tr`Sellerbox — bosh sahifa`}>
          <Brand />
        </Link>
        <nav className="sidebar__nav">
          {groups.map((g) => (
            <div key={g.name} className="sidebar__group" role="group" aria-label={g.name}>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} className="sidebar__link">
                  <Icon name={n.icon} />
                  <span>{n.label}</span>
                  {n.to === '/taymslotlar' && <SlotCount />}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {offer && <Upsell offer={offer} />}
        {hasWallet && <Wallet state={wallet} />}
        <button ref={side} type="button" className={`sidebar__account${here ? ' active' : ''}`} aria-haspopup="dialog" aria-expanded={menu === side} onClick={() => setMenu(side)}>
          <span className="avatar avatar--sm" aria-hidden="true">
            {initialOf(name)}
          </span>
          <span className="sidebar__account-text">
            <span className="sidebar__account-name">{name}</span>
            <span className="sidebar__account-hint sidebar__account-plan">{hint}</span>
              {offer && wallet.data && <span className="sidebar__account-hint sidebar__balance">{tr`Balans: ${money(wallet.data.balance)} so'm`}</span>}
          </span>
          <Icon name="updown" size={18} />
        </button>
      </aside>

      {!focus && (
        <header className="topbar sb-night">
          <Link to="/" className="brand" aria-label={tr`Sellerbox — bosh sahifa`}>
            <Brand height={28} />
          </Link>
          {hasWallet && <Wallet state={wallet} phone />}
          <button ref={top} type="button" className={`topbar__profile${here ? ' active' : ''}`} aria-haspopup="dialog" aria-expanded={menu === top} aria-label={tr`Profil`} onClick={() => setMenu(top)}>
            <span className="avatar avatar--sm" aria-hidden="true">
              {initialOf(name)}
            </span>
          </button>
        </header>
      )}

      <main className="main">
        {locked.length > 0 && !focus && pathname !== '/obuna' && (
          <p className="lit lit-line locked-note sb-night"><span>{tr`${num(locked.length)} ta do'koningiz obunaga sig'madi va yopiq turibdi.`}</span><Link to="/obuna" className="btn lit__go">{tr`Hammasini ochish`}</Link></p>
        )}
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<SkeletonList rows={5} />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      {menu && <ProfileMenu anchor={menu} onClose={() => setMenu(null)} />}

      <nav className="tabbar sb" aria-label={tr`Asosiy menyu`}>
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} className="tabbar__link">
            <span className="tabbar__icon">
              <Icon name={n.icon} />
              {n.to === '/taymslotlar' && <SlotCount phone />}
            </span>
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
        {rest.length > 0 && <MoreTab groups={rest} offer={offer} active={rest.flatMap((g) => g.items).some((n) => pathname.startsWith(n.to))} />}
      </nav>
    </div>
  );
}

/** Telefon: tabga sig'magan bo'limlar pastdan chiqadigan oynada. */
function MoreTab({ groups, offer, active }: { groups: typeof GROUPS; offer: Offer | null; active: boolean }) {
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
          <ul key={g.name} role="list" aria-label={g.name} className="more-sheet__group">
            {g.items.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} className="more-sheet__link" onClick={() => setOpen(false)}>
                  <Icon name={n.icon} />
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        ))}
        {offer && <Upsell offer={offer} onClick={() => setOpen(false)} />}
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
