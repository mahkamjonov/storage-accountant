// Hisobotlar sahifasining hisob-kitobi (sof funksiyalar).
import { expenseSum, salesProfit, type ReportSkuRow, type SalesReport } from '../../../../domain/index.ts';

export type Board = 'profit' | 'loss' | 'sold' | 'idle';

export interface BoardRow {
  s: ReportSkuRow;
  profit: number | null;
}

/** Bitta ro'yxat uchun SKU'lar, muhimi tepada. */
export function boardRows(skus: readonly ReportSkuRow[], board: Board, taxRate: number | null): BoardRow[] {
  const rows = skus.map((s) => ({ s, profit: salesProfit(s, taxRate) }));
  // Taxminiy (Uzumdan olingan) tannarx bo'yicha hech narsa "zarar" deyilmaydi: "Haqiqiy tannarx"dagi qoida bilan bir xil.
  switch (board) {
    case 'profit':
      return rows.filter((r) => (r.profit ?? 0) > 0).sort((a, b) => b.profit! - a.profit!);
    case 'loss':
      return rows.filter((r) => !r.s.uzumCost && (r.profit ?? 0) < 0).sort((a, b) => a.profit! - b.profit!);
    case 'sold':
      return rows.filter((r) => r.s.units > 0).sort((a, b) => b.s.units - a.s.units || b.s.revenue - a.s.revenue);
    case 'idle':
      return rows.filter((r) => r.s.units === 0 && r.s.now > 0).sort((a, b) => b.s.now - a.s.now);
  }
}

/** `odd` — Uzumdagi tannarx sotuv narxidan ham katta, `none` — tannarx yo'q, `guess` — Uzumdan olingan, tasdiqlanmagan. */
export type CostKind = 'odd' | 'none' | 'guess';
export interface CostCheckRow {
  s: ReportSkuRow;
  kind: CostKind;
}
const COST_KINDS: readonly CostKind[] = ['odd', 'none', 'guess'];

/** Davrda sotilgan, tannarxi sotuvchidan bo'lmagan SKU'lar: foydani eng ko'p buzayotgani tepada. Ilovada yo'q SKU'ga (`uzum:`) tannarx yozib bo'lmaydi. */
export function costChecks(skus: readonly ReportSkuRow[]): CostCheckRow[] {
  const weight = ({ s, kind }: CostCheckRow) => (kind === 'odd' ? s.costSum - s.revenue : s.revenue);
  return skus
    .flatMap((s): CostCheckRow[] => {
      if (s.sku.startsWith('uzum:') || s.units <= 0) return [];
      if (s.cost === null) return [{ s, kind: 'none' }];
      if (!s.uzumCost || s.pricedUnits <= 0) return [];
      return [{ s, kind: s.costSum > s.revenue ? 'odd' : 'guess' }];
    })
    .sort((a, b) => COST_KINDS.indexOf(a.kind) - COST_KINDS.indexOf(b.kind) || weight(b) - weight(a));
}

/** Tannarxi xatoga o'xshaganlari hisobga qo'shilmasa, qancha qoladi. */
export const netWithoutOdd = (net: number, skus: readonly ReportSkuRow[], taxRate: number | null) =>
  costChecks(skus).reduce((n, r) => (r.kind === 'odd' ? n - salesProfit(r.s, taxRate)! : n), net);

/** Oldingi davr foydasi. Ikkala davr bir xil to'liqlikda bo'lmasa (summa yoki xarajat yetishmasa) — null, solishtirilmaydi. */
export function previousProfit(r: SalesReport, taxRate: number | null): number | null {
  const p = r.previous;
  if (!p || p.costed.units === 0 || p.pricedUnits < p.units || r.pricedUnits < r.units || (p.expenses === null) !== (r.expenses === null)) return null;
  const { revenue, payout, costSum } = p.costed;
  const e = p.expenses;
  return payout - costSum - Math.round((revenue * (taxRate ?? 0)) / 100) - (e ? expenseSum(e) : 0);
}
