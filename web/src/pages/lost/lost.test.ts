import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LostSku } from '../../../../domain/index.ts';
import { unzip, zipStore } from '../../xlsx.ts';
import { claimLines, fillClaim } from './claimFile.ts';
import { balanceOf, move, productsIn, sumOf } from './model.ts';

const sku = (skuId: number, lost: number, p: Partial<LostSku> = {}): LostSku => ({
  skuId, shopId: 's', uzumProductId: 1, productName: 'Kitob', label: `SKU${skuId}`, code: `K-${skuId}`, barcode: `100${skuId}`, image: null,
  accepted: 100, sold: 80 - lost, way: 5, returned: 4, defected: 1, active: 10, lost, price: { unit: 50_000, from: '30' }, claim: { sent: 0, done: 0 }, ...p,
});

describe("Yo'qolgan tovarlar sahifasi", () => {
  const list = [sku(1, 10, { claim: { sent: 4, done: 1 } }), sku(2, 3, { price: null }), sku(3, 7, { uzumProductId: 2, productName: 'Quti' })];

  it("yig'indi holat bo'yicha; narxi noma'lumi alohida sanaladi", () => {
    expect(sumOf(list, 'open')).toEqual({ units: 15, skus: 3, money: 600_000, unpriced: 3 });
    expect(sumOf(list, 'sent')).toEqual({ units: 4, skus: 1, money: 200_000, unpriced: 0 });
    expect(productsIn(list, 'open').map((p) => [p.name, p.sum.units])).toEqual([['Quti', 7], ['Kitob', 8]]);
  });

  it('hisob qatorlari topilmaganga teng chiqadi', () => {
    const b = balanceOf(list);
    expect(b.accepted - b.sold - b.back - b.active).toBe(b.lost);
  });

  it("holatlar orasida o'tkazish", () => {
    expect(move(list, 'open', 'sent')).toEqual([{ skuId: 1, sent: 9, done: 1 }, { skuId: 2, sent: 3, done: 0 }, { skuId: 3, sent: 7, done: 0 }]);
    expect(move(list, 'sent', 'done')).toEqual([{ skuId: 1, sent: 0, done: 5 }]);
    expect(move(list, 'done', 'open')).toEqual([{ skuId: 1, sent: 4, done: 0 }]);
  });

  it("da'vo fayli: Uzum shabloni to'ladi, boshqa joyi o'zgarmaydi", async () => {
    const files = await unzip(new Uint8Array(readFileSync('web/public/davo-shabloni.docx')));
    const before = new TextDecoder().decode(files.get('word/document.xml')!);
    const lines = claimLines([sku(1, 10, { productName: 'Kitob <A & B>', claim: { sent: 4, done: 1 } }), sku(2, 3, { price: null }), ...[3, 4, 5, 6].map((n) => sku(n, 1))]);
    const xml = fillClaim(before, lines);
    const text = [...xml.matchAll(/<w:t[ >][^<]*/g)].map((m) => m[0].replace(/^.*?>/, '')).join('|').replace(/\s/g, ' ');
    expect(text).toContain('Kitob &lt;A &amp; B&gt;, SKU1|1001|Утеря|50 000|5|250 000');
    expect(text).toContain('Kitob, SKU2|1002|Утеря|3|Kitob, SKU3');
    expect(text).toContain('Сумма: 450 000');
    expect(text).toMatch(/450 000\|[^|]*\|? ?сум\./);
    // Sarlavha + 6 qator + "Итого"
    expect(xml.match(/<w:tr[ >]/g)!.length).toBe(8);
    for (const tag of ['w:tr', 'w:tc', 'w:p', 'w:r', 'w:rPr', 'w:tbl']) {
      expect(xml.match(new RegExp(`<${tag}[ >]`, 'g'))!.length).toBe(xml.match(new RegExp(`</${tag}>`, 'g'))!.length);
    }
    const again = await unzip(zipStore([...files].map(([name, data]) => ({ name, data }))));
    expect([...again.keys()]).toEqual([...files.keys()]);
  });

  it("boshqa shablon — jim buzilmaydi, xato beradi", () => {
    expect(() => fillClaim('<w:document/>', [])).toThrow();
  });
});
