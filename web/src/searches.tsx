// Faol taymslot qidiruvlari va yaqinda topilganlari: menyudagi son, "N soniya oldin tekshirildi" va sahifalarning o'zi yangilanishi uchun.
// Bot buni o'z yozuvlaridan beradi, Uzumga so'rov ketmaydi.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { Supply, SupplySearches } from '../../domain/index.ts';
import { api, dataChanged } from './api.ts';
import { useAsync } from './hooks.ts';

/** Oxirgi ko'rilgani (ms): eskisi hamma do'konga bitta edi, endi har do'konniki alohida — ko'rinmagan do'kondagisi o'chib ketmasin. */
const SEEN_ALL = 'ombor.slotsSeen';
const SEEN = 'ombor.slotsSeenBy';
type Seen = Record<string, number>;
function readSeen(): Seen {
  try {
    return { all: Number(localStorage.getItem(SEEN_ALL)) || 0, ...(JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Seen) };
  } catch {
    return { all: 0 };
  }
}
const isNew = (seen: Seen, f: { shopId: string; at: number }) => f.at > Math.max(seen.all ?? 0, seen[f.shopId] ?? 0);
const POLL = 20_000;
/** Odam shuncha vaqt hech narsa bosmasa, so'rov to'xtaydi: ochiq qolgan oyna serverni bekorga band qilmaydi. */
const IDLE = 10 * 60_000;

interface Searches {
  /** null — hali kelmagan yoki bot javob bermadi. */
  data: SupplySearches | null;
  /** Topilgan, lekin Taymslotlar sahifasida hali ko'rilmagan nakladnoylar. */
  fresh: ReadonlySet<number>;
  /** Ro'yxati ko'rilgan do'kon; null — hammasi. */
  markSeen: (shopId: string | null) => void;
}
const Context = createContext<Searches>({ data: null, fresh: new Set(), markSeen: () => {} });
export const useSearches = () => useContext(Context);

export interface ShopCount {
  active: number;
  found: number;
}
/** Har do'konda nechta qidirilmoqda va nechta yangi topilgan: do'kon tanlash oynasi va Taymslotlar sahifasi uchun. */
export function useShopCounts(): Map<string, ShopCount> {
  const { data, fresh } = useSearches();
  return useMemo(() => {
    const counts = new Map<string, ShopCount>();
    const add = (id: string, key: keyof ShopCount) => {
      const c = counts.get(id) ?? { active: 0, found: 0 };
      counts.set(id, { ...c, [key]: c[key] + 1 });
    };
    for (const s of data?.active ?? []) add(s.shopId, 'active');
    for (const s of data?.found ?? []) if (fresh.has(s.id)) add(s.shopId, 'found');
    return counts;
  }, [data, fresh]);
}

/** Ochiq nakladnoylar. Bot qidiruvni tugatgan (joy topilgan yoki muddati chiqqan), ro'yxat esa eski bo'lsa, qayta o'qiladi. */
export function useSupplies() {
  const state = useAsync(() => api.supplies(), []);
  const { data: live } = useSearches();
  const stale = Boolean(live) && (state.data?.supplies ?? []).some((s) => s.search?.state === 'active' && !live!.active.some((a) => a.id === s.id));
  const { reload } = state;
  useEffect(() => {
    if (stale) reload();
  }, [stale, live, reload]);
  return state;
}

/** Shu vaqtni bot oxirgi bir kunda topgan. Keyin qo'lda o'zgartirilgan bo'lsa, bizniki emas. */
export const justFound = (data: SupplySearches | null, s: Supply) =>
  Boolean(s.slot && data?.found.some((f) => f.id === s.id && f.from === s.slot![0] && f.at > Date.now() - 86_400_000));

export function SearchesProvider({ on, children }: { on: boolean; children: ReactNode }) {
  const { pathname } = useLocation();
  const [data, setData] = useState<SupplySearches | null>(null);
  const [seen, setSeen] = useState(readSeen);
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

  const markSeen = useCallback((shopId: string | null) => {
    // Hozirgi vaqt emas, ro'yxatdagi eng oxirgisi: hali kelib ulgurmagan yangisi ko'rilgan bo'lib qolmaydi.
    const next = readSeen();
    const list = (shown.current?.found ?? []).filter((f) => (shopId === null || f.shopId === shopId) && isNew(next, f));
    if (list.length === 0) return;
    for (const f of list) next[f.shopId] = Math.max(next[f.shopId] ?? 0, f.at);
    const { all: _all, ...by } = next;
    localStorage.setItem(SEEN, JSON.stringify(by));
    setSeen(next);
  }, []);
  const value = useMemo(() => ({ data, fresh: new Set((data?.found ?? []).filter((f) => isNew(seen, f)).map((f) => f.id)), markSeen }), [data, seen, markSeen]);
  return <Context value={value}>{children}</Context>;
}
