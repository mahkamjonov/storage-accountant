import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseAst } from 'rolldown/parseAst';
import { afterEach, describe, expect, it } from 'vitest';
import { toCyrillic } from './cyrillic.ts';
import { dayMonth, formatDateLabel, withYear } from './dates.ts';
import { fill, lang, plural, setLang, tr, translate, withLang } from './i18n.ts';
import { RU } from './ru.ts';

afterEach(() => setLang('uz'));

type Node = { type: string; [key: string]: unknown };
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';

/** Koddagi hamma tarjima kaliti: tr`…` va serverdagi AppError matnlari (ularni brauzer o'giradi). */
function keysInCode(): Map<string, string> {
  const keys = new Map<string, string>();
  const keyOf = (quasi: Node) => (quasi.quasis as { value: { cooked: string } }[]).map((q, i) => (i ? `{${i - 1}}` : '') + q.value.cooked).join('');
  const root = path.resolve(import.meta.dirname, '..');
  for (const dir of ['web/src', 'domain', 'server']) {
    for (const f of readdirSync(path.join(root, dir), { recursive: true }).map(String)) {
      if (!/\.tsx?$/.test(f) || /\.test\./.test(f)) continue;
      const file = path.join(root, dir, f);
      const visit = (n: Node) => {
        if (n.type === 'TaggedTemplateExpression' && (n.tag as Node).name === 'tr') keys.set(keyOf(n.quasi as Node), f);
        if (n.type === 'NewExpression' && (n.callee as Node).name === 'AppError') {
          const text = (n.arguments as Node[])[2];
          if (text?.type === 'Literal') keys.set(String(text.value), f);
          if (text?.type === 'TemplateLiteral') keys.set(keyOf(text), f);
        }
        for (const v of Object.values(n)) for (const x of Array.isArray(v) ? v : [v]) if (isNode(x)) visit(x);
      };
      visit(parseAst(readFileSync(file, 'utf8'), { lang: f.endsWith('x') ? 'tsx' : 'ts' }) as unknown as Node);
    }
  }
  return keys;
}

describe('ruscha lug‘at', () => {
  const keys = keysInCode();
  const holes = (s: string) => [...new Set([...s.matchAll(/\{(\d+)[|}]/g)].map((m) => m[1]))].sort().join();

  it('koddagi har bir matn tarjima qilingan', () => {
    expect(keys.size).toBeGreaterThan(1200);
    expect([...keys].filter(([k]) => /[a-z]{2}/i.test(k) && !(k in RU)).map(([k, f]) => `${f}: ${k}`)).toEqual([]);
  });

  it('qiymat joylari kalitdagi bilan bir xil', () => {
    expect(Object.entries(RU).filter(([k, v]) => holes(k) !== holes(v))).toEqual([]);
  });

  it("ruscha matnda o'zbekcha so'z qolmagan", () => {
    const names = /Sellerbox|Slotbox|VIP|slotbox\S*|Uzum|Market|Business|Telegram|Instagram|Excel|Google|Word|SKU|API|CSV|FBO|FBS|QR|ID|PDF|Neon|DATABASE_URL|ENCRYPTION_KEY|\S*Provider|HOODIE\S*|HOODIE|email|yordam\S*|Start|Kirish|\.?docx|\.?xlsx?|\.?csv|<[^>]*>/g;
    expect(Object.entries(RU).filter(([, v]) => /[a-z]{2}/i.test(v.replace(names, ''))).map(([, v]) => v)).toEqual([]);
  });
});

describe('tr', () => {
  it("o'zbekchada matn o'zgarmaydi", () => {
    expect(tr`${3} dona sotildi`).toBe('3 dona sotildi');
  });

  it('ruscha son shakllari', () => {
    expect([1, 2, 5, 11, 21, 104, '1 002', '2,5', '−3'].map((n) => plural(n, 'товар', 'товара', 'товаров'))).toEqual(['товар', 'товара', 'товаров', 'товаров', 'товар', 'товара', 'товара', 'товара', 'товара']);
    expect(fill('{0} {0|день|дня|дней}', [22])).toBe('22 дня');
  });

  it('kirill: qiymatlarga tegilmaydi', () => {
    setLang('uzc');
    const name = "Yo'lbars ko'ylak";
    expect(tr`${name}: narxi ${5} so'm`).toBe("Yo'lbars ko'ylak: нархи 5 сўм");
  });

  it('withLang tugagach avvalgi til qaytadi, xatoda ham', () => {
    setLang('uz', RU);
    expect(withLang('ru', () => tr`Bekor qilish`)).toBe('Отмена');
    expect(() => withLang('ru', () => { throw new Error('x'); })).toThrow();
    expect(lang()).toBe('uz');
  });
});

describe('server xabarlari', () => {
  it('ruschada aniq matn va qiymatli matn', () => {
    setLang('ru', RU);
    expect(translate('Do\'kon topilmadi.')).toBe('Магазин не найден.');
    expect(translate("Bitta nakladnoyga ko'pi bilan 50 ta SKU kiradi.")).toBe('В одну накладную входит не больше 50 SKU.');
    expect(translate("Nom matn bo'lishi kerak.")).toBe('Название: нужен текст.');
    expect(translate("Bu yozuvni bekor qilib bo'lmaydi. Omboringizda hozir 3 ta bor, bekor qilinsa −2 bo'lib qoladi. Avval shu mahsulotning keyingi yozuvlarini (masalan, jo'natish yoki sotuvni) bekor qiling.")).toMatch(/^Эту запись нельзя отменить\. На вашем складе сейчас 3 шт\., после отмены станет −2\./);
  });

  it("notanish matn o'zi qoladi, kirillda harflari o'giriladi", () => {
    setLang('ru', RU);
    expect(translate('Validation failed')).toBe('Validation failed');
    setLang('uzc', RU);
    expect(translate("Do'kon topilmadi.")).toBe('Дўкон топилмади.');
  });
});

describe('sana', () => {
  it('uch tilda', () => {
    expect(dayMonth(12, 2)).toBe('12-mart');
    setLang('ru', RU);
    expect(dayMonth(12, 2)).toBe('12 марта');
    expect(withYear('12 марта', 2025)).toBe('12 марта 2025');
    expect(tr`${formatDateLabel('2026-12-25', '2026-12-25')}gacha`).toBe('до сегодня');
  });
});

describe('toCyrillic', () => {
  it.each([
    ["Yo'q, qaytish", 'Йўқ, қайтиш'],
    ["Uzumga jo'natdim", 'Uzumга жўнатдим'],
    ["Ma'lumotlar o'chmaydi", 'Маълумотлар ўчмайди'],
    ['Aksiyalar', 'Акциялар'],
    ["Sharhlar va e'lon", 'Шарҳлар ва эълон'],
    ["SKU'larni Excel'ga yuklab olish", 'SKUларни Excelга юклаб олиш'],
    ["Yo'qolgan tovarlar", 'Йўқолган товарлар'],
    ["Yetkazish, yil, yuk", 'Етказиш, йил, юк'],
    ["Eng ko'p sotilgan", 'Энг кўп сотилган'],
    ["Ta'minlashlar", 'Таъминлашлар'],
    ['{0} ta tovar', '{0} та товар'],
    ['{0}gacha', '{0}гача'],
    ["Profilni o'zgartirish", 'Профилни ўзгартириш'],
    ["Sentabr — oktabr", 'Сентябрь — октябрь'],
    ['Profil, 12-dekabr, iyunda', 'Профиль, 12-декабрь, июнда'],
  ])('%s → %s', (from, to) => expect(toCyrillic(from)).toBe(to));
});
