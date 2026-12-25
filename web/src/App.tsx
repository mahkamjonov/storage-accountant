import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Suspense, type ReactNode } from 'react';
import type { StaffSection } from '../../domain/index.ts';
import { Layout, useNav } from './components/Layout.tsx';
import { ErrorBox, Loading } from './components/ui.tsx';
import { ProductsPage } from './pages/Products.tsx';
import { ContactsPage, InvitePage, LoginPage, LostPage, NewProductPage, PayoutsPage, PlanPage, ProfilePage, PromosPage, ReportsPage, ReviewsPage, SlotsPage, StaffPage, SuggestPage, SupplyPage, TimePage } from './pages.ts';
import { useSession } from './session.tsx';
import { useShop } from './shop.tsx';

/** Xodimga ochilmagan sahifa o'rniga — unga ochiq birinchisi. Ma'lumotni server ham yopadi. */
function Need({ section, children }: { section: StaffSection | 'owner'; children: ReactNode }) {
  const { owner, can } = useShop();
  return (section === 'owner' ? owner : can(section)) ? children : <Home />;
}

function Home() {
  const nav = useNav();
  return <Navigate to={nav[0]?.to ?? '/profil'} replace />;
}

function RequireLogin({ children }: { children: ReactNode }) {
  const { user, checking, failed, retry } = useSession();
  const location = useLocation();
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

export function App() {
  return (
    <Suspense fallback={<div className="boot"><Loading /></div>}>
    <Routes>
      <Route path="/kirish" element={<LoginPage />} />
      <Route path="/taklif/:token" element={<RequireLogin><InvitePage /></RequireLogin>} />
      <Route element={<RequireLogin><Layout /></RequireLogin>}>
        {/* Asosiy sahifa — mahsulotlar */}
        <Route index element={<Home />} />
        <Route path="mahsulotlar" element={<Need section="ombor"><ProductsPage key="stock" view="stock" /></Need>} />
        <Route path="narx" element={<Need section="narx"><ProductsPage key="money" view="money" /></Need>} />
        <Route path="mahsulotlar/yangi" element={<Need section="owner"><NewProductPage /></Need>} />
        <Route path="mahsulotlar/kirim" element={<Navigate to="/mahsulotlar" replace state={{ receive: true }} />} />
        <Route path="taminot" element={<Need section="taminot"><PlanPage /></Need>} />
        <Route path="taminot/vaqt" element={<Need section="taminot"><TimePage /></Need>} />
        <Route path="taminot/:shopId/:id" element={<Need section="taminot"><SupplyPage /></Need>} />
        <Route path="taminot/:shopId/:id/vaqt" element={<Need section="taminot"><TimePage /></Need>} />
        <Route path="taymslotlar" element={<Need section="taminot"><SlotsPage /></Need>} />
        <Route path="sharhlar" element={<Need section="sharhlar"><ReviewsPage /></Need>} />
        <Route path="aksiyalar" element={<Need section="owner"><PromosPage /></Need>} />
        <Route path="taklif-qoldirish" element={<SuggestPage />} />
        <Route path="boglanish" element={<ContactsPage />} />
        <Route path="xodimlar" element={<Need section="owner"><StaffPage /></Need>} />
        <Route path="yoqolgan" element={<Need section="yoqolgan"><LostPage /></Need>} />
        <Route path="hisobotlar" element={<Need section="hisobotlar"><ReportsPage /></Need>} />
        <Route path="tolovlar" element={<Need section="hisobotlar"><PayoutsPage /></Need>} />
        <Route path="profil" element={<ProfilePage />} />
        <Route path="uzum" element={<Navigate to="/profil" replace />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
