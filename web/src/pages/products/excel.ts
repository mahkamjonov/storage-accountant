// Mahsulotlar jadvali ↔ Excel. Eksport — barcha faol SKU'lar; import — fayldagi qatorlar SKU'larga ID, artikul yoki
// shtrix-kod bo'yicha moslanadi. Sarlavhalar o'zbekcha, ruscha yoki inglizcha bo'lishi mumkin.
import { tr } from '../../../../domain/i18n.ts';
import { todayIso, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';
import { variantName } from '../../format.ts';
import { cellNumber, findColumns, writeXlsx, type Cell } from '../../xlsx.ts';
import { onSale, profitOf, totalOf } from './model.ts';

export const FIELDS = {
  id: ['id', 'slotboxid'],
  code: ['artikul', 'artikulsku', 'sku', 'skukodi', 'sellerskucode', 'артикул', 'артикулsku', 'артикулпродавца', 'kod', 'код'],
  barcode: ['shtrixkod', 'shtrixkodi', 'штрихкод', 'barcode', 'ean'],
  own: ['omborimda', 'омборимда', 'мойсклад', 'omborda', 'ombordagison', 'ombordagiqoldiq', 'qoldiq', 'остаток', 'остатокнаскладе'],
  qty: ['keldi', 'soni', 'сони', 'miqdori', 'miqdor', 'количество', 'колво', 'qty', 'quantity', 'jonatish'],
  cost: ['tannarx', 'таннарх', 'tannarxsom', 'tannarxi', 'себестоимость', 'закупочнаяцена', 'purchaseprice', 'cost'],
  price: ['narx', 'нарх', 'narxsom', 'sotuvnarxi', 'narxi', 'цена', 'ценапродажи', 'price'],
} satisfies Record<string, string[]>;

export type Field = keyof typeof FIELDS;

export const FIELD_LABEL: Record<Field, string> = {
  id: 'ID',
  code: tr`Artikul`,
  barcode: tr`Shtrix-kod`,
  own: tr`Omborimda`,
  qty: tr`Soni`,
  cost: tr`Tannarx`,
  price: tr`Narx`,
};

/** Mahsulotlar jadvali — Excel'ga. */
export function exportProducts(products: ProductWithStock[], shopName?: (p: ProductWithStock) => string | undefined, taxRate: number | null = null): { blob: Blob; filename: string } {
  const withShop = !!shopName;
  const rows: Cell[][] = [];
  for (const p of products) {
    for (const v of p.variants) {
      if (v.archived) continue;
      const pr = v.pricing;
      rows.push([
        ...(withShop ? [shopName!(p) ?? null] : []),
        p.name,
        v.attributes.length ? variantName(v) : null,
        v.code,
        v.barcode,
        v.stock.own,
        v.incoming,
        onSale(v),
        pr.cost,
        pr.costSource === 'uzum' ? tr`Uzumdan` : pr.costSource === 'own' ? tr`o'zingizniki` : null,
        pr.price,
        v.uzumSkuId !== null ? pr.commission : null,
        v.uzumSkuId !== null ? pr.logistics : null,
        profitOf(v, taxRate),
        pr.cost !== null && totalOf(v) > 0 ? totalOf(v) * pr.cost : null,
        v.forecast.sold,
        v.id,
      ]);
    }
  }
  const blob = writeXlsx([
    {
      name: tr`Mahsulotlar`,
      columns: [
        ...(withShop ? [{ header: tr`Do'kon`, width: 18 }] : []),
        { header: tr`Mahsulot`, width: 48 },
        { header: 'SKU', width: 28 },
        { header: tr`Artikul`, width: 26 },
        { header: tr`Shtrix-kod`, width: 16 },
        { header: tr`Omborimda`, width: 12 },
        { header: tr`Uzumga yo'lda`, width: 14 },
        { header: tr`Uzumda sotuvda`, width: 15 },
        { header: tr`Tannarx`, width: 12 },
        { header: tr`Qayerdan olingan`, width: 17 },
        { header: tr`Narx`, width: 12 },
        { header: tr`Komissiya, %`, width: 13 },
        { header: tr`Logistika (1 dona)`, width: 18 },
        { header: tr`Foyda (1 dona)`, width: 14 },
        { header: tr`Qoldiq qiymati`, width: 15 },
        { header: tr`Sotildi (30 kun)`, width: 15 },
        { header: 'ID', width: 38 },
      ],
      rows,
    },
  ]);
  return { blob, filename: `sellerbox-mahsulotlar-${todayIso()}.xlsx` };
}

export interface ImportRow {
  /** Fayldagi qator raqami (1 dan). */
  line: number;
  product: ProductWithStock;
  variant: VariantWithStock;
  values: Partial<Record<'own' | 'qty' | 'cost' | 'price', number | null>>;
}

export interface ParsedImport {
  /** Faylda topilgan ustunlar. */
  found: Field[];
  rows: ImportRow[];
  /** Mos SKU topilmagan qatorlar: "5-qator: ABC-1". */
  unmatched: string[];
  /** Noto'g'ri qiymatlar: "7-qator, Tannarx: «abc»". */
  invalid: string[];
}

export class ImportError extends Error {}

const norm = (s: Cell) => String(s ?? '').trim().toUpperCase();

/**
 * Fayl qatorlarini SKU'larga moslaydi. `want` — qaysi qiymatlar kerak (masalan, omborga qo'shishda soni va tannarx).
 * Moslash: ID → artikul → shtrix-kod. Bitta SKU bir necha marta uchrasa — oxirgisi olinadi.
 */
export function parseImport(rows: Cell[][], products: ProductWithStock[], want: ('own' | 'qty' | 'cost' | 'price')[]): ParsedImport {
  const found = findColumns(rows, FIELDS);
  const cols = found?.columns ?? {};
  if (!found || (cols.id === undefined && cols.code === undefined && cols.barcode === undefined)) {
    throw new ImportError(tr`Faylda «Artikul» (yoki «ID», «Shtrix-kod») ustuni topilmadi. Birinchi qatorda ustun nomlari bo'lsin.`);
  }
  if (!want.some((f) => cols[f] !== undefined)) {
    throw new ImportError(tr`Faylda ${want.map((f) => `«${FIELD_LABEL[f]}»`).join(', ')} ustunlaridan birortasi topilmadi.`);
  }
  const byId = new Map<string, [ProductWithStock, VariantWithStock]>();
  const byCode = new Map<string, [ProductWithStock, VariantWithStock]>();
  const byBarcode = new Map<string, [ProductWithStock, VariantWithStock]>();
  for (const p of products) {
    for (const v of p.variants) {
      if (v.archived) continue;
      byId.set(v.id, [p, v]);
      if (v.code) byCode.set(norm(v.code), [p, v]);
      if (v.barcode) byBarcode.set(norm(v.barcode), [p, v]);
    }
  }
  const out = new Map<string, ImportRow>();
  const unmatched: string[] = [];
  const invalid: string[] = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (f: Field) => (cols[f] !== undefined ? (row[cols[f]!] ?? null) : null);
    const keyCells = [get('id'), get('code'), get('barcode')];
    if (keyCells.every((c) => c === null || String(c).trim() === '')) continue;
    const hit =
      byId.get(String(get('id') ?? '').trim()) ?? byCode.get(norm(get('code'))) ?? byBarcode.get(norm(get('barcode')));
    if (!hit) {
      unmatched.push(tr`${r + 1}-qator: ${String(get('code') ?? get('barcode') ?? get('id'))}`);
      continue;
    }
    const values: ImportRow['values'] = {};
    for (const f of want) {
      if (cols[f] === undefined) continue;
      const cell = get(f);
      if (cell === null || String(cell).trim() === '') continue;
      const n = cellNumber(cell);
      if (n === null || n < 0 || !Number.isInteger(n)) {
        invalid.push(tr`${r + 1}-qator, ${FIELD_LABEL[f]}: «${String(cell)}»`);
        continue;
      }
      values[f] = n;
    }
    if (Object.keys(values).length === 0) continue;
    const [product, variant] = hit;
    const prev = out.get(variant.id);
    out.set(variant.id, { line: r + 1, product, variant, values: { ...prev?.values, ...values } });
  }
  return {
    found: (Object.keys(cols) as Field[]).filter((f) => cols[f] !== undefined),
    rows: [...out.values()],
    unmatched,
    invalid,
  };
}

