import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { LoginPage } from './pages/Login.tsx';
import { PlanPage } from './pages/Plan.tsx';
import { LostPage } from './pages/Lost.tsx';
import { NewProductPage } from './pages/ProductForm.tsx';
import { ProductsPage } from './pages/Products.tsx';
import { ProfilePage } from './pages/Profile.tsx';
import { ReportsPage } from './pages/Reports.tsx';
import { SupplyPage } from './pages/supply/Supply.tsx';
import { TimePage } from './pages/supply/Time.tsx';
import { SlotsPage } from './pages/Slots.tsx';
import { useSession } from './session.tsx';

function RequireLogin() {
  const { user, checking } = useSession();
  const location = useLocation();
  if (checking) {
    return (
      <div className="boot">
        <Loading />
      </div>
    );
  }
  if (!user) return <Navigate to="/kirish" replace state={{ from: location.pathname + location.search }} />;
  return <Layout />;
}

export function App() {
  return (
    <Routes>
      <Route path="/kirish" element={<LoginPage />} />
      <Route element={<RequireLogin />}>
        {/* Asosiy sahifa — mahsulotlar */}
        <Route index element={<Navigate to="/mahsulotlar" replace />} />
        <Route path="mahsulotlar" element={<ProductsPage key="stock" view="stock" />} />
        <Route path="narx" element={<ProductsPage key="money" view="money" />} />
        <Route path="mahsulotlar/yangi" element={<NewProductPage />} />
        <Route path="mahsulotlar/kirim" element={<Navigate to="/mahsulotlar" replace state={{ receive: true }} />} />
        <Route path="taminot" element={<PlanPage />} />
        <Route path="taminot/vaqt" element={<TimePage />} />
        <Route path="taminot/:shopId/:id" element={<SupplyPage />} />
        <Route path="taminot/:shopId/:id/vaqt" element={<TimePage />} />
        <Route path="taymslotlar" element={<SlotsPage />} />
        <Route path="yoqolgan" element={<LostPage />} />
        <Route path="hisobotlar" element={<ReportsPage />} />
        <Route path="profil" element={<ProfilePage />} />
        <Route path="uzum" element={<Navigate to="/profil" replace />} />
        <Route path="*" element={<Navigate to="/mahsulotlar" replace />} />
      </Route>
    </Routes>
  );
}
