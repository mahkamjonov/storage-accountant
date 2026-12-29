// Bazaning o'zida hisoblanadigan yig'indilar — SQLite va Postgres uchun bir xil SQL bo'laklari.
// Qoida domain/stock.ts dagi `movementEffect` bilan aynan bir xil bo'lishi shart: repository.test.ts ikkalasini solishtiradi.
import type { OrderCount, TakenSale } from '../../domain/index.ts';

const Q = 'quantity';
const SIGNED = `CASE WHEN direction = 'decrease' THEN -${Q} ELSE ${Q} END`;

export const OWN_EFFECT = `CASE type
  WHEN 'received' THEN ${Q}
  WHEN 'to_uzum' THEN -${Q}
  WHEN 'sold' THEN CASE WHEN location = 'own' THEN -${Q} ELSE 0 END
  WHEN 'returned' THEN ${Q}
  WHEN 'written_off' THEN CASE WHEN location = 'uzum' THEN 0 ELSE -${Q} END
  WHEN 'adjustment' THEN CASE WHEN location = 'uzum' THEN 0 ELSE ${SIGNED} END
  ELSE 0 END`;

export const UZUM_EFFECT = `CASE type
  WHEN 'to_uzum' THEN ${Q}
  WHEN 'sold' THEN CASE WHEN location = 'own' THEN 0 ELSE -${Q} END
  WHEN 'returned' THEN CASE WHEN location = 'own' THEN 0 ELSE -${Q} END
  WHEN 'written_off' THEN CASE WHEN location = 'uzum' THEN -${Q} ELSE 0 END
  WHEN 'adjustment' THEN CASE WHEN location = 'uzum' THEN ${SIGNED} ELSE 0 END
  ELSE 0 END`;

export const SUMMARY_COLUMNS = `variant_id,
  SUM(CASE WHEN voided_at IS NULL THEN ${OWN_EFFECT} ELSE 0 END) AS own,
  SUM(CASE WHEN voided_at IS NULL THEN ${UZUM_EFFECT} ELSE 0 END) AS uzum,
  MIN(CASE WHEN voided_at IS NULL THEN date END) AS first_date,
  MAX(created_at) AS last_at`;

/** Sotuv qatorining hisob uchun kerakli ustunlari: matnlar faqat SKU'ga bog'lanmaganida. */
export const SALE_COLUMNS = `id, kind, uzum_shop_id, location, uzum_sku_id, quantity, date, status, reason, variant_id, movement_id,
  net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics, return_causes,
  CASE WHEN variant_id IS NULL THEN sku_title END AS sku_title,
  CASE WHEN variant_id IS NULL THEN seller_sku_code END AS seller_sku_code,
  CASE WHEN variant_id IS NULL THEN product_title END AS product_title`;

/**
 * Buyurtmalar soni. Avval bitta buyurtmaning SKU'lari yig'iladi (`order` — buyurtma raqami ifodasi), keyin holati aniqlanadi:
 * bir qismi qaytgan bo'lsa ham — qaytarish; hisobot soni hali yig'ilmagani — 'unknown'.
 */
export const orderCountSql = (order: string, where: string) => `SELECT uzum_shop_id, place, state, COUNT(*) AS n FROM (
  SELECT uzum_shop_id, ${order} AS order_id,
    CASE WHEN SUM(CASE WHEN scheme = 'DBS' THEN 1 ELSE 0 END) > 0 THEN 'DBS' WHEN SUM(CASE WHEN scheme = 'FBS' OR location = 'own' THEN 1 ELSE 0 END) > 0 THEN 'FBS' ELSE 'FBO' END AS place,
    CASE WHEN SUM(COALESCE(returned_quantity, 0)) > 0 THEN 'returned'
      WHEN SUM(CASE WHEN issued_quantity IS NULL AND quantity > 0 THEN 1 ELSE 0 END) > 0 THEN 'unknown'
      WHEN SUM(COALESCE(net_quantity, quantity)) > 0 THEN CASE WHEN SUM(COALESCE(issued_quantity, 0)) > 0 THEN 'bought' ELSE 'way' END
      ELSE 'cancelled' END AS state
  FROM uzum_events WHERE kind = 'sold' AND ${where} GROUP BY 1, 2) AS orders GROUP BY 1, 2, 3`;

export const toOrderCount = (r: Record<string, unknown>): OrderCount => ({
  uzumShopId: Number(r.uzum_shop_id),
  place: r.place as OrderCount['place'],
  state: r.state as OrderCount['state'],
  count: Number(r.n),
});

/** Xaridor olgan sotuvlar (Operatsiyalar ro'yxati). */
export const TAKEN = "kind = 'sold' AND net_quantity > 0 AND payout IS NOT NULL";
export const TAKEN_COLUMNS = 'uzum_shop_id, issued_on, product_title, sku_title, net_quantity, payout';
export const toTakenSale = (r: Record<string, unknown>): TakenSale => ({
  uzumShopId: Number(r.uzum_shop_id),
  date: String(r.issued_on),
  title: String(r.product_title ?? r.sku_title ?? ''),
  units: Number(r.net_quantity),
  amount: Number(r.payout),
});
