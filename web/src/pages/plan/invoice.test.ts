import { describe, expect, it } from 'vitest';
import { readSheet } from '../../xlsx.ts';
import { buildInvoices, INVOICE_COLUMNS, INVOICE_SHEET, invoiceFile } from './invoice.ts';
import type { PlanRow } from './model.ts';

const row = (id: string, shopId: string, qty: number, cost: number | null, barcode: string | null) =>
  ({ product: { shopId }, variant: { id, barcode, pricing: { cost } }, qty }) as unknown as PlanRow;

describe('Uzum nakladnoy fayli', () => {
  it("har do'konga alohida; tannarxsiz va shtrix-kodsiz SKU jim tashlanmaydi; 0 dona kirmaydi", () => {
    const list = [row('a', 's1', 5, 100, '1000000000001'), row('b', 's2', 3, null, '1000000000002'), row('c', 's1', 2, 100, null), row('d', 's1', 0, 100, '1000000000003')];
    const [one, two] = buildInvoices(list);
    expect(one).toMatchObject({ shopId: 's1', lines: [{ barcode: '1000000000001', cost: 100, qty: 5 }], units: 5, noCost: [] });
    expect(one!.noBarcode.map((r) => r.variant.id)).toEqual(['c']);
    expect(two).toMatchObject({ shopId: 's2', lines: [], units: 0 });
    expect(two!.noCost.map((r) => r.variant.id)).toEqual(['b']);
    expect(buildInvoices(list, { b: 250 })[1]).toMatchObject({ lines: [{ cost: 250, qty: 3 }], noCost: [] });
  });

  it("Uzum shablonidagidek: tovarlar ikkinchi varaqda, ustun nomlari aynan, shtrix-kod — matn", async () => {
    const [inv] = buildInvoices([row('a', 's1', 5, 120_000, '0100000000001')]);
    const { blob, filename } = invoiceFile(inv!, "Do'kon №1", '2026-12-22');
    expect(filename).toBe('uzum-nakladnoy-Do-kon-1-2026-12-22.xlsx');
    const text = new TextDecoder().decode(await blob.arrayBuffer());
    expect([...text.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual(['Инструкция', INVOICE_SHEET]);
    expect(INVOICE_COLUMNS).toEqual(['Штрихкод товара*', 'Себестоимость (сум)*', 'Количество (шт)*']);
    const strings = [...text.matchAll(/<si><t[^>]*>([^<]*)<\/t><\/si>/g)].map((m) => m[1]);
    const goods = text.slice(text.lastIndexOf('<worksheet'));
    const cells = [...goods.matchAll(/<c r="(\w+)" s="(\d)"( t="s")?><v>([^<]+)<\/v>/g)].map((m) => [m[1], m[3] ? strings[Number(m[4])] : Number(m[4])]);
    expect(cells).toEqual([
      ['A1', INVOICE_COLUMNS[0]],
      ['B1', INVOICE_COLUMNS[1]],
      ['C1', INVOICE_COLUMNS[2]],
      ['A2', '0100000000001'],
      ['B2', 120_000],
      ['C2', 5],
    ]);
    expect(await readSheet(new File([blob], 'x.xlsx'))).toBeTruthy();
  });
});
