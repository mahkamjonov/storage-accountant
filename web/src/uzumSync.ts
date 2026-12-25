// Uzum'dan qo'lda yangilash (Ombor sahifasidagi va Profildagi "Yangilash" tugmasi).
// Serverda bitta so'rov vaqt bilan cheklangan bo'lishi mumkin (Netlify) — tugaguncha davom ettiriladi.
import { tr } from '../../domain/i18n.ts';
import { useCallback, useState } from 'react';
import { api } from './api.ts';
import { useToast } from './components/Toast.tsx';

const MAX_ROUNDS = 20;

export function useUzumSync(onDone?: () => void) {
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      let imported = 0;
      let applied = 0;
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const { report } = await api.uzumSync();
        imported += report.imported;
        applied += report.changes.applied;
        if (report.done) break;
      }
      const parts = [imported && tr`${imported} ta yangi SKU`, applied && tr`${applied} ta yangi yozuv`].filter(Boolean);
      toast.show({ tone: 'ok', message: parts.length ? tr`Yangilandi: ${parts.join(', ')}` : tr`Yangilandi` });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSyncing(false);
      onDone?.();
    }
  }, [toast, onDone]);

  return { syncing, sync };
}
