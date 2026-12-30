import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Suspense, type ReactNode } from 'react';
import type { StaffSection, TariffPage } from '../../domain/index.ts';
import { Layout, useNav } from './components/Layout.tsx';
import { ErrorBox, Loading } from './components/ui.tsx';
import { ClosedPage } from './pages/Closed.tsx';
import { ProductsPage } from './pages/Products.tsx';
import { AdminPage, ConnectPage, ContactsPage, FirstKeyPage, InvitePage, LandingPage, LoginPage, LostPage, MoneyPage, NewProductPage, PayoutsPage, PlanPage, ProfilePage, PromosPage, GoodsPage, ReviewsPage, OfferPage, SlotsPage, StaffPage, SuggestPage, SuppliesPage, SupplyPage, TariffsPage, TimePage } from './pages.ts';
import { PublicShell } from './components/PublicShell.tsx';
import { wasSigned } from './boot.ts';
import { useSession } from './session.tsx';
import { useShop } from './shop.tsx';

/** Xodimga ochilmagan sahifa o'rniga — unga ochiq birinchisi; obunada yopiq bo'lsa — qaysi obunada borligi. Ma'lumotni server ham yopadi. */
function Need({ section, page, children }: { section: StaffSection | 'owner'; page?: TariffPage; children: ReactNode }) {
  const { owner, can, closed } = useShop();
  if (!(section === 'owner' ? owner : can(section))) return <Home />;
  return page && closed.includes(page) ? <ClosedPage page={page} /> : children;
}

function Home() {
  const nav = useNav();
  return <Navigate to={nav[0]?.to ?? '/profil'} replace />;
}

function RequireLogin({ children }: { children: ReactNode }) {
  const { user, checking, failed, retry } = useSession();
  const location = useLocation();
  // Mehmonga bosh manzilda ilova emas, Sellerbox haqida sahifa.
  if (location.pathname === '/' && !user && !failed && !(checking && wasSigned())) return <LandingPage />;
  if (checking) {
    return (
      <div className="boot">
        <Loading />
      </div>
    );
  }
  if (!user && failed) {
    return (
      <div className="boot">
        <ErrorBox error={failed} onRetry={retry} />
      </div>
    );
  }
  if (!user) return <Navigate to="/kirish" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

/** Uzum kaliti yo'q egasiga ilova o'rniga kalit kiritish qadami. Yordam so'rash va boshqaruv ochiq qoladi. */
function NeedKey({ children }: { children: ReactNode }) {
  const { needsKey } = useShop();
  const { pathname } = useLocation();
  return needsKey && !['/boglanish', '/taklif-qoldirish', '/boshqaruv'].includes(pathname) ? <FirstKeyPage /> : children;
}

/** Hammaga ochiq sahifa: kirgan odamga ilovaning ichida, kirmaganga o'z sarlavhasi bilan. */
function Open() {
  const { user, checking } = useSession();
  if (checking) return <div className="boot"><Loading /></div>;
  return user ? <Layout /> : <PublicShell />;
}

export function App() {
  return (
    <Suspense fallback={<div className="boot"><Loading /></div>}>
    <Routes>
      <Route path="/kirish" element={<LoginPage />} />
      <Route path="/taklif/:token" element={<RequireLogin><InvitePage /></RequireLogin>} />
      <Route element={<Open />}>
        <Route path="obuna" element={<TariffsPage />} />
        <Route path="oferta" element={<OfferPage />} />
      </Route>
      <Route element={<RequireLogin><NeedKey><Layout /></NeedKey></RequireLogin>}>
        {/* Asosiy sahifa — mahsulotlar */}
        <Route index element={<Home />} />
        <Route path="mahsulotlar" element={<Need section="ombor"><ProductsPage key="stock" view="stock" /></Need>} />
        <Route path="narx" element={<Need page="narx" section="narx"><ProductsPage key="money" view="money" /></Need>} />
        <Route path="mahsulotlar/yangi" element={<Need section="owner"><NewProductPage /></Need>} />
        <Route path="mahsulotlar/kirim" element={<Navigate to="/mahsulotlar" replace state={{ receive: true }} />} />
        <Route path="taminot" element={<Need page="taminot" section="taminot"><SuppliesPage /></Need>} />
        <Route path="taminot/yangi" element={<Need page="taminot" section="taminot"><PlanPage /></Need>} />
        <Route path="taminot/vaqt" element={<Need page="taminot" section="taminot"><TimePage /></Need>} />
        <Route path="taminot/:shopId/:id" element={<Need section="taminot"><SupplyPage /></Need>} />
        <Route path="taminot/:shopId/:id/vaqt" element={<Need section="taminot"><TimePage /></Need>} />
        <Route path="taymslotlar" element={<Need section="taminot"><SlotsPage /></Need>} />
        <Route path="sharhlar" element={<Need page="sharhlar" section="sharhlar"><ReviewsPage /></Need>} />
        <Route path="aksiyalar" element={<Need page="aksiyalar" section="owner"><PromosPage /></Need>} />
        <Route path="taklif-qoldirish" element={<SuggestPage />} />
        <Route path="boglanish" element={<ContactsPage />} />
        <Route path="boshqaruv" element={<AdminPage />} />
        <Route path="xodimlar" element={<Need section="owner"><StaffPage /></Need>} />
        <Route path="yoqolgan" element={<Need section="yoqolgan"><LostPage /></Need>} />
        <Route path="tahlil" element={<Need page="hisobotlar" section="hisobotlar"><GoodsPage /></Need>} />
        <Route path="hisobotlar" element={<Navigate to="/tahlil" replace />} />
        <Route path="moliya" element={<Need page="hisobotlar" section="hisobotlar"><MoneyPage /></Need>} />
        <Route path="mablaglar" element={<Navigate to="/moliya" replace />} />
        <Route path="tolovlar" element={<Need page="tolovlar" section="hisobotlar"><PayoutsPage /></Need>} />
        <Route path="profil" element={<ProfilePage />} />
        <Route path="dokonlar" element={<Need section="owner"><ConnectPage /></Need>} />
        <Route path="uzum" element={<Navigate to="/profil" replace />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
