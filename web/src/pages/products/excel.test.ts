import { describe, expect, it } from 'vitest';
import type { VariantWithStock } from '../../../../domain/index.ts';
import { diffImport, uzumPriced, type ParsedImport } from './excel.ts';

const row = (priceSource: 'uzum' | 'own' | null, price: number | null, values: { cost?: number; price?: number }) => ({
  variant: { id: 'v', costPrice: 100, salePrice: null, stock: { own: 0 }, pricing: { price, priceSource } } as unknown as VariantWithStock,
  values,
});
const parsed = (...rows: ReturnType<typeof row>[]) => ({ rows }) as unknown as ParsedImport;

describe('Excel import: narx', () => {
  it("Uzumda narxi bor SKU'ning narxi yozilmaydi va sanab aytiladi, tannarxi esa yoziladi", () => {
    const p = parsed(row('uzum', 500, { price: 600, cost: 120 }), row('uzum', 500, { price: 500 }), row(null, null, { price: 700 }));
    const changes = diffImport(p);
    expect(changes.map((c) => [c.cost, c.price])).toEqual([
      [{ from: 100, to: 120 }, undefined],
      [undefined, { from: null, to: 700 }],
    ]);
    expect(uzumPriced(p)).toBe(1);
  });

  it("fayldagi Uzumdan olingan tannarx o'zgartirilmagan bo'lsa, sotuvchiniki bo'lib yozilmaydi", () => {
    const uzum = (cost: number) => ({
      variant: { id: 'v', costPrice: null, salePrice: null, stock: { own: 0 }, pricing: { cost: 120, costSource: 'uzum', price: 500, priceSource: 'uzum' } } as unknown as VariantWithStock,
      values: { cost },
    });
    expect(diffImport(parsed(uzum(120)))).toEqual([]);
    expect(diffImport(parsed(uzum(130)))[0]!.cost).toEqual({ from: null, to: 130 });
  });
});
