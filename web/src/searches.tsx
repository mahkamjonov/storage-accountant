// Faol taymslot qidiruvlari va yaqinda topilganlari: menyudagi son, "N soniya oldin tekshirildi" va sahifalarning o'zi yangilanishi uchun.
// Bot buni o'z yozuvlaridan beradi, Uzumga so'rov ketmaydi.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { Supply, SupplySearches } from '../../domain/index.ts';
import { api, dataChanged } from './api.ts';

const SEEN = 'ombor.slotsSeen';
const POLL = 20_000;
/** Odam shuncha vaqt hech narsa bosmasa, so'rov to'xtaydi: ochiq qolgan oyna serverni bekorga band qilmaydi. */
const IDLE = 10 * 60_000;

interface Searches {
  /** null — hali kelmagan yoki bot javob bermadi. */
  data: SupplySearches | null;
  /** Topilgan, lekin Taymslotlar sahifasida hali ko'rilmagan nakladnoylar. */
  fresh: ReadonlySet<number>;
  markSeen: () => void;
}
const Context = createContext<Searches>({ data: null, fresh: new Set(), markSeen: () => {} });
export const useSearches = () => useContext(Context);

/** Shu vaqtni bot oxirgi bir kunda topgan. Keyin qo'lda o'zgartirilgan bo'lsa, bizniki emas. */
export const justFound = (data: SupplySearches | null, s: Supply) =>
  Boolean(s.slot && data?.found.some((f) => f.id === s.id && f.from === s.slot![0] && f.at > Date.now() - 86_400_000));

export function SearchesProvider({ on, children }: { on: boolean; children: ReactNode }) {
  const { pathname } = useLocation();
  const [data, setData] = useState<SupplySearches | null>(null);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(SEEN)) || 0);
  const shown = useRef(data);
  shown.current = data;
  const last = useRef(0);
  const run = useRef(0);
  const load = useCallback(() => {
    if (!on) return;
    const mine = ++run.current;
    last.current = Date.now();
    // Kelmasa eskisi qoladi: menyudagi son bir martalik uzilishda yo'qolmaydi.
    api.supplySearches().then((d) => mine === run.current && setData(d), () => {});
  }, [on]);

  useEffect(() => {
    load();
    const f = () => document.visibilityState === 'visible' && load();
    dataChanged.addEventListener('change', load);
    document.addEventListener('visibilitychange', f);
    return () => {
      dataChanged.removeEventListener('change', load);
      document.removeEventListener('visibilitychange', f);
    };
  }, [load]);
  useEffect(() => {
    if (Date.now() - last.current > 60_000) load();
  }, [pathname, load]);

  // Doimiy so'rov faqat taymslot ko'rinib turgan sahifada va qidiruv ketayotganda.
  const live = on && Boolean(data?.active.length) && (pathname === '/taymslotlar' || pathname.startsWith('/taminot'));
  useEffect(() => {
    if (!live) return;
    let touched = Date.now();
    const touch = () => (touched = Date.now());
    const events = ['pointermove', 'keydown', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });
    const timer = setInterval(() => document.visibilityState === 'visible' && Date.now() - touched < IDLE && load(), POLL);
    return () => {
      clearInterval(timer);
      for (const e of events) window.removeEventListener(e, touch);
    };
  }, [live, load]);

  const markSeen = useCallback(() => {
    // Hozirgi vaqt emas, ro'yxatdagi eng oxirgisi: hali kelib ulgurmagan yangisi ko'rilgan bo'lib qolmaydi.
    const latest = Math.max(0, ...(shown.current?.found ?? []).map((f) => f.at));
    if (latest <= (Number(localStorage.getItem(SEEN)) || 0)) return;
    localStorage.setItem(SEEN, String(latest));
    setSeen(latest);
  }, []);
  const value = useMemo(() => ({ data, fresh: new Set((data?.found ?? []).filter((f) => f.at > seen).map((f) => f.id)), markSeen }), [data, seen, markSeen]);
  return <Context value={value}>{children}</Context>;
}
