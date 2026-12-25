// Excel (.xlsx) fayllarini yozish va o'qish — tashqi kutubxonasiz.
// .xlsx — bu zip ichidagi bir nechta XML fayl. Yozishda zip siqilmasdan (STORE) tuziladi — Excel, Google Sheets va
// LibreOffice buni bemalol ochadi. O'qishda siqilgan fayllar brauzerning DecompressionStream('deflate-raw') bilan ochiladi.
// CSV ham o'qiladi (vergul, nuqtali vergul yoki tab bilan ajratilgan).

import { tr } from '../../domain/i18n.ts';

export type Cell = string | number | null;

export interface SheetColumn {
  header: string;
  /** Ustun kengligi (belgilar soni). */
  width?: number;
  /** Ustundagi kataklar turi: matn (shtrix-kod) yoki butun son. */
  format?: 'text' | 'integer';
}

export interface SheetSpec {
  name: string;
  columns: SheetColumn[];
  rows: Cell[][];
  /** Sarlavha qotirilmaydi va filtr qo'yilmaydi (boshqa dastur o'qiydigan shablon uchun). */
  plain?: boolean;
}

// ---------- Zip ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 nomlar
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, f.data);
    centrals.push(central);
    offset += local.length + f.data.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buf: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new FileError();
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new FileError();
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const raw = buf.subarray(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, await inflateRaw(raw));
  }
  return files;
}

// ---------- XML ----------

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // XML'da ruxsat etilmagan boshqaruv belgilari
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const unesc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });

function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const STYLE = { header: 1, text: 2, integer: 3 } as const;

/** `str` — matnning umumiy jadvaldagi (sharedStrings) raqami: Excel'ning o'zi ham shunday yozadi. */
function sheetXml(sheet: SheetSpec, str: (s: string) => number): string {
  const cols = sheet.columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? Math.max(10, c.header.length + 2)}" customWidth="1"/>`)
    .join('');
  const rows = [sheet.columns.map((c) => c.header) as Cell[], ...sheet.rows]
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          const ref = `${colName(c)}${r + 1}`;
          const format = sheet.columns[c]?.format;
          const style = r === 0 ? ` s="${STYLE.header}"` : format ? ` s="${STYLE[format]}"` : '';
          if (v === null || v === '') return r === 0 ? `<c r="${ref}"${style}/>` : '';
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
          return `<c r="${ref}"${style} t="s"><v>${str(String(v))}</v></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const last = `${colName(Math.max(0, sheet.columns.length - 1))}${sheet.rows.length + 1}`;
  return (
    XML_HEAD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    (sheet.plain
      ? ''
      : '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>') +
    `<cols>${cols}</cols><sheetData>${rows}</sheetData>` +
    (sheet.plain ? '' : `<autoFilter ref="A1:${last}"/>`) +
    '</worksheet>'
  );
}

/** Bir yoki bir nechta varaqli .xlsx fayl. */
export function writeXlsx(sheets: SheetSpec[]): Blob {
  const enc = new TextEncoder();
  const safe = (n: string, i: number) => esc(n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Varaq ${i + 1}`);
  const strings = new Map<string, number>();
  let used = 0;
  const str = (s: string) => {
    used++;
    if (!strings.has(s)) strings.set(s, strings.size);
    return strings.get(s)!;
  };
  const bodies = sheets.map((s) => sheetXml(s, str));
  const files = [
    {
      name: '[Content_Types].xml',
      xml:
        XML_HEAD +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      xml:
        XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      xml:
        XML_HEAD +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((s, i) => `<sheet name="${safe(s.name, i)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets>' +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      xml:
        XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
        '</Relationships>',
    },
    {
      name: 'xl/styles.xml',
      xml:
        XML_HEAD +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
        '</styleSheet>',
    },
    {
      name: 'xl/sharedStrings.xml',
      xml:
        XML_HEAD +
        `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${used}" uniqueCount="${strings.size}">` +
        [...strings.keys()].map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('') +
        '</sst>',
    },
    ...bodies.map((xml, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, xml })),
  ];
  const zip = zipStore(files.map((f) => ({ name: f.name, data: enc.encode(f.xml) })));
  return new Blob([zip as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- O'qish ----------

export class FileError extends Error {
  constructor(message = tr`Faylni o'qib bo'lmadi. Excel (.xlsx) yoki CSV fayl tanlang.`) {
    super(message);
  }
}

function attr(attrs: string, name: string): string | null {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1] ?? null;
}

/** <si> yoki <is> ichidagi barcha <t> matnlari (formatlangan matn bo'laklari ham). */
function textOf(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += m[1];
  return unesc(out);
}

function parseSheet(xml: string, shared: string[]): Cell[][] {
  const rows: Cell[][] = [];
  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(attr(rm[1]!, 'r') ?? rows.length + 1) - 1;
    const row: Cell[] = [];
    let next = 0;
    for (const cm of rm[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]!;
      const body = cm[2] ?? '';
      const ref = attr(attrs, 'r');
      const c = ref ? colIndex(ref) : next;
      next = c + 1;
      const t = attr(attrs, 't');
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value: Cell = null;
      if (t === 's') value = v !== undefined ? (shared[Number(v)] ?? null) : null;
      else if (t === 'inlineStr') value = textOf(body);
      else if (t === 'str' || t === 'e') value = v !== undefined ? unesc(v) : null;
      else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== undefined) value = Number.isFinite(Number(v)) ? Number(v) : unesc(v);
      row[c] = value;
    }
    rows[r] = Array.from(row, (x) => x ?? null);
  }
  return Array.from(rows, (x) => x ?? []);
}

