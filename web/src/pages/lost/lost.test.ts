import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LostSku, LostState } from '../../../../domain/index.ts';
import { unzip, zipStore } from '../../xlsx.ts';
import { claimLines, fillClaim, oldClaimRows } from './claimFile.ts';
import { balanceOf, monthsAgo, move as moveView, pendingFile, priceless, productsIn as productsView, sendFile, sentSince, settleRows, settleUntil, sumOf, viewOf } from './model.ts';

const sku = (skuId: number, lost: number, p: Partial<LostSku> = {}): LostSku => ({
  skuId, shopId: 's', uzumProductId: 1, productName: 'Kitob', label: `SKU${skuId}`, code: `K-${skuId}`, barcode: `100${skuId}`, image: null,
  scheme: 'fbo', mixed: 0, since: [['2026-01-01', lost]], accepted: 100, sold: 80 - lost, way: 5, returned: 4, defected: 1, active: 10, lost, price: { unit: 50_000, from: '30' }, claim: { sent: 0, done: 0 }, ...p,
});

const move = (l: LostSku[], from: LostState, to: LostState) => moveView(viewOf(l, 'fbo', null), from, to, '2026-12-27').map(({ scheme: _s, ...m }) => m);
const productsIn = (l: LostSku[], state: LostState) => productsView(viewOf(l, 'fbo', null), state);

