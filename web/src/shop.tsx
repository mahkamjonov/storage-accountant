// Joriy do'kon. Har bir do'konning hisobi alohida — tanlangan do'kon barcha so'rovlarga qo'shiladi.
import { tr } from '../../domain/i18n.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { seesCost, type ShopWithStats, type StaffSection, type TariffPage, type WorkAccount } from '../../domain/index.ts';
import { api, ApiError, dataChanged, setAccountLostHandler, setCurrentAccount, setCurrentShopId } from './api.ts';
import { ErrorBox } from './components/ui.tsx';
import { useSession } from './session.tsx';

const STORAGE_KEY = 'ombor.shop';
/** Mahsulotlar ro'yxati: bitta do'kon yoki barcha do'konlar birga. */
const SCOPE_KEY = 'ombor.allShops';

/** Xodim bir nechta hisobda ishlasa — oxirgi tanlagani. */
const ACCOUNT_KEY = 'ombor.account';

function readAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

/** Boshqa hisobga o'tish: hamma narsa yangidan yuklanadi, eski hisobning ma'lumoti ekranda qolmaydi. */
export function openAccount(id: string) {
  try {
    localStorage.setItem(ACCOUNT_KEY, id);
  } catch {
    // xotira yopiq bo'lsa, server o'zi tanlaydi
  }
  window.location.assign('/');
}

function forgetAccount() {
  setCurrentAccount(null);
  try {
    localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // xotira yopiq bo'lsa ham ishlayveradi
  }
}

