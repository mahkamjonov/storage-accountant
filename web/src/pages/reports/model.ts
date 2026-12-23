// Hisobotlar sahifasining hisob-kitobi (sof funksiyalar).
import { salesProfit, type ReportSkuRow, type SalesReport } from '../../../../domain/index.ts';

export type Board = 'profit' | 'loss' | 'sold' | 'idle';

export interface BoardRow {
  s: ReportSkuRow;
  profit: number | null;
}

/** Bitta ro'yxat uchun SKU'lar, muhimi tepada. */
export function boardRows(skus: readonly ReportSkuRow[], board: Board, taxRate: number | null): BoardRow[] {
  const rows = skus.map((s) => ({ s, profit: salesProfit(s, taxRate) }));
  switch (board) {
    case 'profit':
      return rows.filter((r) => (r.profit ?? 0) > 0).sort((a, b) => b.profit! - a.profit!);
    case 'loss':
      return rows.filter((r) => (r.profit ?? 0) < 0).sort((a, b) => a.profit! - b.profit!);
    case 'sold':
      return rows.filter((r) => r.s.units > 0).sort((a, b) => b.s.units - a.s.units || b.s.revenue - a.s.revenue);
    case 'idle':
      return rows.filter((r) => r.s.units === 0 && r.s.now > 0).sort((a, b) => b.s.now - a.s.now);
  }
}

/** Oldingi davr foydasi. Ikkala davr bir xil to'liqlikda bo'lmasa (summa yoki xarajat yetishmasa) — null, solishtirilmaydi. */
export function previousProfit(r: SalesReport, taxRate: number | null): number | null {
  const p = r.previous;
  if (!p || p.costed.units === 0 || p.pricedUnits < p.units || r.pricedUnits < r.units || (p.expenses === null) !== (r.expenses === null)) return null;
  const { revenue, payout, costSum } = p.costed;
  const e = p.expenses;
  return payout - costSum - Math.round((revenue * (taxRate ?? 0)) / 100) - (e ? e.storage + e.ads + e.other : 0);
}