describe("Yo'qolgan tovarlar sahifasi", () => {
  const list = [sku(1, 10, { claim: { sent: 4, done: 1 } }), sku(2, 3, { price: null }), sku(3, 7, { uzumProductId: 2, productName: 'Quti' })];

  it("yig'indi holat bo'yicha; narxi noma'lumi alohida sanaladi", () => {
    expect(sumOf(list, 'open')).toEqual({ units: 15, skus: 3, money: 600_000, unpriced: 3 });
    expect(sumOf(list, 'sent')).toEqual({ units: 4, skus: 1, money: 200_000, unpriced: 0 });
    expect(productsIn(list, 'open').map((p) => [p.name, p.sum.units])).toEqual([['Quti', 7], ['Kitob', 8]]);
  });

  it('hisob qatorlari topilmaganga teng chiqadi', () => {
    const b = balanceOf(list);
    expect(b.accepted - b.sold - b.way - b.back - b.active).toBe(b.lost);
  });

  it("holatlar orasida o'tkazish", () => {
    expect(move(list, 'open', 'sent')).toEqual([{ skuId: 1, sent: 9, done: 1 }, { skuId: 2, sent: 3, done: 0 }, { skuId: 3, sent: 7, done: 0 }].map((m) => ({ ...m, sentAt: '2026-12-27' })));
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

  it("davr: faqat shu kundan keyin yo'qolgani aniqlari; eski donalar avval hal bo'lgan hisoblanadi", () => {
    const s = sku(1, 10, { since: [['2025-01-01', 6], ['2026-10-01', 4]], claim: { sent: 1, done: 5 } });
    const [v] = viewOf([s, sku(2, 3, { scheme: 'fbs' })], 'fbo', '2026-09-23');
    expect(v).toMatchObject({ lost: 4, claim: { sent: 0, done: 0 }, full: { sent: 1, done: 5, lost: 10 } });
    expect(moveView([v!], 'open', 'sent', '2026-12-27')).toEqual([{ skuId: 1, scheme: 'fbo', sent: 5, done: 5, sentAt: '2026-12-27' }]);
    expect(viewOf([s], 'fbs', null)).toEqual([]);
    expect(monthsAgo('2026-12-31', 3)).toBe('2026-09-30');
    expect(monthsAgo('2026-02-15', 6)).toBe('2025-08-15');
  });

  it("yuklab olingan ariza: oxirgisi so'raladi, faqat fayldagi dona yuborilgan bo'ladi, birinchi kun saqlanadi", () => {
    const old = '2026-12-20T08:00:00.000Z';
    const at = '2026-12-25T20:00:00.000Z';
    const all = viewOf([
      sku(1, 10, { claim: { sent: 2, done: 0, sentAt: '2026-12-01', file: { at, units: 5 } } }),
      sku(2, 3, { claim: { sent: 0, done: 0, file: { at, units: 9 } } }),
      sku(3, 4, { claim: { sent: 0, done: 0, file: { at: old, units: 4 } } }),
      sku(4, 4, { claim: { sent: 4, done: 0, file: { at, units: 4 } } }),
    ], 'fbo', null);
    const f = pendingFile(all, '2026-12-27')!;
    expect([f.at, f.units, f.skus.map((s) => s.skuId)]).toEqual([at, 8, [1, 2]]);
    expect(sendFile(f, '2026-12-27')).toEqual([
      { skuId: 1, scheme: 'fbo', sent: 7, done: 0, sentAt: '2026-12-01' },
      { skuId: 2, scheme: 'fbo', sent: 3, done: 0, sentAt: '2026-12-27' },
    ]);
    expect(moveView([all[0]!], 'open', 'sent', '2026-12-27')[0]).not.toHaveProperty('file');
    expect(pendingFile(all, '2027-02-01')).toBeNull();
    expect(sentSince(all)).toBe('2026-12-01');
    expect(sentSince([all[1]!])).toBeNull();
  });

  it("narxini sotuvchi yozadiganlar: narx yozilgach ham ro'yxatda va o'rnida qoladi", () => {
    const l = [sku(1, 2, { price: null }), sku(2, 5), sku(3, 7, { price: { unit: 1000, from: 'own' } }), sku(4, 9, { price: null, claim: { sent: 9, done: 0 } })];
    expect(priceless(viewOf(l, 'fbo', null), 'open').map((s) => s.skuId)).toEqual([3, 1]);
  });

  it("oldingi da'vo: sana yoki fayl bo'yicha hal bo'lgan, ortiqchasi yo'qolgan sondan oshmaydi", () => {
    const list = [sku(1, 10, { since: [['2025-01-01', 6], ['2026-10-01', 4]], claim: { sent: 8, done: 0 } }), sku(2, 3)];
    expect(settleUntil(list, '2025-12-31')).toEqual([{ skuId: 1, scheme: 'fbo', sent: 4, done: 6 }]);
    const r = settleRows(list, [{ barcode: '1001', quantity: 2 }, { barcode: '1002', quantity: 5 }, { barcode: '999999', quantity: 1 }]);
    expect(r).toEqual({ marks: [{ skuId: 1, scheme: 'fbo', sent: 6, done: 2 }, { skuId: 2, scheme: 'fbo', sent: 0, done: 3 }], units: 5, unknown: 1, over: 2 });
  });

  it("ariza: ism, INN, hisob raqami o'z joyiga tushadi va o'sha fayl qayta o'qiladi", async () => {
    const files = await unzip(new Uint8Array(readFileSync('web/public/davo-shabloni.docx')));
    const template = new TextDecoder().decode(files.get('word/document.xml')!);
    const who = { fullName: 'Test <Sotuvchi>', company: 'YaTT Test', tin: '123456789', account: '20208000000000000001', mfo: '00001' };
    const xml = fillClaim(template, claimLines([sku(1, 10, { barcode: '1000000001' }), sku(2, 3, { barcode: '1000000002', price: null })]), who);
    const text = [...xml.matchAll(/<w:t[ >][^<]*/g)].map((m) => m[0].replace(/^.*?>/, '')).join('');
    expect(text).toMatch(/^ОТ \(ФИО\): Test &lt;Sotuvchi&gt;ИП\/ООО: YaTT TestИНН\/ПИНФЛ: 123456789РАСЧЕТНЫЙ СЧЕТ: 20208000000000000001МФО: 00001Претензия/);
    expect(xml).not.toMatch(/_{5,}/);
    expect(oldClaimRows(xml)).toEqual([{ barcode: '1000000001', quantity: 10 }, { barcode: '1000000002', quantity: 3 }]);
  });

  it("boshqa shablon — jim buzilmaydi, xato beradi", () => {
    expect(() => fillClaim('<w:document/>', [])).toThrow();
  });
});
