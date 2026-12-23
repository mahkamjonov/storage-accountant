// Yo'qolgan tovarlar hisobi: Uzum hujjatlarining butun tarixini (qabul qilingan, qaytgan, FBS) o'qib, hozirgi holat bilan
// solishtiradi. Uzun ish, Netlify vaqti esa cheklangan — shuning uchun sahifalab o'qiladi va holat sozlamalarda saqlanadi:
// keyingi chaqiruv to'xtagan joyidan davom etadi. Faqat o'qiydi: qoldiq va harakatlarga tegmaydi, yangi jadval kerak emas.
import {
  addSale,
  compensation,
  lostUnits,
  normalizeCode,
  splitLost,
  todayIso,
  type LostBalance,
  type LostClaim,
  type LostPrice,
  type PriceSums,
} from '../../../domain/index.ts';
import type { Repository } from '../../storage/repository.ts';
import { FBS_STATUSES, type RawProductCard, type UzumApi } from './client.ts';
import { invoiceInTransit, invoiceStatus, parseUzumDate } from './mapping.ts';

type Settings = Pick<Repository, 'getSetting' | 'setSetting'>;

/** Natija va sotuvchining belgilari — Uzum do'koni bo'yicha (kalit almashsa ham saqlanadi). */
const resultKey = (uzumShopId: number) => `uzum.lost.${uzumShopId}`;
const claimsKey = (uzumShopId: number) => `uzum.lostClaims.${uzumShopId}`;

const DAY = 86_400_000;
const PAGE = 50;
const ORDER_PAGE = 100;
const PRODUCT_PAGE = 100;
/** Kuniga bir marta yetarli: tovar yo'qolishi daqiqalab o'zgarmaydi. */
const RESCAN_MS = 20 * 3_600_000;
/** Bir kunda tugamagan o'qish eskirgan — boshidan. */
const STALE_MS = 24 * 3_600_000;
/** Qaytgan tovar Uzum omboriga shuncha kungacha yetib kelmagan bo'lishi mumkin. */
const RETURN_WAY_DAYS = 45;
const PRICE_DAYS = 90;
/** Oxirgi sotuv narxi uchun shuncha kun va shuncha sahifa orqaga qaraladi. */
const LAST_SALE_DAYS = 400;
const LAST_SALE_PAGES = 60;
const SHORT_DAYS = 365;

type Counts = Record<string, number>;

interface SkuSnapshot {
  skuId: number;
  shopId: number;
  code: string;
  active: number;
  sold: number;
  defected: number;
  price: number | null;
  commission: number | null;
}

interface StoredShort {
  id: number;
  number: string;
  shop: number;
  date: string;
  sent: number;
  accepted: number;
}

interface ScanState {
  v: 1;
  shops: string;
  startedAt: number;
  phase: 'invoices' | 'returns' | 'fbs' | 'orders';
  page: number;
  /** O'qilgan hujjatlar: o'qish paytida yangisi qo'shilib sahifalar siljisa, ikki marta sanalmasin. */
  seen: number[];
  accepted: Counts;
  returned: Counts;
  short: StoredShort[];
  fbsStatus: number;
  fbsIds: number[];
  fbsSold: Counts;
  /** Katalogdan olingan son va vaqti: buyurtmalar shu paytga nisbatan hisoblanadi. */
  skus: SkuSnapshot[];
  snapshotAt: number;
  ordersTo: number;
  way: Counts;
  prices: Record<string, PriceSums>;
}

export interface StoredLost {
  v: 1;
  at: string;
  skus: (LostBalance & { skuId: number; price: LostPrice | null })[];
  short: StoredShort[];
}