async function readXlsxBytes(buf: Uint8Array): Promise<Cell[][]> {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  const read = (name: string) => {
    const f = files.get(name);
    return f ? dec.decode(f) : null;
  };
  const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
  // Birinchi varaq: workbook.xml dagi tartib bo'yicha.
  let path: string | null = null;
  const wb = read('xl/workbook.xml');
  const rels = read('xl/_rels/workbook.xml.rels');
  const first = wb ? /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1] : undefined;
  if (first && rels) {
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${first}"[^>]*\\bTarget="([^"]+)"`).exec(rels)?.[1] ??
      new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${first}"`).exec(rels)?.[1];
    if (target) path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  }
  path ??= [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0] ?? null;
  const sheet = path ? read(path) : null;
  if (!sheet) throw new FileError();
  return parseSheet(sheet, shared);
}

/** CSV: ajratgich birinchi qatordan aniqlanadi; qo'shtirnoqli maydonlar qo'llanadi. */
export function parseCsv(text: string): Cell[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best), ',');
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let field = '';
  let quoted = false;
  const push = () => {
    const t = field.trim();
    row.push(t === '' ? null : t);
    field = '';
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) push();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      push();
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) {
    push();
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== null));
}

/** Fayl (Excel yoki CSV) → qatorlar. Birinchi varaq o'qiladi. */
export async function readSheet(file: Blob & { name?: string }): Promise<Cell[][]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (isZip) {
    try {
      return await readXlsxBytes(buf);
    } catch (e) {
      throw e instanceof FileError ? e : new FileError();
    }
  }
  if (/\.xls$/i.test(file.name ?? '') || (buf[0] === 0xd0 && buf[1] === 0xcf)) {
    throw new FileError(tr`Eski .xls format o'qilmaydi. Excel'da "Saqlash: .xlsx" qilib, qayta tanlang.`);
  }
  return parseCsv(new TextDecoder().decode(buf));
}

/** Faylni yuklab olish (brauzerda). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Ustunlarni tanish ----------

/** Sarlavhani solishtirish uchun: kichik harf, faqat harf va raqamlar (o'zbek apostroflari olib tashlanadi). */
export function headerKey(s: Cell): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[ʻʼ'`’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Raqam: "12 500", "12,5", "12500 so'm" → son; bo'sh yoki noto'g'ri → null. */
export function cellNumber(c: Cell): number | null {
  if (c === null) return null;
  if (typeof c === 'number') return Number.isFinite(c) ? c : null;
  const t = c.replace(/[\s\u00a0]/g, '').replace(/so['ʻʼ’‘`]?m|сум|uzs/gi, '').replace(',', '.');
  if (t === '' || t === '-' || t === '—') return null;
  // "45,000" va "1.200.000" — minglar ajratilgan son, 45 yoki 1,2 emas.
  const plain = c.replace(/[\s\u00a0]/g, '').replace(/so['ʻʼ’‘`]?m|сум|uzs/gi, '');
  const n = Number(/^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(plain) ? plain.replace(/[.,]/g, '') : t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Sarlavha qatorini topadi (birinchi 10 qatordan, eng ko'p tanilgan ustuni bor) va har bir maydon qaysi ustunda ekanini qaytaradi.
 * `fields` — maydon → mumkin bo'lgan sarlavhalar (headerKey ko'rinishida).
 */
export function findColumns<F extends string>(
  rows: Cell[][],
  fields: Record<F, string[]>,
): { headerRow: number; columns: Partial<Record<F, number>> } | null {
  let best: { headerRow: number; columns: Partial<Record<F, number>>; score: number } | null = null;
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const keys = (rows[r] ?? []).map(headerKey);
    const columns: Partial<Record<F, number>> = {};
    let score = 0;
    for (const f of Object.keys(fields) as F[]) {
      const i = keys.findIndex((k) => k !== '' && fields[f].includes(k));
      if (i >= 0) {
        columns[f] = i;
        score++;
      }
    }
    if (score > 0 && (!best || score > best.score)) best = { headerRow: r, columns, score };
  }
  return best && { headerRow: best.headerRow, columns: best.columns };
}
