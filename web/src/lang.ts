// Sayt tili shu brauzerda saqlanadi va sahifa chizilishidan oldin o'qiladi. Almashtirilganda sahifa qayta ochiladi: hamma matn birdan o'zgaradi.
import { setLang, type Lang } from '../../domain/i18n.ts';

const KEY = 'ombor.lang';
/** Til nomi har doim o'z tilida. */
export const LANG_NAMES: { id: Lang; name: string; short: string }[] = [
  { id: 'uz', name: "O'zbekcha", short: "O'z" },
  { id: 'uzc', name: 'Ўзбекча', short: 'Ўз' },
  { id: 'ru', name: 'Русский', short: 'Рус' },
];

export function readLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'ru' || saved === 'uzc' ? saved : 'uz';
  } catch {
    return 'uz';
  }
}

export async function loadLang(): Promise<void> {
  const chosen = readLang();
  if (chosen === 'uz') return;
  document.documentElement.lang = chosen === 'ru' ? 'ru' : 'uz-Cyrl';
  setLang(chosen, (await import('../../domain/ru.ts')).RU);
}

export function saveLang(next: Lang): void {
  try {
    if (next === 'uz') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // xotira yopiq: til faqat o'zbekcha bo'lib qoladi
  }
  window.location.reload();
}
