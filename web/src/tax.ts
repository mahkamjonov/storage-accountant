// Sotuvdan soliq foizi: bir marta so'raladi, serverda saqlanadi, Ombor va Hisobotlarda bir xil ishlatiladi.
import { useState } from 'react';
import { api } from './api.ts';
import { useAsync } from './hooks.ts';

export interface Tax {
  /** null — hali so'ralmagan. */
  rate: number | null;
  /** Serverdan o'qib bo'lindi. */
  loaded: boolean;
  error: boolean;
  save: (rate: number) => Promise<void>;
}

export function useTax(): Tax {
  const state = useAsync(() => api.taxRate(), []);
  // Saqlangan zahoti — javobni kutmasdan qayta hisoblash uchun.
  const [saved, setSaved] = useState<number | null>(null);
  return {
    rate: saved ?? state.data?.rate ?? null,
    loaded: state.data !== undefined || state.error !== undefined,
    error: state.data === undefined && state.error !== undefined,
    save: async (rate) => {
      const r = await api.setTaxRate(rate);
      setSaved(r.rate);
    },
  };
}

/** "4%", "1,5%" */
export const taxText = (rate: number) => `${String(rate).replace('.', ',')}%`;
