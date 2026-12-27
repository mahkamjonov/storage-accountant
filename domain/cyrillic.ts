// O'zbek lotinidan kirilliga. Matnlar bizniki, shuning uchun istisnolar ro'yxati qisqa va testda tekshiriladi.

/** Lotincha qoladigan nomlar; qo'shimchasi kirillda yoziladi: "Uzumga" → "Uzumга", "SKU'lar" → "SKUлар". */
const KEEP = ['✅ Kirish', 'Slotbox', 'Sellerbox', 'HOODIE-QORA-L', 'HOODIE', 'Hoodie', 'Marketplace', 'Sheets', 'Email', 'Word', 'ENCRYPTION_KEY', 'Uzum Market', 'Uzum', 'Telegram', 'Excel', 'Instagram', 'Google', 'Chrome', 'Netlify', 'Neon', 'Market', 'Sellers', 'Start', 'DATABASE_URL', 'SKU', 'API', 'FBO', 'FBS', 'DBS', 'PDF', 'QR', 'URL', 'ID', 'xlsx', 'xls', 'csv', 'docx', 'Ctrl', 'Enter', 'Esc'];

/** Kirillda boshqacha yoziladigan o'zlashma so'zlar (o'zagi). */
const WORDS: [RegExp, string][] = [
  [/aksiya/g, 'акция'],
  // So'z oxirida yumshatish belgisi bor, qo'shimcha oldida yo'q: "профиль", "профилни".
  [/yanvar(?![a-z'])/g, 'январь'],
  [/fevral(?![a-z'])/g, 'февраль'],
  [/aprel(?![a-z'])/g, 'апрель'],
  [/iyun(?![a-z'])/g, 'июнь'],
  [/iyul(?![a-z'])/g, 'июль'],
  [/sentabr(?![a-z'])/g, 'сентябрь'],
  [/oktabr(?![a-z'])/g, 'октябрь'],
  [/noyabr(?![a-z'])/g, 'ноябрь'],
  [/dekabr(?![a-z'])/g, 'декабрь'],
  [/profil(?![a-z'])/g, 'профиль'],
  [/parol(?![a-z'])/g, 'пароль'],
  [/mebel(?![a-z'])/g, 'мебель'],
  [/(?<![a-z])rol(?![a-z'])/g, 'роль'],
  [/yanvar/g, 'январ'],
  [/fevral/g, 'феврал'],
  [/aprel/g, 'апрел'],
  [/iyun/g, 'июн'],
  [/iyul/g, 'июл'],
  [/sentabr/g, 'сентябр'],
  [/oktabr/g, 'октябр'],
  [/noyabr/g, 'ноябр'],
  [/dekabr/g, 'декабр'],
  [/profil/g, 'профил'],
  [/parol/g, 'парол'],
  [/mebel/g, 'мебел'],
  [/kompyuter/g, 'компьютер'],
  [/filtr/g, 'фильтр'],
  [/millimetr/g, 'миллиметр'],
  [/santimetr/g, 'сантиметр'],
  [/obyekt/g, 'объект'],
  [/litsenziya/g, 'лицензия'],
  [/tsiya/g, 'ция'],
  [/model(?![a-z'])/g, 'модель'],
  [/raqobatchi/g, 'рақобатчи'],
  [/ishoq/g, 'исҳоқ'],
];

const PAIRS: Record<string, string> = { "o'": 'ў', "g'": 'ғ', sh: 'ш', ch: 'ч', yo: 'ё', yu: 'ю', ya: 'я', ye: 'е' };
const LETTERS: Record<string, string> = {
  a: 'а', b: 'б', c: 'с', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з', "'": 'ъ',
};

function word(source: string): string {
  const lower = source.toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; ) {
    const two = lower.slice(i, i + 2);
    // "yo'q": avval o' harfi, "ё" emas.
    const pair = PAIRS[two] && !(two === 'yo' && lower[i + 2] === "'") ? PAIRS[two] : undefined;
    let made: string;
    if (pair) made = pair;
    else if (lower[i] === 'e' && (i === 0 || "aeiou'".includes(lower[i - 1]!))) made = 'э';
    else made = LETTERS[lower[i]!] ?? lower[i]!;
    const size = pair ? 2 : 1;
    const first = source[i]!;
    // Butun so'z bosh harfda bo'lsa "SH" → "Ш", aks holda birinchi harfi yetarli.
    out += first !== first.toLowerCase() ? made.toUpperCase() : made;
    i += size;
  }
  return out;
}

function piece(text: string): string {
  // Istisnolar o'z joyida almashtiriladi, bosh harfi saqlanadi; qolgan so'zlar harflab o'giriladi.
  return text.replace(/[A-Za-z'][A-Za-z']*/g, (w) => {
    const lower = w.toLowerCase();
    for (const [re, to] of WORDS) {
      re.lastIndex = 0;
      const m = re.exec(lower);
      if (!m) continue;
      const capital = w[m.index]! !== lower[m.index]!;
      const made = capital ? to[0]!.toUpperCase() + to.slice(1) : to;
      const before = w.slice(0, m.index);
      const after = w.slice(m.index + m[0].length);
      return (before ? word(before) : '') + made + (after ? word(`b${after}`).slice(1) : '');
    }
    return word(w);
  });
}

const HOLD = new RegExp(`https?:\\/\\/\\S+|@\\w+|[\\w.-]+\\.(?:uz|com|app|csv|xlsx|docx|pdf)\\b|slotbox_yordam|(?<![A-Za-z])X{0,3}L(?![A-Za-z'])|\\{\\d+\\}|<[^>]*>|(?<![A-Za-z])(?:${KEEP.join('|')})(?![A-Z])`, 'g');

export function toCyrillic(input: string): string {
  const text = input.replace(/[ʻʼ‘’`´]/g, "'");
  let out = '';
  let from = 0;
  for (const m of text.matchAll(HOLD)) {
    out += piece(text.slice(from, m.index)) + m[0];
    from = m.index + m[0].length;
    // Nom yoki sondan keyingi qo'shimcha: "Telegram'da", "SKU'lar", "{0}gacha" — tutuq belgisisiz, "э"siz.
    const tail = /^'?([a-z][a-z']*)/.exec(text.slice(from));
    if (tail && !m[0].startsWith('<')) {
      out += word(`b${tail[1]}`).slice(1);
      from += tail[0].length;
    }
  }
  return out + piece(text.slice(from));
}
