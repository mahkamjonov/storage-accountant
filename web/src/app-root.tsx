import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { preloadPages } from './pages.ts';
import { SessionProvider } from './session.tsx';
import { ShopProvider } from './shop.tsx';

export function mount(root: HTMLElement) {
  preloadPages();
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <BrowserRouter>
          <SessionProvider>
            <ShopProvider>
              <ToastProvider>
                <App />
              </ToastProvider>
            </ShopProvider>
          </SessionProvider>
        </BrowserRouter>
      </ErrorBoundary>
    </StrictMode>,
  );
}