/** Importdagi o'zgarish: faqat hozirgidan farq qiladiganlari. */
export interface Change {
  row: ImportRow;
  own?: { from: number; to: number };
  cost?: { from: number | null; to: number };
  price?: { from: number | null; to: number };
}

/** Fayldagi narxi hozirgidan farq qiladi, lekin Uzumdagisi ishlatiladigan SKU'lar soni. */
export const uzumPriced = (parsed: ParsedImport) => parsed.rows.filter(({ variant: v, values }) => values.price != null && v.pricing.priceSource === 'uzum' && values.price !== v.pricing.price).length;

export function diffImport(parsed: ParsedImport): Change[] {
  const out: Change[] = [];
  for (const row of parsed.rows) {
    const v = row.variant;
    const c: Change = { row };
    const { own, cost, price } = row.values;
    if (own != null && own !== v.stock.own) c.own = { from: v.stock.own, to: own };
    // Yuklab olingan faylda Uzumdan olingan tannarx ham bor: o'zgartirilmagan bo'lsa, u sotuvchiniki bo'lib yozilib qolmasin.
    if (cost != null && cost !== v.costPrice && !(v.pricing.costSource === 'uzum' && cost === v.pricing.cost)) c.cost = { from: v.costPrice, to: cost };
    // Uzumda narxi bor SKU'da narx Uzumdan olinadi — fayldagisi yozilmaydi (qancha ekani oynada aytiladi).
    if (price != null && v.pricing.priceSource !== 'uzum' && price !== v.salePrice) c.price = { from: v.salePrice, to: price };
    if (c.own || c.cost || c.price) out.push(c);
  }
  return out;
}
