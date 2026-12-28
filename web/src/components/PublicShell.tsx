// Kirmagan odamga ochiq sahifalar (Obunalar, Oferta): logotip, til va Kirish. Menyu yo'q.
import { tr } from '../../../domain/i18n.ts';
import { Suspense } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Brand } from './Brand.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { LangPicker } from './LangPicker.tsx';
import { SkeletonList } from './ui.tsx';

export function PublicShell() {
  const { pathname } = useLocation();
  return (
    <div className="open">
      <header className="open__bar">
        <Link to="/" className="open__brand" aria-label="Sellerbox"><Brand height={30} /></Link>
        <LangPicker compact />
        <Link to="/kirish" state={{ from: '/' }} className="btn btn--secondary open__in">{tr`Kirish`}</Link>
      </header>
      <main className="open__main">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<SkeletonList rows={5} />}><Outlet /></Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
