// Joyida yoziladigan son (so'm yoki `count` — dona): yozilgani o'zi saqlanadi (yozish to'xtagach yoki maydondan chiqilganda), "Saqlash" tugmasi yo'q.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon.tsx';
import { money } from '../../format.ts';

const SAVE_AFTER_MS = 900;
const digits = (s: string) => s.replace(/\D/g, '');

export function MoneyField({
  value,
  own = value,
  placeholder = tr`Kiriting`,
  mixed = false,
  count = false,
  label,
  onStart,
  onType,
  onSave,
  onEnd,
}: {
  value: number | null;
  /** Saqlangani. Ko'rinib turgani boshqa joydan (Uzumdan) olingan bo'lsa — null: xuddi shu son yozilsa ham saqlanadi. */
  own?: number | null;
  placeholder?: string;
  /** SKU'lar tannarxi har xil: maydon bo'sh, o'rnida oraliq ko'rinadi. */
  mixed?: boolean;
  /** Dona: bo'sh qoldirilsa, avvalgi son turadi (nol — "0"). Enter — keyingi maydon. */
  count?: boolean;
  label: string;
  onStart: () => void;
  /** Yozilayotgan son — foyda darrov hisoblansin. */
  onType: (n: number | null) => void;
  /** Xato bo'lsa — reject; xabarni ota komponent chiqaradi. */
  onSave: (n: number | null) => Promise<void>;
  /** Yozib bo'lindi va hammasi saqlandi. `changed` — boshlangandagidan farqli. */
  onEnd: (changed: boolean, saved: number | null) => void;
}) {
  /** null — maydonda yozilmayapti, ro'yxatdagi son ko'rinadi. */
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const s = useRef({ on: false, focused: false, dirty: false, busy: false, start: own, saved: own, want: own, timer: 0 });
  const cb = useRef({ onType, onSave, onEnd });
  cb.current = { onType, onSave, onEnd };

  async function flush() {
    const c = s.current;
    window.clearTimeout(c.timer);
    if (c.busy) return; // tugagach, oxirgi yozilganini o'zi saqlaydi
    c.busy = true;
    let failed = false;
    while (c.want !== c.saved && !failed) {
      const n = c.want;
      setState('saving');
      try {
        await cb.current.onSave(n);
        c.saved = n;
        setState('saved');
      } catch {
        failed = true;
        setState('error');
      }
    }
    c.busy = false;
    if (c.focused || !c.on) return;
    c.on = false;
    // Saqlanmagan son ro'yxatda qolib, saqlangandek ko'rinmasin.
    if (failed) c.want = c.saved;
    cb.current.onEnd(c.saved !== c.start, c.saved);
  }

  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const c = s.current;
    const leave = () => document.visibilityState === 'hidden' && void flushRef.current();
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      c.focused = false;
      if (c.on) void flushRef.current();
    };
  }, []);

  useEffect(() => {
    if (state !== 'saved') return;
    const t = window.setTimeout(() => setState('idle'), 2000);
    return () => window.clearTimeout(t);
  }, [state]);

  return (
    <span className={`money-field is-${state}${value === null && !mixed ? ' is-empty' : ''}`}>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="next"
        aria-label={label}
        aria-invalid={state === 'error' || undefined}
        data-empty={(own === null && !mixed) || undefined}
        placeholder={placeholder}
        value={text ?? (value === null ? '' : money(value))}
        onFocus={(e) => {
          const c = s.current;
          c.focused = true;
          if (!c.on) {
            Object.assign(c, { on: true, dirty: false, start: own, saved: own, want: own });
            onStart();
          }
          setText(e.currentTarget.value);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const el = e.currentTarget;
          const d = digits(el.value).slice(0, count ? 7 : 9);
          const n = d === '' ? null : Number(d);
          // Sonning o'rtasi o'zgartirilsa, kursor oxiriga sakrab ketmasin.
          const right = digits(el.value.slice(el.selectionStart ?? el.value.length)).length;
          const next = n === null ? '' : money(n);
          setText(next);
          requestAnimationFrame(() => {
            if (document.activeElement !== el) return;
            let at = next.length;
            for (let left = right; left > 0 && at > 0; at--) if (/\d/.test(next[at - 1]!)) left--;
            el.setSelectionRange(at, at);
          });
          const c = s.current;
          c.dirty = true;
          window.clearTimeout(c.timer);
          setState((x) => (x === 'saving' ? x : 'idle'));
          onType(n);
          // Bo'sh maydon — hali yozilyapti: tannarx faqat maydondan chiqilganda o'chadi.
          if (n === null) return;
          c.want = n;
          c.timer = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
        }}
        onBlur={() => {
          const c = s.current;
          c.focused = false;
          if (c.dirty && text === '') c.want = count ? c.saved : null;
          setText(null);
          void flush();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            const c = s.current;
            window.clearTimeout(c.timer);
            c.want = c.saved;
            c.dirty = false;
            onType(c.saved);
            e.currentTarget.blur();
          } else if (e.key === 'Enter') {
            // Keyingi bo'sh maydon: tannarxlarni ketma-ket kiritish uchun.
            const all = [...document.querySelectorAll<HTMLInputElement>('.money-field input')];
            const next = all.slice(all.indexOf(e.currentTarget) + 1).find((x) => count || x.dataset.empty);
            if (next) next.focus();
            else e.currentTarget.blur();
          }
        }}
      />
      <span className="money-field__mark" aria-hidden="true">
        {state === 'saving' ? <span className="spinner" /> : state === 'saved' ? <Icon name="check" size={16} /> : null}
      </span>
    </span>
  );
}
