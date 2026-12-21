// "Omborga qo'shish" qoralamasi: tanlangan SKU'lar, sonlari, tannarxi va sana. Brauzerda saqlanadi — sahifadan chiqib
// ketsangiz ham, sahifa yangilansa ham yo'qolmaydi. Saqlangandan keyin yoki "Tozalash"da o'chadi.
import { useSyncExternalStore } from 'react';

export interface DraftLine {
  /** Kiritilayotgan matn (bo'sh bo'lishi mumkin). */
  qty: string;
  /** Bitta dona tannarxi; bo'sh — SKU'dagi tannarx o'zgarmaydi. */
  cost: string;
}

export interface Draft {
  /** Qo'shilgan tartibda. */
  order: string[];
  lines: Record<string, DraftLine>;
  /** null — bugun. */
  date: string | null;
}

const KEY = 'slotbox.receive.draft';
const EMPTY: Draft = { order: [], lines: {}, date: null };
const listeners = new Set<() => void>();
let cache: Draft | null = null;

function load(): Draft {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Draft> | null;
    if (!raw || !Array.isArray(raw.order) || typeof raw.lines !== 'object' || !raw.lines) return EMPTY;
    const lines: Record<string, DraftLine> = {};
    const order = raw.order.filter((id): id is string => typeof id === 'string' && !!raw.lines![id]);
    for (const id of order) {
      const l = raw.lines[id]!;
      lines[id] = { qty: String(l.qty ?? ''), cost: String(l.cost ?? '') };
    }
    return { order, lines, date: typeof raw.date === 'string' ? raw.date : null };
  } catch {
    return EMPTY;
  }
}

export function getDraft(): Draft {
  return (cache ??= load());
}

export function setDraft(update: (d: Draft) => Draft) {
  cache = update(getDraft());
  try {
    if (cache.order.length === 0 && !cache.date) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // xotira yopiq bo'lsa ham sahifa ichida ishlayveradi
  }
  listeners.forEach((l) => l());
}

export function clearDraft() {
  setDraft(() => EMPTY);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useDraft(): Draft {
  return useSyncExternalStore(subscribe, getDraft);
}

// ---------- O'zgartirish ----------

export function addLine(id: string, line: Partial<DraftLine> = {}) {
  setDraft((d) => ({
    ...d,
    order: d.order.includes(id) ? d.order : [...d.order, id],
    lines: { ...d.lines, [id]: { qty: '1', cost: '', ...d.lines[id], ...line } },
  }));
}

export function updateLine(id: string, patch: Partial<DraftLine>) {
  setDraft((d) => (d.lines[id] ? { ...d, lines: { ...d.lines, [id]: { ...d.lines[id]!, ...patch } } } : d));
}

export function removeLine(id: string) {
  setDraft((d) => {
    const lines = { ...d.lines };
    delete lines[id];
    return { ...d, order: d.order.filter((x) => x !== id), lines };
  });
}

export function setDraftDate(date: string | null) {
  setDraft((d) => ({ ...d, date }));
}
