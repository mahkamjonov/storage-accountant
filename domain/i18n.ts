// Uch til: o'zbekcha (lotin, manba matn kodning o'zida), o'zbekcha (kirill, avtomatik o'giriladi) va ruscha (lug'at: domain/ru.ts).
//   tr`${n} dona jo'nating`  →  kalit "{0} dona jo'nating"
// Server doim o'zbekcha javob beradi, uning xabarini brauzer `translate` bilan tanlangan tilga o'giradi.
import { toCyrillic } from './cyrillic.ts';

export const LANGS = ['uz', 'uzc', 'ru'] as const;
export type Lang = (typeof LANGS)[number];

let current: Lang = 'uz';
let russian: Record<string, string> = {};

export const lang = (): Lang => current;

/** Ruscha lug'at kerak bo'lgandagina yuklanadi (brauzerda alohida bo'lak). */
export function setLang(next: Lang, dictionary?: Record<string, string>): void {
  current = next;
  if (dictionary) {
    russian = dictionary;
    patterns = null;
  }
}

/** Bitta sinxron ish boshqa tilda: serverda Telegram hisoboti har kimga o'z tilida. */
export function withLang<T>(next: Lang, work: () => T): T {
  const before = current;
  current = next;
  try {
    return work();
  } finally {
    current = before;
  }
}

const numberOf = (value: unknown) => Number(String(value).replace(/[\s\u00a0\u202f]/g, '').replace('−', '-').replace(',', '.'));

/** Ruscha son shakli: 1 товар, 2 товара, 5 товаров; kasrda "товара". */
export function plural(value: unknown, one: string, few: string, many: string): string {
  const n = Math.abs(numberOf(value));
  if (!Number.isFinite(n)) return many;
  if (!Number.isInteger(n)) return few;
  const tens = n % 100;
  const last = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many;
}

/** "{0}" — qiymat, "{0|товар|товара|товаров}" — shu songa mos shakl. */
export function fill(template: string, values: readonly unknown[]): string {
  return template.replace(/\{(\d+)(?:\|([^|}]*)\|([^|}]*)\|([^|}]*))?\}/g, (_m, i: string, one?: string, few?: string, many?: string) => {
    const value = values[Number(i)];
    return one === undefined ? String(value ?? '') : plural(value, one, few!, many!);
  });
}

const cyrillic = new Map<string, string>();
function cyrillicKey(key: string): string {
  let made = cyrillic.get(key);
  if (made === undefined) cyrillic.set(key, (made = toCyrillic(key)));
  return made;
}

function render(key: string, values: readonly unknown[]): string {
  if (current === 'uz') return fill(key, values);
  if (current === 'uzc') return fill(cyrillicKey(key), values);
  // "до Сегодня" → "до сегодня": sana yorlig'i gap ichida kichik harfda.
  return fill(russian[key] ?? key, values).replace(/(?<=[а-яё] )(?:Сегодня|Вчера)(?![а-яё])/g, (w) => w.toLowerCase());
}

export function tr(parts: TemplateStringsArray, ...values: (string | number)[]): string {
  let key = parts[0]!;
  for (let i = 0; i < values.length; i++) key += `{${i}}${parts[i + 1]}`;
  return render(key, values);
}

let patterns: { re: RegExp; key: string; size: number }[] | null = null;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tayyor o'zbekcha matn (serverdan kelgan xato, bazada saqlangan sabab). Topilmasa: kirillda harflari o'giriladi, ruschada o'zi qoladi. */
export function translate(text: string): string {
  if (current === 'uz' || !text) return text;
  if (text in russian) return render(text, []);
  patterns ??= Object.keys(russian)
    .filter((k) => k.includes('{0}') && k.replace(/\{\d+\}/g, '').trim().length >= 6)
    .map((key) => ({ key, size: key.replace(/\{\d+\}/g, '').length, re: new RegExp(`^${key.split(/\{\d+\}/).map(escape).join('([\\s\\S]*?)')}$`) }))
    .sort((a, b) => b.size - a.size);
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (m) return render(p.key, m.slice(1).map((v) => (v in russian ? render(v, []) : v)));
  }
  return current === 'uzc' && /['‘ʻ]|[a-z]{3,} [a-z]{2,}/i.test(text) && !/[а-я]/i.test(text) ? toCyrillic(text) : text;
}
