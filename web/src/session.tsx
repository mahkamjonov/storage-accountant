// Kirish holati. Interfeys avtorizatsiya qanday ishlashini bilmaydi — faqat API orqali so'raydi.
import { tr } from '../../domain/i18n.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, setUnauthorizedHandler, type User } from './api.ts';
import { markSigned } from './boot.ts';
import { readLang } from './lang.ts';

interface SessionValue {
  user: User | null;
  checking: boolean;
  /** Kirish holatini bilib bo'lmadi (internet yoki server): odam tizimdan chiqqan emas. */
  failed: Error | null;
  retry: () => void;
  /** Kirish tugadi (server sessiya cookie'sini allaqachon bergan). */
  signedIn: (user: User) => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  const [failed, setFailed] = useState<Error | null>(null);

  const check = useCallback(() => {
    setChecking(true);
    setFailed(null);
    api
      .me()
      .then((r) => {
        markSigned(true);
        setUser(r.user);
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          markSigned(false);
          setUser(null);
        }
        else setFailed(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      markSigned(false);
      setUser(null);
    });
    check();
  }, [check]);

  // Aloqa qaytsa, tugma bosishni kutmaymiz.
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', check);
    return () => window.removeEventListener('online', check);
  }, [failed, check]);

  const signedIn = useCallback((u: User) => {
    setFailed(null);
    markSigned(true);
    setUser(u);
    // Til kirish sahifasida tanlangan bo'lsa, Telegram hisoboti ham shu tilda boradi.
    if (readLang() !== 'uz') void api.saveNotifications({ lang: readLang() }).catch(() => undefined);
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    markSigned(false);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, failed, retry: check, signedIn, logout }), [user, checking, failed, check, signedIn, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error(tr`SessionProvider yo'q`);
  return v;
}
