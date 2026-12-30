// Sahifalar alohida fayllarda: birinchi ochilishda faqat keragi yuklanadi, qolganlari bo'sh paytda oldindan olinadi.
import { lazy, type ComponentType } from 'react';

type Load = () => Promise<{ default: ComponentType }>;
const RELOADED_KEY = 'ombor.updated';

const list: { path: RegExp; load: Load }[] = [];

function page(path: RegExp, load: Load) {
  list.push({ path, load });
  return lazy(() =>
    load().catch((err: unknown) => {
      // Sayt yangilangan, ochiq turgan eski sahifaning fayli endi yo'q: bir marta qayta yuklash yetadi.
      if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) < 60_000) throw err;
      sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
      window.location.reload();
      return new Promise<never>(() => undefined);
    }),
  );
}

export const LandingPage = page(/^\/$/, () => import('./pages/Landing.tsx').then((m) => ({ default: m.LandingPage })));
export const PlanPage = page(/^\/taminot\/yangi/, () => import('./pages/Plan.tsx').then((m) => ({ default: m.PlanPage })));
export const SuppliesPage = page(/^\/taminot$/, () => import('./pages/supply/SupplyList.tsx').then((m) => ({ default: m.SuppliesPage })));
export const TimePage = page(/^\/taminot\/.*vaqt$/, () => import('./pages/supply/Time.tsx').then((m) => ({ default: m.TimePage })));
export const SupplyPage = page(/^\/taminot\/[^/]+\/[^/]+$/, () => import('./pages/supply/Supply.tsx').then((m) => ({ default: m.SupplyPage })));
export const SlotsPage = page(/^\/taymslotlar/, () => import('./pages/Slots.tsx').then((m) => ({ default: m.SlotsPage })));
export const LostPage = page(/^\/yoqolgan/, () => import('./pages/Lost.tsx').then((m) => ({ default: m.LostPage })));
export const GoodsPage = page(/^\/tahlil/, () => import('./pages/Goods.tsx').then((m) => ({ default: m.GoodsPage })));
export const MoneyPage = page(/^\/moliya/, () => import('./pages/Money.tsx').then((m) => ({ default: m.MoneyPage })));
export const PayoutsPage = page(/^\/tolovlar/, () => import('./pages/Payouts.tsx').then((m) => ({ default: m.PayoutsPage })));
export const ReviewsPage = page(/^\/sharhlar/, () => import('./pages/Reviews.tsx').then((m) => ({ default: m.ReviewsPage })));
export const PromosPage = page(/^\/aksiyalar/, () => import('./pages/Promos.tsx').then((m) => ({ default: m.PromosPage })));
export const ConnectPage = page(/^\/dokonlar/, () => import('./pages/Connect.tsx').then((m) => ({ default: m.ConnectPage })));
export const FirstKeyPage = lazy(() => import('./pages/FirstKey.tsx').then((m) => ({ default: m.FirstKeyPage })));
export const ProfilePage = page(/^\/profil/, () => import('./pages/Profile.tsx').then((m) => ({ default: m.ProfilePage })));
export const NewProductPage = page(/^\/mahsulotlar\/yangi/, () => import('./pages/ProductForm.tsx').then((m) => ({ default: m.NewProductPage })));
export const StaffPage = page(/^\/xodimlar/, () => import('./pages/Staff.tsx').then((m) => ({ default: m.StaffPage })));
export const SuggestPage = page(/^\/taklif-qoldirish/, () => import('./pages/Suggest.tsx').then((m) => ({ default: m.SuggestPage })));
export const ContactsPage = page(/^\/boglanish/, () => import('./pages/Contacts.tsx').then((m) => ({ default: m.ContactsPage })));
export const InvitePage = page(/^\/taklif\//, () => import('./pages/Invite.tsx').then((m) => ({ default: m.InvitePage })));
export const TariffsPage = page(/^\/obuna/, () => import('./pages/Tariffs.tsx').then((m) => ({ default: m.TariffsPage })));
export const AdminPage = page(/^\/boshqaruv/, () => import('./pages/Admin.tsx').then((m) => ({ default: m.AdminPage })));
export const OfferPage = page(/^\/oferta/, () => import('./pages/Offer.tsx').then((m) => ({ default: m.OfferPage })));
export const LoginPage = page(/^\/kirish/, () => import('./pages/Login.tsx').then((m) => ({ default: m.LoginPage })));

const quiet = (load: Load) => load().catch(() => undefined);

/** Ochilayotgan sahifaning fayli ma'lumotni kutmasdan so'raladi, qolganlari birinchi ekran chizilgach. */
export function preloadPages(): void {
  for (const p of list) if (p.path.test(window.location.pathname)) void quiet(p.load);
  const rest = async () => {
    for (const p of list) await quiet(p.load);
  };
  window.addEventListener('load', () => window.setTimeout(() => void rest(), 2500), { once: true });
  if (document.readyState === 'complete') window.setTimeout(() => void rest(), 2500);
}