function parse<T>(raw: string | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function readLost(repo: Settings, uzumShopId: number): Promise<StoredLost | null> {
  const stored = parse<StoredLost | null>(await repo.getSetting(resultKey(uzumShopId)), null);
  return stored?.v === 1 ? stored : null;
}

export async function readClaims(repo: Settings, uzumShopId: number): Promise<Record<string, LostClaim>> {
  return parse(await repo.getSetting(claimsKey(uzumShopId)), {});
}

export async function saveClaims(repo: Settings, uzumShopId: number, claims: Record<string, LostClaim>): Promise<void> {
  const kept = Object.fromEntries(Object.entries(claims).filter(([, c]) => c.sent > 0 || c.done > 0));
  await repo.setSetting(claimsKey(uzumShopId), JSON.stringify(kept));
}

/** Kuniga bir marta; boshlangan o'qish tugaguncha davom etadi. */
export async function lostScanDue(repo: Settings, stateKey: string, shopIds: number[], now: Date): Promise<boolean> {
  if (await repo.getSetting(stateKey)) return true;
  for (const id of shopIds) {
    const stored = await readLost(repo, id);
    if (!stored || now.getTime() - Date.parse(stored.at) > RESCAN_MS) return true;
  }
  return false;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};
const add = (counts: Counts, key: number | string, n: number) => {
  if (n > 0) counts[String(key)] = (counts[String(key)] ?? 0) + n;
};
const skuKey = (shopId: number, code: string | null | undefined) => `${shopId}|${normalizeCode(code)}`;

function balanceOf(s: SkuSnapshot, state: ScanState): LostBalance {
  const id = String(s.skuId);
  return {
    accepted: state.accepted[id] ?? 0,
    sold: Math.max(0, s.sold - (state.fbsSold[id] ?? 0)),
    way: state.way[id] ?? 0,
    returned: state.returned[id] ?? 0,
    defected: s.defected,
    active: s.active,
  };
}

/** Hisobni davom ettiradi. true — tugadi va natija saqlandi; false — vaqt tugadi. */
export async function collectLost(
  repo: Repository,
  api: UzumApi,
  opts: { stateKey: string; shopIds: number[]; now: Date; deadline: number },
): Promise<boolean> {
  const { stateKey, shopIds } = opts;
  const now = opts.now.getTime();
  const shops = shopIds.join(',');
  const saved = parse<ScanState | null>(await repo.getSetting(stateKey), null);
  const state: ScanState =
    saved?.v === 1 && saved.shops === shops && now - saved.startedAt < STALE_MS
      ? saved
      : {
          v: 1, shops, startedAt: now, phase: 'invoices', page: 0, seen: [], accepted: {}, returned: {}, short: [],
          fbsStatus: 0, fbsIds: [], fbsSold: {}, skus: [], snapshotAt: 0, ordersTo: 0, way: {}, prices: {},
        };
  const mine = new Set(shopIds);
  const seen = new Set(state.seen);
  const fresh = (id: number) => !seen.has(id) && Boolean(seen.add(id));
  const next = (phase: ScanState['phase']) => {
    state.phase = phase;
    state.page = 0;
    seen.clear();
  };

  for (;;) {
    if (state.phase === 'invoices') {
      const invoices = await api.invoicesPage(state.page, PAGE);
      for (const inv of invoices) {
        if (!fresh(inv.id) || (typeof inv.shopId === 'number' && !mine.has(inv.shopId))) continue;
        const shop = inv.shopId ?? shopIds[0]!;
        const products = inv.productForInvoiceDto?.length ? inv.productForInvoiceDto : await api.invoiceProducts(shop, inv.id);
        for (const p of products) for (const s of p.skuForInvoiceDtoList ?? []) add(state.accepted, s.id, num(s.quantityAccepted));
        const sent = num(inv.totalToStock);
        const accepted = num(inv.totalAccepted);
        const date = parseUzumDate(inv.dateCreated);
        if (date && accepted > 0 && accepted < sent && !invoiceInTransit(inv) && !/CANCEL|REJECT/i.test(invoiceStatus(inv))) {
          state.short.push({ id: inv.id, number: String(inv.invoiceNumber ?? inv.id), shop, date, sent, accepted });
        }
      }
      if (invoices.length < PAGE) next('returns');
      else state.page += 1;
    } else if (state.phase === 'returns') {
      const returns = await api.returnsPage(state.page, PAGE);
      for (const ret of returns) {
        if (!fresh(ret.id) || /FBS/i.test(ret.type ?? '') || !/COMPLET|ASSEMB/i.test(ret.status ?? '')) continue;
        for (const item of ret.returnItems ?? []) if (item.skuId) add(state.returned, item.skuId, num(item.packedAmount) || num(item.amount));
      }
      if (returns.length < PAGE) next('fbs');
      else state.page += 1;
    } else if (state.phase === 'fbs') {
      const status = FBS_STATUSES[state.fbsStatus]!;
      const orders = await api.fbsOrdersPage({ shopIds, status, page: state.page, size: PAGE });
      for (const o of orders) {
        if (!fresh(o.id)) continue;
        state.fbsIds.push(o.id);
        if (status === 'COMPLETED') for (const x of o.orderItems ?? []) if (x.skuId) add(state.fbsSold, x.skuId, num(x.amount));
      }
      if (orders.length === PAGE) state.page += 1;
      else if (state.fbsStatus + 1 < FBS_STATUSES.length) {
        state.fbsStatus += 1;
        state.page = 0;
      } else {
        // Katalog va buyurtmalar bir paytga tegishli bo'lsin: avval katalog, keyin shu paytgacha bo'lgan buyurtmalar.
        // Katalogdan keyin tushgan buyurtma ham "yo'lda" deb olinadi — xato faqat kamaytirish tomonga bo'ladi.
        const before = Date.now();
        state.snapshotAt = now;
        state.skus = await readCatalog(api, shopIds);
        state.ordersTo = now + (Date.now() - before) + 60_000;
        next('orders');
      }
    } else {
      const from = state.snapshotAt - LAST_SALE_DAYS * DAY;
      const { orderItems } = await api.ordersPage({ shopIds, dateFrom: from, dateTo: state.ordersTo, page: state.page, size: ORDER_PAGE });
      const byCode = new Map<string, SkuSnapshot | null>();
      for (const s of state.skus) byCode.set(skuKey(s.shopId, s.code), byCode.has(skuKey(s.shopId, s.code)) ? null : s);
      const fbs = new Set(state.fbsIds);
      let oldest = Infinity;
      for (const o of orderItems) {
        const at = Number(o.date);
        if (Number.isFinite(at)) oldest = Math.min(oldest, at);
        if (fbs.has(o.orderId ?? o.id) || !fresh(o.id)) continue;
        const sku = o.shopId === undefined ? undefined : byCode.get(skuKey(o.shopId, o.skuTitle));
        if (!sku) continue;
        const amount = num(o.amount);
        const issuedAt = o.dateIssued ? Number(o.dateIssued) : null;
        // Berilmagan yoki son olingandan keyin berilgan: "sotilgan"da hali yo'q, ombordan esa chiqqan.
        if (o.status === 'PROCESSING' ? !issuedAt || issuedAt >= state.snapshotAt : issuedAt !== null && issuedAt >= state.snapshotAt) add(state.way, sku.skuId, amount);
        if (state.snapshotAt - at < RETURN_WAY_DAYS * DAY) add(state.way, sku.skuId, num(o.amountReturns));
        const price = Number(o.sellPrice);
        const commission = Number(o.commission);
        if (amount > 0 && price > 0 && o.commission != null && Number.isFinite(commission)) {
          const key = String(sku.skuId);
          state.prices[key] = addSale(state.prices[key], { at, units: amount, revenue: price * amount, commission }, state.snapshotAt);
        }
      }
      state.page += 1;
      // 90 kun o'qilgach, faqat yo'qolganlardan narxi topilmagani bo'lsa davom etamiz (oxirgi sotuv narxi kerak).
      const enough =
        oldest < state.snapshotAt - PRICE_DAYS * DAY &&
        (state.page >= LAST_SALE_PAGES || state.skus.every((s) => state.prices[String(s.skuId)] || s.sold === 0 || lostUnits(balanceOf(s, state)) === 0));
      if (orderItems.length < ORDER_PAGE || enough) {
        await finish(repo, state, shopIds, new Date(state.snapshotAt));
        await repo.setSetting(stateKey, null);
        return true;
      }
    }
    if (Date.now() >= opts.deadline) {
      state.seen = [...seen];
      await repo.setSetting(stateKey, JSON.stringify(state));
      return false;
    }
  }
}

async function readCatalog(api: UzumApi, shopIds: number[]): Promise<SkuSnapshot[]> {
  const skus = new Map<number, SkuSnapshot>();
  const positive = (v: unknown) => (v !== null && v !== undefined && Number(v) > 0 ? Number(v) : null);
  for (const shopId of shopIds) {
    for (let page = 0; page < 40; page++) {
      const { productList }: { productList: RawProductCard[] } = await api.productsPage(shopId, page, PRODUCT_PAGE);
      for (const card of productList) {
        for (const s of card.skuList ?? []) {
          if (typeof s.skuId !== 'number' || skus.has(s.skuId)) continue;
          // Uzum sotilgan sonni bermasa, hisoblab bo'lmaydi — hammasi yo'qolgan bo'lib chiqmasin.
          if (s.quantitySold === undefined || s.quantitySold === null) continue;
          skus.set(s.skuId, {
            skuId: s.skuId,
            shopId,
            code: s.skuFullTitle ?? s.skuTitle ?? '',
            active: num(s.quantityActive),
            sold: num(s.quantitySold),
            defected: num(s.quantityDefected),
            price: positive(s.price),
            commission: s.commission === null || s.commission === undefined || !Number.isFinite(Number(s.commission)) ? null : Number(s.commission),
          });
        }
      }
      if (productList.length < PRODUCT_PAGE) break;
    }
  }
  return [...skus.values()];
}

async function finish(repo: Repository, state: ScanState, shopIds: number[], at: Date): Promise<void> {
  const since = todayIso(new Date(at.getTime() - SHORT_DAYS * DAY));
  for (const shopId of shopIds) {
    const skus = state.skus
      .filter((s) => s.shopId === shopId)
      .map((s) => ({ skuId: s.skuId, ...balanceOf(s, state), price: compensation(state.prices[String(s.skuId)], s) }))
      .filter((s) => lostUnits(s) > 0);
    const short = state.short.filter((i) => i.shop === shopId && i.date >= since).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
    const result: StoredLost = { v: 1, at: at.toISOString(), skus, short };
    await repo.transaction(async (tx) => {
      await tx.setSetting(resultKey(shopId), JSON.stringify(result));
      // Uzum topib bergan bo'lsa, yo'qolgani kamayadi — belgilar ham shunga tushadi, keyingi yo'qolganini yashirmasin.
      const claims = await readClaims(tx, shopId);
      const known = new Set(state.skus.filter((s) => s.shopId === shopId).map((s) => String(s.skuId)));
      const lost = new Map(skus.map((s) => [String(s.skuId), lostUnits(s)]));
      for (const [id, claim] of Object.entries(claims)) {
        // Shu SKU bu safar o'qilmagan bo'lsa (Uzum to'liq javob bermagan), belgi o'zgarmaydi.
        if (!known.has(id) || !state.accepted[id]) continue;
        const { sent, done } = splitLost(lost.get(id) ?? 0, claim);
        claims[id] = { sent, done };
      }
      if (Object.keys(claims).length) await saveClaims(tx, shopId, claims);
    });
  }
}
