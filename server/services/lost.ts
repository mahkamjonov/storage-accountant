// "Yo'qolgan tovarlar" hisoboti: saqlangan sonlar (integrations/uzum/lost.ts) + katalogdagi nom va rasm + sotuvchi belgilari.
import {
  isIsoDate,
  lostUnits,
  splitLost,
  todayIso,
  uzumThumbUrl,
  variantLabel,
  type LostReport,
  type LostSku,
  type Shop,
  type ShortInvoice,
} from '../../domain/index.ts';
import { claimId, readClaims, readLost, saveClaims, type StoredClaim } from '../integrations/uzum/lost.ts';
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
      const { price: own, ...claim } = claims[claimId(row.skuId, row.scheme)] ?? { sent: 0, done: 0 };
      const { sent, done } = splitLost(lost, claim);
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
        // Uzumning o'z narxi chiqsa, u ustun: sotuvchi yozgani faqat noma'lumining o'rniga.
        price: row.price ?? (own ? { unit: own, from: 'own' } : null),
        claim: { ...claim, sent, done },
      });
    }
    for (const { shop: _shop, ...i } of stored.short) short.push({ ...i, shopId: shop.id });
  }
  short.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  // Bitta do'kon hali hisoblanmagan bo'lsa, yarim javob "hammasi shu" deb ko'rinmasin.
  return { linked: linked.length > 0, at: missing ? null : at, skus: missing ? [] : skus, short: missing ? [] : short };
}

type RawItem = { skuId?: unknown; scheme?: unknown; [k: string]: unknown };
const invalid = () => new AppError(400, 'INVALID_CLAIMS', "Belgilar noto'g'ri yuborildi.");
const count = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw invalid();
  return v;
};

/** Ro'yxatdagi har bir SKU'ning saqlangan belgisini o'zgartiradi. Begona yoki ro'yxatda yo'q SKU — 404, hech narsa yozilmaydi. */
async function editClaims(repo: Repository, shops: Shop[], input: unknown, edit: (raw: RawItem, claim: StoredClaim, lost: number) => StoredClaim): Promise<void> {
  if (!Array.isArray(input) || input.length === 0 || input.length > 5000) throw invalid();
  await repo.transaction(async (tx) => {
    const known = await Promise.all(
      linkedOf(shops).map(async (s) => ({
        id: s.uzumShopId,
        lost: new Map(((await readLost(tx, s.uzumShopId))?.skus ?? []).map((k) => [claimId(k.skuId, k.scheme), lostUnits(k)])),
        claims: await readClaims(tx, s.uzumShopId),
        changed: false,
      })),
    );
    for (const item of input) {
      const raw: RawItem = item && typeof item === 'object' ? item : {};
      const id = typeof raw.skuId === 'number' ? claimId(raw.skuId, raw.scheme === 'fbs' ? 'fbs' : 'fbo') : '';
      const shop = known.find((k) => k.lost.has(id));
      const lost = shop?.lost.get(id) ?? 0;
      const next = edit(raw, shop?.claims[id] ?? { sent: 0, done: 0 }, lost);
      if (!shop) throw new AppError(404, 'SKU_NOT_FOUND', "Bu SKU ro'yxatda yo'q. Sahifani yangilang.");
      shop.claims[id] = next;
      shop.changed = true;
    }
    for (const k of known) if (k.changed) await saveClaims(tx, k.id, k.claims);
  }, linkedOf(shops).map((s) => lockOf.uzumShop(s.uzumShopId)));
}

/** Da'vo yuborildi / hal bo'ldi belgisi: har bir SKU uchun yangi holat to'liq yuboriladi (bekor qilish — avvalgisini qayta yuborish). */
export async function setLostClaims(repo: Repository, shops: Shop[], input: unknown): Promise<void> {
  const today = todayIso();
  await editClaims(repo, shops, input, (raw, { price }, lost) => {
    const { sent, done } = splitLost(lost, { sent: count(raw.sent), done: count(raw.done) });
    const { sentAt, file } = raw as { sentAt?: unknown; file?: { at?: unknown; units?: unknown } | null };
    if (sentAt !== undefined && (!isIsoDate(sentAt) || sentAt > today)) throw invalid();
    if (file && (typeof file.at !== 'string' || Number.isNaN(Date.parse(file.at)))) throw invalid();
    return {
      sent,
      done,
      ...(sentAt !== undefined && sent > 0 ? { sentAt } : {}),
      ...(file && count(file.units) > 0 ? { file: { at: new Date(file.at as string).toISOString(), units: file.units as number } } : {}),
      ...(price ? { price } : {}),
    };
  });
}

/** Ariza fayli yuklab olindi: ichidagi SKU va donalar eslab qolinadi, sahifa keyin "Yubordingizmi?" deb so'raydi. */
export async function noteLostFile(repo: Repository, shops: Shop[], input: unknown, now = new Date()): Promise<void> {
  const at = now.toISOString();
  await editClaims(repo, shops, input, (raw, claim) => ({ ...claim, file: { at, units: count(raw.units) } }));
}

/** Uzumda narxi yo'q SKU uchun sotuvchi yozgan summa (1 dona); null — o'chirish. */
export async function setLostPrices(repo: Repository, shops: Shop[], input: unknown): Promise<void> {
  await editClaims(repo, shops, input, (raw, { price: _old, ...claim }) => {
    if (raw.price === null) return claim;
    const price = count(raw.price);
    if (price === 0 || price > 999_999_999) throw new AppError(400, 'INVALID_PRICE', "Narx noldan katta bo'lishi kerak.");
    return { ...claim, price };
  });
}
