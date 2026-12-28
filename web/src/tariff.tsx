// Egasining obunasi va balansi: menyuda, Obunalar sahifasida va obunaga bog'liq tugmalarda bitta manbadan.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { TariffView } from '../../domain/index.ts';
import { api, dataChanged } from './api.ts';
import { useShop } from './shop.tsx';

export interface TariffState {
  data: TariffView | null;
  failed: boolean;
}

const EMPTY: TariffState = { data: null, failed: false };
const Context = createContext<TariffState>(EMPTY);

/** Kirganda, pul yechilishi mumkin bo'lgan amaldan keyin va odam boshqa oynadan (botdan) qaytganda yangilanadi. */
export function TariffProvider({ on, children }: { on: boolean; children: ReactNode }) {
  const [state, setState] = useState<TariffState>(EMPTY);
  const { reload } = useShop();
  useEffect(() => {
    if (!on) return;
    let last: number | null = null;
    let run = 0;
    const load = async (returned = false) => {
      const mine = ++run;
      try {
        const { changed, ...data } = await api.tariff();
        // Ochiq do'konlar o'zgargan (obuna tugagan yoki botda olingan): ro'yxat qayta olinadi.
        if (changed) reload();
        if (mine !== run) return;
        const moved = last !== null && last !== data.balance;
        last = data.balance;
        setState({ data, failed: false });
        // Odam botda to'ldirib qaytdi: ochiq sahifadagi "yetmayapti" ham yangilansin.
        if (returned && moved) dataChanged.dispatchEvent(new Event('change'));
      } catch {
        // Eski son qoladi: bir martalik uzilishda ko'zdan yo'qolmaydi.
        if (mine === run) setState((s) => ({ ...s, failed: true }));
      }
    };
    const onChange = () => void load();
    const onVisible = () => document.visibilityState === 'visible' && void load(true);
    void load();
    dataChanged.addEventListener('change', onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      run = -1;
      dataChanged.removeEventListener('change', onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}

export const useTariff = () => useContext(Context);
