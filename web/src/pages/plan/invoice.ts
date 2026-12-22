// Uzum kabinetidagi «Ta'minlashlar» → «fayldan» uchun nakladnoy fayli.
// Tuzilishi Uzum shablonidagidek («Шаблон накладной на отправку товаров»): birinchi varaq — izoh, ikkinchisi — tovarlar.
// Uchala ustun majburiy va 0 dan katta; shtrix-kodlar faqat bitta do'konniki — shuning uchun har do'konga alohida fayl.
import { writeXlsx } from '../../xlsx.ts';
import { num } from '../../format.ts';
import type { PlanRow } from './model.ts';

export const INVOICE_SHEET = 'Товары на отправку';
export const INVOICE_COLUMNS = ['Штрихкод товара*', 'Себестоимость (сум)*', 'Количество (шт)*'] as const;

export interface Invoice {
  shopId: string;
  /** Faylga tushadigan qatorlar. */
  lines: { barcode: string; cost: number; qty: number }[];
  units: number;
  /** Tannarxi yozilmagan — Uzum bunday qatorni qabul qilmaydi. */
  noCost: PlanRow[];
  /** Uzumdagi shtrix-kodi yo'q. */
  noBarcode: PlanRow[];
}

/** `costs` — hozirgina yozilgan tannarxlar (SKU id → so'm). */
export function buildInvoices(ship: PlanRow[], costs: Record<string, number> = {}): Invoice[] {
  const byShop = new Map<string, Invoice>();
  for (const r of ship) {
    if (r.qty <= 0) continue;
    const { shopId } = r.product;
    let inv = byShop.get(shopId);
    if (!inv) byShop.set(shopId, (inv = { shopId, lines: [], units: 0, noCost: [], noBarcode: [] }));
    const cost = r.variant.pricing.cost || costs[r.variant.id] || 0;
    if (!r.variant.barcode) {
      inv.noBarcode.push(r);
      continue;
    }
    if (cost <= 0) {
      inv.noCost.push(r);
      continue;
    }
    inv.lines.push({ barcode: r.variant.barcode, cost, qty: r.qty });
    inv.units += r.qty;
  }
  return [...byShop.values()];
}

export function invoiceFile(inv: Invoice, shopName: string, date: string): { blob: Blob; filename: string } {
  const blob = writeXlsx([
    {
      name: 'Инструкция',
      plain: true,
      columns: [{ header: `Uzum uchun nakladnoy: ${shopName}`, width: 90 }],
      rows: [
        [`${num(inv.lines.length)} ta SKU, ${num(inv.units)} dona. Sana: ${date}`],
        ["Faylni Uzum kabinetida «Ta'minlashlar» bo'limiga yuklang: yangi ta'minlashda «fayldan»ni tanlang."],
        ["Varaq va ustun nomlarini o'zgartirmang, aks holda Uzum faylni o'qiy olmaydi."],
      ],
    },
    {
      name: INVOICE_SHEET,
      plain: true,
      columns: [
        { header: INVOICE_COLUMNS[0], width: 23, format: 'text' },
        { header: INVOICE_COLUMNS[1], width: 22, format: 'integer' },
        { header: INVOICE_COLUMNS[2], width: 18, format: 'integer' },
      ],
      rows: inv.lines.map((l) => [l.barcode, l.cost, l.qty]),
    },
  ]);
  const slug = shopName.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'dokon';
  return { blob, filename: `uzum-nakladnoy-${slug}-${date}.xlsx` };
}
