// Narx, tannarx va foyda — sof funksiyalar.
import type { Pricing, Variant } from './types.ts';

/** Narx uchun eng katta qiymat (so'm). */
export const MAX_PRICE = 1_000_000_000;

export function isValidPrice(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_PRICE;
}

/**
 * Bitta SKU narxlari. Qo'lda kiritilgani ustun; bo'lmasa — Uzumdagisi.
 * Foyda = narx − Uzum komissiyasi (ma'lum bo'lsa) − tannarx.
 */
export function pricingOf(
  v: Pick<Variant, 'costPrice' | 'salePrice'>,
  uzum: { price: number | null; purchasePrice: number | null; commission: number | null } | null,
): Pricing {
  const cost = v.costPrice ?? (uzum?.purchasePrice && uzum.purchasePrice > 0 ? uzum.purchasePrice : null);
  const uzumPrice = uzum?.price && uzum.price > 0 ? uzum.price : null;
  const price = v.salePrice ?? uzumPrice;
  const priceSource = v.salePrice !== null ? 'manual' : uzumPrice !== null ? 'uzum' : null;
  const commission = uzum?.commission !== null && uzum?.commission !== undefined && uzum.commission >= 0 && uzum.commission < 100 ? uzum.commission : null;
  const unitProfit = price !== null && cost !== null ? Math.round(price - (price * (commission ?? 0)) / 100 - cost) : null;
  return { cost, price, priceSource, commission, unitProfit };
}
