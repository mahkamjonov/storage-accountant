// Uzumdan uzoq o'qish (yo'qolgan tovarlar, eski sotuvlar): server vaqti cheklangan, tugaguncha davom ettiriladi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api.ts';

/** Bitta bosishda ko'pi bilan shuncha so'rov (har biri vaqt bilan cheklangan). */
const MAX_ROUNDS = 150;
/** Shuncha qadamda bir marta sahifa yangilanadi: sonlar ko'payib borayotgani ko'rinsin. */
const SHOW_EVERY = 4;

export function useScan(step: () => Promise<{ done: boolean; percent?: number }>, onDone: () => void, opts: { live?: boolean } = {}) {
  const [scanning, setScanning] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const live = opts.live === true;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setScanning(true);
    setError(null);
    try {
      let done = false;
      for (let i = 0; i < MAX_ROUNDS && !done && alive.current; i++) {
        try {
          const r = await step();
          done = r.done;
          if (!alive.current) return;
          setPercent(r.percent ?? 0);
          if (live && !done && i % SHOW_EVERY === SHOW_EVERY - 1) onDone();
        } catch (e) {
          // Shu payt Uzumdan oddiy yangilash ketayotgan bo'lsa — kutib, davom etamiz.
          if (!(e instanceof ApiError && e.code === 'SYNC_RUNNING') || i === MAX_ROUNDS - 1) throw e;
          await new Promise((r) => window.setTimeout(r, 5000));
        }
      }
      if (alive.current) onDone();
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      busy.current = false;
      if (alive.current) setScanning(false);
    }
  }, [step, onDone, live]);
  return { scanning, percent, error, scan };
}
