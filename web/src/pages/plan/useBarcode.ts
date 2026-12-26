// Shtrix-kod skaneri klaviatura bo'lib ishlaydi: kodni juda tez "yozadi" va Enter bosadi. Kursor qayerda turgan bo'lsa ham
// (masalan, oldingi tovarning sonida) kod o'sha maydonga yozilib qolmasin — butunligicha ushlab olinadi.
import { useEffect, useRef } from 'react';

/** Odam bunchalik tez yozmaydi: ikki belgi orasi. */
const GAP_MS = 60;
const MIN_LENGTH = 8;

/** `mark` — kod boshlanishidan oldingi holat; `onCode` ga qaytariladi (maydonga tushib qolgan raqamlarni bekor qilish uchun). */
export function useBarcode<T>(mark: () => T, onCode: (code: string, before: T) => void) {
  const fns = useRef({ mark, onCode });
  fns.current = { mark, onCode };
  useEffect(() => {
    let text = '';
    let last = -Infinity;
    let before: T;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const quick = e.timeStamp - last <= GAP_MS;
      if (e.key === 'Enter') {
        const code = text;
        text = '';
        if (!quick || code.length < MIN_LENGTH) return;
        e.preventDefault();
        e.stopPropagation();
        fns.current.onCode(code, before);
      } else if (e.key.length === 1) {
        if (!quick || e.repeat) {
          text = '';
          before = fns.current.mark();
        }
        text += e.key;
        last = e.timeStamp;
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
