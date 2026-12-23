// Da'vo fayli: Uzumning o'z "Претензия" shabloni (web/public/davo-shabloni.docx) to'ldiriladi. Shakli o'zgarmaydi: faqat
// jadval qatorlari va yakuniy summa yoziladi. Ism, INN va hisob raqamini sotuvchi o'zi yozadi — biz ularni so'ramaymiz va saqlamaymiz.
import type { LostSku } from '../../../../domain/index.ts';
import { money } from '../../format.ts';
import { unzip, zipStore } from '../../xlsx.ts';
import { unitsIn } from './model.ts';

const TEMPLATE = '/davo-shabloni.docx';
const DOCUMENT = 'word/document.xml';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface ClaimLine {
  name: string;
  barcode: string;
  quantity: number;
  /** 1 dona uchun; noma'lum — null (katak bo'sh qoladi). */
  unit: number | null;
}

export function claimLines(skus: LostSku[]): ClaimLine[] {
  return skus
    .filter((s) => unitsIn(s, 'open') > 0)
    .map((s) => ({ name: `${s.productName}, ${s.label}`, barcode: s.barcode ?? '', quantity: unitsIn(s, 'open'), unit: s.price?.unit ?? null }));
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

class TemplateError extends Error {
  constructor() {
    super("Da'vo shablonini ochib bo'lmadi. Sahifani yangilab, qaytadan urinib ko'ring.");
  }
}

/** Shablon matnidagi 4 ta bo'sh qator o'rniga — SKU'lar; "Сумма:" va "Итоговая сумма" to'ldiriladi. */
export function fillClaim(xml: string, lines: ClaimLine[]): string {
  const rows = xml.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? [];
  const blank = rows.filter((r) => !r.includes('<w:t>') && !r.includes('<w:t '));
  const sample = blank[0]?.replace(/ w14:\w+="[^"]*"/g, '');
  if (!sample || (sample.match(/<w:tc>/g) ?? []).length !== 6) throw new TemplateError();

  const total = lines.reduce((n, l) => n + l.quantity * (l.unit ?? 0), 0);
  const filled = lines.map((l) => {
    const cells = [l.name, l.barcode, 'Утеря', l.unit === null ? '' : money(l.unit), String(l.quantity), l.unit === null ? '' : money(l.unit * l.quantity)];
    let i = 0;
    // Shrift shablondagi katakniki, faqat maydaroq (10 pt): shtrix-kod va uzun nom sig'sin.
    return sample
      .replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/g, (whole: string, inner: string) => {
        const style = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(inner)?.[0].replace(/<w:(szCs|sz) w:val="\d+"\/>/g, '<w:$1 w:val="20"/>') ?? '';
        const text = cells[i++] ?? '';
        return `${whole.replace('w:val="both"', 'w:val="left"')}${text ? `<w:r>${style}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>` : ''}`;
      })
      .replace(/^<w:tr([^>]*)>/, '<w:tr$1><w:trPr><w:cantSplit/></w:trPr>');
  });

  let out = xml.replace(blank[0]!, () => filled.join(''));
  for (const r of blank.slice(1)) out = out.replace(r, '');
  const sum = money(total);
  const withSums = out.replace('<w:t>Сумма:</w:t>', () => `<w:t xml:space="preserve">Сумма: ${sum}</w:t>`).replace(/<w:t>_{10,}<\/w:t>(<\/w:r><w:r>(?:(?!<w:t>)[\s\S])*?)<w:t>_+ сум\.<\/w:t>/, (_m, mid: string) => `<w:t>${sum}</w:t>${mid}<w:t xml:space="preserve"> сум.</w:t>`);
  if (!withSums.includes(`${sum}</w:t>`) || /_ сум\./.test(withSums)) throw new TemplateError();
  return withSums;
}

export async function claimFile(skus: LostSku[], date: string): Promise<{ blob: Blob; filename: string }> {
  const res = await fetch(TEMPLATE).catch(() => null);
  if (!res?.ok) throw new TemplateError();
  const files = await unzip(new Uint8Array(await res.arrayBuffer())).catch(() => {
    throw new TemplateError();
  });
  const doc = files.get(DOCUMENT);
  if (!doc) throw new TemplateError();
  files.set(DOCUMENT, new TextEncoder().encode(fillClaim(new TextDecoder().decode(doc), claimLines(skus))));
  const zip = zipStore([...files].map(([name, data]) => ({ name, data })));
  return { blob: new Blob([zip as BlobPart], { type: TYPE }), filename: `Uzum da'vo ${date}.docx` };
}
