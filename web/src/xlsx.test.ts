// Excel yozish/o'qish: o'zimiz yozgan fayl qayta o'qiladi; Excel'ning o'zi yozadigan (siqilgan, sharedStrings) fayl ham o'qiladi.
import { describe, expect, it } from 'vitest';
import { cellNumber, findColumns, parseCsv, readSheet, writeXlsx } from './xlsx.ts';

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Excel'ga o'xshash: siqilgan (deflate) zip. CRC tekshirilmaydi — o'quvchi uni ishlatmaydi. */
async function deflatedZip(files: Record<string, string>): Promise<Blob> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name);
    const raw = enc.encode(text);
    const data = await deflateRaw(raw);
    const local = new Uint8Array(30 + n.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    const c = new Uint8Array(46 + n.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    c.set(n, 46);
    parts.push(local, data);
    central.push(c);
    offset += local.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end] as BlobPart[]);
}

describe('xlsx', () => {
  it("yozilgan fayl qayta o'qiladi: matn, son, bo'sh katak, maxsus belgilar", async () => {
    const blob = writeXlsx([
      {
        name: 'Mahsulotlar',
        columns: [{ header: 'Mahsulot' }, { header: 'Artikul' }, { header: 'Soni' }],
        rows: [
          ["Parda <qora> & \"oq\" — o'lcham", 'P-1', 12],
          ['Tyul', null, 0],
        ],
      },
    ]);
    const rows = await readSheet(blob);
    expect(rows).toEqual([
      ['Mahsulot', 'Artikul', 'Soni'],
      ["Parda <qora> & \"oq\" — o'lcham", 'P-1', 12],
      ['Tyul', null, 0],
    ]);
  });

  it("Excel faylidagi siqilgan varaq, sharedStrings va bo'sh ustunlar o'qiladi", async () => {
    const blob = await deflatedZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId7"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet9.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Артикул</t></si><si><r><t>Ко</t></r><r><t>личество</t></r></si><si><t>A&amp;B</t></si></sst>',
      'xl/worksheets/sheet9.xml':
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="2"/><c r="C3"><v>7.5</v></c></row></sheetData></worksheet>',
    });
    expect(await readSheet(blob)).toEqual([['Артикул', null, 'Количество'], [], ['A&B', null, 7.5]]);
  });

  it("CSV: nuqtali vergul va qo'shtirnoq", async () => {
    expect(parseCsv('\uFEFFArtikul;Soni\r\n"P;1";"1 200"\n\nP-2;3\n')).toEqual([
      ['Artikul', 'Soni'],
      ['P;1', '1 200'],
      ['P-2', '3'],
    ]);
  });

  it('ustunlar sarlavha bo\'yicha topiladi; raqamlar tozalanadi', () => {
    const rows = [['Hisobot'], ['№', 'Artikul SKU', "Tannarx, so'm", 'Количество']];
    expect(findColumns(rows, { code: ['artikul', 'artikulsku'], cost: ['tannarxsom', 'tannarx'], qty: ['soni', 'количество'] })).toEqual({
      headerRow: 1,
      columns: { code: 1, cost: 2, qty: 3 },
    });
    expect(cellNumber('12 500 so‘m')).toBe(12500);
    expect(cellNumber('2,5')).toBe(2.5);
    // Minglar vergul yoki nuqta bilan ajratilgan matn: 45 emas, 45 000
    expect(['45,000', '45.000', '1,200,000', '1.200.000', '12 500,00'].map(cellNumber)).toEqual([45_000, 45_000, 1_200_000, 1_200_000, 12_500]);
    expect(['0,125', '1,2345', '1.200,50'].map(cellNumber)).toEqual([0.125, 1.2345, null]);
    expect(cellNumber('—')).toBeNull();
  });
});
