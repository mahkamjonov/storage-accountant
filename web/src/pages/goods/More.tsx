// Uzun ro'yxat: avval bir nechtasi, "Yana N ta tovar" har bosilganda yana 20 ta.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { num } from '../../format.ts';

const STEP = 20;

export function useMore(short: number) {
  const [limit, setLimit] = useState(short);
  return { short, limit, setLimit };
}

export function More({ total, state: { short, limit, setLimit } }: { total: number; state: ReturnType<typeof useMore> }) {
  if (total <= short) return null;
  const rest = total - limit;
  return <button type="button" className="mb-link gd-more" onClick={() => setLimit(rest > 0 ? limit + STEP : short)}>{rest > 0 ? tr`Yana ${num(Math.min(rest, STEP))} ta tovar` : tr`Kamroq ko'rsatish`}</button>;
}
