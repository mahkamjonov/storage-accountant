// Bosh sahifadagi umumiy narsalar: ekran kengligi, harakat o'chirilgani va namuna tovarlar.
import { useEffect, useState } from 'react';
import { tr } from '../../../../domain/i18n.ts';

export const PHONE = '(max-width: 700px)';
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
}

/** O'ylab topilgan tovarlar ("Misol"): Uzumdagi qoldiq va kuniga nechta sotilishi. */
const GOODS = [
  { id: 'krujka', name: tr`Krujka`, uzum: 6, perDay: 0.9, own: 40, take: 12 },
  { id: 'gantel', name: tr`Gantel, 5 kg`, uzum: 3, perDay: 0.5, own: 24, take: 8 },
  { id: 'guldon', name: tr`Guldon`, uzum: 2, perDay: 0.25, own: 18, take: 3 },
  { id: 'kolonka', name: tr`Kolonka`, uzum: 1, perDay: 0.25, own: 15, take: 3 },
];

export interface Good {
  id: string;
  name: string;
  uzum: number;
  own: number;
  /** Maydonda yozilgani: bo'sh bo'lishi ham mumkin. */
  typed: string;
  take: number;
  /** Olib borilganidan keyin necha kunga yetadi. */
  days: number;
  setOwn: (text: string) => void;
  add: (by: number) => void;
}
export interface Stock {
  goods: Good[];
  total: number;
  ready: boolean;
  press: () => void;
}

/** Sahifadagi hamma ro'yxat shu bitta holatdan: omborda son o'zgarsa, nakladnoy ham o'zgaradi. */
export function useStock(count: number): Stock {
  const [typed, setTyped] = useState(() => GOODS.map((g) => String(g.own)));
  const [take, setTake] = useState(() => GOODS.map((g) => g.take));
  const [ready, setReady] = useState(false);
  const goods = GOODS.slice(0, count).map((g, i) => {
    const own = Number(typed[i]) || 0;
    const mine = Math.min(take[i]!, own);
    return {
      id: g.id, name: g.name, uzum: g.uzum, own, typed: typed[i]!, take: mine,
      days: Math.floor((g.uzum + mine) / g.perDay + 1e-6),
      setOwn: (text: string) => {
        setReady(false);
        setTyped((t) => t.map((x, k) => (k === i ? text.replace(/\D/g, '').slice(0, 3) : x)));
      },
      add: (by: number) => {
        setReady(false);
        setTake((t) => t.map((x, k) => (k === i ? Math.min(own, Math.max(0, mine + by)) : x)));
      },
    };
  });
  const total = goods.reduce((a, g) => a + g.take, 0);
  return { goods, total, ready: ready && total > 0, press: () => setReady((r) => !r && total > 0) };
}
