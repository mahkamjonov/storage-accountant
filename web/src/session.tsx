// Kirish holati. Interfeys avtorizatsiya qanday ishlashini bilmaydi — faqat API orqali so'raydi.
import { tr } from '../../domain/i18n.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, type User } from './api.ts';
import { readLang } from './lang.ts';

interface SessionValue {
  user: User | null;
  checking: boolean;
  /** Kirish tugadi (server sessiya cookie'sini allaqachon bergan). */
  signedIn: (user: User) => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, []);

  const signedIn = useCallback((u: User) => {
    setUser(u);
    // Til kirish sahifasida tanlangan bo'lsa, Telegram hisoboti ham shu tilda boradi.
    if (readLang() !== 'uz') void api.saveNotifications({ lang: readLang() }).catch(() => undefined);
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, signedIn, logout }), [user, checking, signedIn, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error(tr`SessionProvider yo'q`);
  return v;
}
