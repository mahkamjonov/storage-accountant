import type { Lang } from '../../../domain/index.ts';
import { LANG_NAMES, readLang, saveLang } from '../lang.ts';

/** Til tanlash. `before` — sahifa qayta ochilishidan oldin bajariladigan ish (masalan, Telegram hisoboti tilini saqlash). */
export function LangPicker({ compact, before }: { /** Kirish sahifasida qisqa nomlar. */ compact?: boolean; before?: (next: Lang) => Promise<unknown> }) {
  const current = readLang();
  async function choose(next: Lang) {
    if (next === current) return;
    await before?.(next).catch(() => undefined);
    saveLang(next);
  }
  return (
    <div className={`segmented lang-picker${compact ? ' lang-picker--compact' : ' segmented--fill'}`} role="radiogroup" aria-label="Til / Язык">
      {LANG_NAMES.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={l.id === current} aria-label={l.name} lang={l.id === 'ru' ? 'ru' : l.id === 'uzc' ? 'uz-Cyrl' : 'uz'} className={`segmented__option${l.id === current ? ' is-active' : ''}`} onClick={() => void choose(l.id)}>
          {compact ? l.short : l.name}
        </button>
      ))}
    </div>
  );
}
