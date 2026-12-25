// Uzumdagi tannarx. Uzum uni tovarlar ro'yxatida bermaydi, faqat hujjat qatorlarida: buyurtma va nakladnoyda. Har bir SKU
// uchun eng oxirgi hujjatdagisi (0 dan katta) sozlamalarda, Uzum do'koni bo'yicha saqlanadi. Bu vaqtinchalik son:
// sotuvchi o'zi kiritgan tannarx (`costPrice`) doim ustun, bu yerdan unga hech narsa yozilmaydi.
import { dayStartMs } from '../../../domain/index.ts';
import { lockOf, type Repository } from '../../storage/repository.ts';
import type { RawInvoice, RawInvoiceProduct, UzumSkuCost } from './client.ts';
import { parseUzumDate } from './mapping.ts';

const costsKey = (uzumShopId: number) => `uzum.costs.${uzumShopId}`;

/** SKU raqami → [tannarx, hujjat vaqti (ms)]. */
export type FoundCosts = Record<string, [cost: number, at: number]>;

function parse(raw: string | null): FoundCosts | null {
  try {
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as FoundCosts) : null;
  } catch {
    return null;
  }
}

/** null — hali biror marta yig'ilmagan. */
export async function readUzumCosts(repo: Pick<Repository, 'getSetting'>, uzumShopId: number): Promise<FoundCosts | null> {
  return parse(await repo.getSetting(costsKey(uzumShopId)));
}

/** Topilganini qo'shadi: yangiroq hujjatdagisi qoladi. 0 yoki bo'sh — Uzumda ham yozilmagan. */
export function noteCost(found: FoundCosts, skuId: number, { purchasePrice }: UzumSkuCost, at: number): void {
  const cost = Number(purchasePrice);
  if (!Number.isSafeInteger(cost) || cost <= 0 || !Number.isFinite(at)) return;
  const old = found[skuId];
  if (!old || at >= old[1]) found[skuId] = [cost, at];
}

export function noteInvoiceCosts(found: FoundCosts, inv: RawInvoice, products: RawInvoiceProduct[]): void {
  const date = parseUzumDate(inv.dateCreated);
  if (!date) return;
  for (const p of products) for (const s of p.skuForInvoiceDtoList ?? []) noteCost(found, s.id, s, dayStartMs(date));
}

/** Saqlangani bilan birlashtiradi. `scanned` — butun tarix o'qildi: hech narsa topilmagan bo'lsa ham belgilanadi. */
export async function saveUzumCosts(repo: Repository, uzumShopId: number, found: FoundCosts, scanned = false): Promise<void> {
  if (!scanned && Object.keys(found).length === 0) return;
  await repo.transaction(async (tx) => {
    const raw = await tx.getSetting(costsKey(uzumShopId));
    const all = parse(raw) ?? {};
    for (const [id, [purchasePrice, at]] of Object.entries(found)) noteCost(all, Number(id), { purchasePrice }, at);
    const next = JSON.stringify(all);
    if (next !== raw) await tx.setSetting(costsKey(uzumShopId), next);
  }, lockOf.uzumShop(uzumShopId));
}