function readAll(): boolean {
  try {
    return localStorage.getItem(SCOPE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeAll(all: boolean) {
  try {
    localStorage.setItem(SCOPE_KEY, all ? '1' : '0');
  } catch {
    // xotira yopiq bo'lsa ham ishlayveradi
  }
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // xotira yopiq bo'lsa ham ishlayveradi
  }
}

interface ShopValue {
  shops: ShopWithStats[];
  /** Obunaga sig'magan do'konlar: ma'lumoti turibdi, ochilmaydi. */
  locked: ShopWithStats[];
  shop: ShopWithStats | null;
  /** Uzum bilan bog'langan do'kon: jo'natish, sotuv, qaytarish avtomatik keladi. */
  uzumLinked: boolean;
  select: (id: string) => void;
  /** Mahsulotlar ro'yxatida barcha do'konlar birga ko'rsatiladimi. */
  allShops: boolean;
  setAllShops: (all: boolean) => void;
  reload: () => void;
  /** Egasining o'zi ishlayapti (xodim emas). */
  owner: boolean;
  can: (section: StaffSection) => boolean;
  /** Tannarx ko'rinadi va o'zgartiriladi. */
  cost: boolean;
  /** Xodim bo'lsa — o'tish mumkin bo'lgan hisoblar; aks holda bo'sh. */
  accounts: WorkAccount[];
  account: string | null;
  /** Nakladnoyni saytda yaratsa bo'ladi (bot serveri ulangan). Aks holda — Excel fayl. */
  supply: boolean;
  /** Egasi Uzum kalitini hali kiritmagan: avval shu so'raladi. */
  needsKey: boolean;
  /** Egasining obunasida yopiq sahifalar. */
  closed: TariffPage[];
}

const ShopContext = createContext<ShopValue | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const [shops, setShops] = useState<ShopWithStats[]>([]);
  const [locked, setLocked] = useState<ShopWithStats[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(() => readStored());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const [supply, setSupply] = useState(false);
  const [needsKey, setNeedsKey] = useState(false);
  const [closed, setClosed] = useState<TariffPage[]>([]);
  const [allShops, setAllShopsState] = useState(() => readAll());
  const [tick, setTick] = useState(0);
  const [account, setAccount] = useState<{ id: string; sections: StaffSection[] | null } | null>(null);
  const [accounts, setAccounts] = useState<WorkAccount[]>([]);

  // Egasi ruxsatni olib tashlagan: saqlangan hisob unutiladi, sahifa yangidan ochiladi.
  useEffect(() => {
    setCurrentAccount(readAccount());
    setAccountLostHandler(() => {
      forgetAccount();
      window.location.reload();
    });
  }, []);

  useEffect(() => {
    if (!user) {
      setCurrentAccount(readAccount());
      setAccount(null);
      setReady(false);
      setFailed(null);
      return;
    }
    api.accounts().then((r) => setAccounts(r.accounts), () => undefined);
  }, [user]);

  // Avval saqlangan do'kon bilan so'rovlar boshlanadi — sahifalar noto'g'ri do'konni yuklamasligi uchun.
  setCurrentShopId(currentId);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    api.shops().then(
      (r) => {
        if (!alive) return;
        // Marketplace'ga ulangan do'konlar bo'lsa — faqat ular ko'rsatiladi ("Mening do'konim" kabi qo'lda ochilganlar yashiriladi,
        // ma'lumoti o'chmaydi).
        const open = r.shops.filter((s) => !s.locked);
        const linked = open.filter((s) => s.uzumShopId != null);
        const visible = linked.length ? linked : open;
        setLocked(r.shops.filter((s) => s.locked));
        setShops(visible);
        setSupply(r.supply);
        setNeedsKey(r.needsKey);
        setClosed(r.closed);
        setCurrentAccount(r.account.id);
        setAccount(r.account);
        const valid = visible.find((s) => s.id === currentId) ? currentId : (visible.find((s) => s.id === r.current) ?? visible[0])?.id ?? null;
        if (valid !== currentId) {
          setCurrentShopId(valid);
          setCurrentId(valid);
          if (valid) writeStored(valid);
        }
        setFailed(null);
        setReady(true);
      },
      (err: unknown) => {
        // Hisob yo'qolgan — sahifa hozir qayta yuklanadi.
        // Ro'yxat bir marta yuklangan bo'lsa — eskisi qoladi; yuklanmagan bo'lsa — "do'kon yo'q" emas, xato ko'rsatiladi.
        if (alive && !(err instanceof ApiError && err.code === 'ACCOUNT_LOST')) setFailed(err instanceof Error ? err : new Error(String(err)));
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, tick]);

  // Uzumdan yangi do'kon kelishi yoki nomi o'zgarishi mumkin — ma'lumot o'zgarganda ro'yxatni ham yangilaymiz.
  useEffect(() => {
    const onChange = () => setTick((t) => t + 1);
    dataChanged.addEventListener('change', onChange);
    return () => dataChanged.removeEventListener('change', onChange);
  }, []);

  const select = useCallback((id: string) => {
    setCurrentShopId(id);
    setCurrentId(id);
    writeStored(id);
    // Hamma ochiq sahifa yangi do'kon ma'lumotini yuklaydi.
    dataChanged.dispatchEvent(new Event('change'));
  }, []);

  const setAllShops = useCallback((all: boolean) => {
    setAllShopsState(all);
    writeAll(all);
  }, []);

  const shop = shops.find((s) => s.id === currentId) ?? null;
  const value = useMemo(
    () => ({
      shops,
      locked,
      shop,
      uzumLinked: shop?.uzumShopId != null,
      select,
      allShops: allShops && shops.length > 1,
      setAllShops,
      reload: () => setTick((t) => t + 1),
      supply,
      needsKey,
      closed,
      owner: !account?.sections,
      can: (section: StaffSection) => !account?.sections || account.sections.includes(section),
      cost: seesCost(account?.sections ?? null),
      accounts,
      account: account?.id ?? null,
    }),
    [shops, locked, shop, select, allShops, setAllShops, supply, needsKey, closed, account, accounts],
  );

  if (user && !ready) {
    return failed ? (
      <div className="boot">
        <ErrorBox error={failed} onRetry={() => setTick((t) => t + 1)} />
        {failed instanceof ApiError && failed.code === 'STAFF_PAUSED' && (
          <button type="button" className="btn btn--ghost" onClick={() => { forgetAccount(); window.location.reload(); }}>{tr`O'z hisobimga o'tish`}</button>
        )}
      </div>
    ) : null;
  }
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopValue {
  const v = useContext(ShopContext);
  if (!v) throw new Error(tr`ShopProvider yo'q`);
  return v;
}
