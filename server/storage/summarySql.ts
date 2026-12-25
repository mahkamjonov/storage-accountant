// Bazaning o'zida hisoblanadigan yig'indilar — SQLite va Postgres uchun bir xil SQL bo'laklari.
// Qoida domain/stock.ts dagi `movementEffect` bilan aynan bir xil bo'lishi shart: repository.test.ts ikkalasini solishtiradi.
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
