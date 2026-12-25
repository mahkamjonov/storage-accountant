// "Yo'qolgan tovarlar" hisoboti: saqlangan sonlar (integrations/uzum/lost.ts) + katalogdagi nom va rasm + sotuvchi belgilari.
import {
  lostUnits,
  splitLost,
  uzumThumbUrl,
  variantLabel,
  type LostClaim,
  type LostReport,
  type LostSku,
  type Shop,
  type ShortInvoice,
} from '../../domain/index.ts';
import { claimId, readClaims, readLost, saveClaims } from '../integrations/uzum/lost.ts';
import { parseCharacteristics } from '../integrations/uzum/mapping.ts';
import { lockOf, type Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';

type LinkedShop = Shop & { uzumShopId: number };
const linkedOf = (shops: Shop[]) => shops.filter((s): s is LinkedShop => s.uzumShopId !== null);

/** Faqat berilgan do'konlar bo'yicha (huquq — UserInventory'da tekshirilgan). */
export async function lostReport(repo: Repository, shops: Shop[]): Promise<LostReport> {
  const linked = linkedOf(shops);
  const [parts, catalog] = await Promise.all([
    Promise.all(linked.map(async (shop) => ({ shop, stored: await readLost(repo, shop.uzumShopId), claims: await readClaims(repo, shop.uzumShopId) }))),
    linked.length ? repo.listUzumSkus({ uzumShopIds: linked.map((s) => s.uzumShopId) }) : [],
  ]);
  const bySku = new Map(catalog.map((s) => [s.skuId, s]));
  const skus: LostSku[] = [];
  const short: ShortInvoice[] = [];
  let at: string | null = null;
  let missing = linked.length === 0;
  for (const { shop, stored, claims } of parts) {
    if (!stored) {
      missing = true;
      continue;
    }
    if (at === null || stored.at < at) at = stored.at;
    for (const row of stored.skus) {
      const sku = bySku.get(row.skuId);
      const lost = lostUnits(row);
      if (!sku || lost === 0) continue;
      const { sent, done } = splitLost(lost, claims[claimId(row.skuId, row.scheme)]);
      skus.push({
        ...row,
        shopId: shop.id,
        uzumProductId: sku.productId,
        productName: sku.productTitle || sku.skuTitle,
        label: variantLabel(parseCharacteristics(sku.characteristics)) || sku.skuTitle,
        code: sku.skuTitle,
        barcode: sku.barcode,
        image: uzumThumbUrl(sku.image),
        lost,
        claim: { sent, done },
      });
    }
    for (const { shop: _shop, ...i } of stored.short) short.push({ ...i, shopId: shop.id });
  }
  short.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  // Bitta do'kon hali hisoblanmagan bo'lsa, yarim javob "hammasi shu" deb ko'rinmasin.
  return { linked: linked.length > 0, at: missing ? null : at, skus: missing ? [] : skus, short: missing ? [] : short };
}

/** Da'vo yuborildi / hal bo'ldi belgisi: har bir SKU uchun yangi sonlar (bekor qilish — avvalgisini qayta yuborish). */
export async function setLostClaims(repo: Repository, shops: Shop[], input: unknown): Promise<void> {
  if (!Array.isArray(input) || input.length === 0 || input.length > 5000) throw new AppError(400, 'INVALID_CLAIMS', "Belgilar noto'g'ri yuborildi.");
  const count = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
  await repo.transaction(async (tx) => {
    const known = await Promise.all(
      linkedOf(shops).map(async (s) => ({
        id: s.uzumShopId,
        lost: new Map(((await readLost(tx, s.uzumShopId))?.skus ?? []).map((k) => [claimId(k.skuId, k.scheme), lostUnits(k)])),
        claims: await readClaims(tx, s.uzumShopId),
        changed: false,
      })),
    );
    for (const raw of input) {
      const { skuId, scheme, sent, done } = (raw && typeof raw === 'object' ? raw : {}) as { skuId?: unknown; scheme?: unknown; sent?: unknown; done?: unknown };
      const claim: LostClaim | null = count(sent) === null || count(done) === null ? null : { sent: sent as number, done: done as number };
      if (!claim) throw new AppError(400, 'INVALID_CLAIMS', "Belgilar noto'g'ri yuborildi.");
      const id = typeof skuId === 'number' ? claimId(skuId, scheme === 'fbs' ? 'fbs' : 'fbo') : '';
      const shop = known.find((k) => k.lost.has(id));
      if (!shop) throw new AppError(404, 'SKU_NOT_FOUND', "Bu SKU ro'yxatda yo'q. Sahifani yangilang.");
      const split = splitLost(shop.lost.get(id)!, claim);
      shop.claims[id] = { sent: split.sent, done: split.done };
      shop.changed = true;
    }
    for (const k of known) if (k.changed) await saveClaims(tx, k.id, k.claims);
  }, linkedOf(shops).map((s) => lockOf.uzumShop(s.uzumShopId)));
}
