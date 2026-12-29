// Yo'qolgan tovarlar hisobi: Uzum hujjatlarining butun tarixini (qabul qilingan, qaytgan, FBS) o'qib, hozirgi holat bilan
// solishtiradi. Uzun ish, Netlify vaqti esa cheklangan — shuning uchun sahifalab o'qiladi va holat sozlamalarda saqlanadi:
// keyingi chaqiruv to'xtagan joyidan davom etadi. Faqat o'qiydi: qoldiq va harakatlarga tegmaydi, yangi jadval kerak emas.
import {
  addSale,
  compensation,
  lostSince,
  lostUnits,
  normalizeCode,
  refineSince,
  spreadSurplus,
  todayIso,
  type LostBalance,
  type LostClaim,
  type LostPrice,
  type LostScheme,
  type LostSince,
  type PriceSums,
} from '../../../domain/index.ts';
import { lockOf, type Repository } from '../../storage/repository.ts';
import { noteCost, noteInvoiceCosts, readUzumCosts, saveUzumCosts, type FoundCosts } from './costs.ts';
import { FBS_STATUSES, UzumApiError, type RawProductCard, type UzumApi } from './client.ts';
import { fbsOrderEvents, invoiceInTransit, invoiceStatus, parseUzumDate } from './mapping.ts';

type Settings = Pick<Repository, 'getSetting' | 'setSetting'>;

/** Natija va sotuvchining belgilari — Uzum do'koni bo'yicha (kalit almashsa ham saqlanadi). */
const resultKey = (uzumShopId: number) => `uzum.lost.${uzumShopId}`;
const claimsKey = (uzumShopId: number) => `uzum.lostClaims.${uzumShopId}`;
/** Belgi kaliti: FBO — SKU raqami (avvalgidek), FBS — alohida. */
export const claimId = (skuId: number, scheme: LostScheme) => (scheme === 'fbs' ? `fbs:${skuId}` : String(skuId));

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
/** Sotuvlar boshidan o'qiladi: qachon yo'qolgani va FBS ulushi shundan chiqadi. Juda katta do'konda — shuncha sahifagacha. */
const HISTORY_DAYS = 6 * 365;
const HISTORY_PAGES = 400;
/** Sahifalar siljiganda takror kelgan qatorni tanish uchun shuncha oxirgi raqam yetarli. */
const SEEN_KEEP = 500;
const SHORT_DAYS = 365;

type Counts = Record<string, number>;

interface SkuSnapshot {
  skuId: number;
  productId: number;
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
  v: 2;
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
  /** FBS: sotuv qatorlari bo'yicha; xaridor qaytargan, sotuvchiga berilgan va yaqinda qaytgan. */
  fbsOrders: Counts;
  fbsBack: Counts;
  fbsGiven: Counts;
  fbsWay: Counts;
  fbsDays: Record<string, string[]>;
  /** FBO: kunlik o'zgarish (qabul − sotuv − qaytarish) va birinchi qabul kuni. */
  net: Record<string, Record<string, number>>;
  first: Record<string, string>;
  oldest: string | null;
  /** Katalogdan olingan son va vaqti: buyurtmalar shu paytga nisbatan hisoblanadi. */
  skus: SkuSnapshot[];
  snapshotAt: number;
  ordersTo: number;
  way: Counts;
  prices: Record<string, PriceSums>;
  /** Hujjatlardagi tannarx (./costs.ts). */
  costs?: FoundCosts;
}

export interface StoredLost {
  v: 2;
  at: string;
  skus: (LostBalance & { skuId: number; scheme: LostScheme; since: LostSince; price: LostPrice | null })[];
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
  return stored?.v === 2 ? stored : null;
}

/** Saqlangan belgi. `price` — Uzumda narxi yo'q SKU uchun sotuvchi yozgani, 1 dona, so'm. */
export type StoredClaim = LostClaim & { price?: number };

export async function readClaims(repo: Settings, uzumShopId: number): Promise<Record<string, StoredClaim>> {
  return parse(await repo.getSetting(claimsKey(uzumShopId)), {});
}

export async function saveClaims(repo: Settings, uzumShopId: number, claims: Record<string, StoredClaim>): Promise<void> {
  const kept = Object.fromEntries(Object.entries(claims).filter(([, c]) => c.sent > 0 || c.done > 0 || c.file || c.price));
  await repo.setSetting(claimsKey(uzumShopId), JSON.stringify(kept));
}

/** Kuniga bir marta; boshlangan o'qish tugaguncha davom etadi. */
export async function lostScanDue(repo: Settings, stateKey: string, shopIds: number[], now: Date): Promise<boolean> {
  if (await repo.getSetting(stateKey)) return true;
  for (const id of shopIds) {
    const stored = await readLost(repo, id);
    if (!stored || now.getTime() - Date.parse(stored.at) > RESCAN_MS || !(await readUzumCosts(repo, id))) return true;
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
const addDay = (state: ScanState, id: number | string, day: string, n: number) => {
  if (!n) return;
  const days = (state.net[String(id)] ??= {});
  days[day] = (days[day] ?? 0) + n;
};
const skuKey = (shopId: number, code: string | null | undefined) => `${shopId}|${normalizeCode(code)}`;

function balanceOf(s: SkuSnapshot, state: ScanState): LostBalance {
  const id = String(s.skuId);
  return {
    accepted: state.accepted[id] ?? 0,
    // "Sotilgan" — Uzumning hamma sotuvi, yo'ldagilari ham ichida. FBS ulushi sotuv qatorlaridan (qisman qaytgani ham bor).
    sold: Math.max(0, s.sold - Math.max(state.fbsSold[id] ?? 0, state.fbsOrders[id] ?? 0)),
    way: state.way[id] ?? 0,
    returned: state.returned[id] ?? 0,
    defected: s.defected,
    active: s.active,
    mixed: 0,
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
    saved?.v === 2 && saved.shops === shops && now - saved.startedAt < STALE_MS
      ? saved
      : {
          v: 2, shops, startedAt: now, phase: 'invoices', page: 0, seen: [], accepted: {}, returned: {}, short: [],
          fbsStatus: 0, fbsIds: [], fbsSold: {}, fbsOrders: {}, fbsBack: {}, fbsGiven: {}, fbsWay: {}, fbsDays: {}, net: {}, first: {}, oldest: null, skus: [], snapshotAt: 0, ordersTo: 0, way: {}, prices: {},
        };
  const costs = (state.costs ??= {});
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
        const day = parseUzumDate(inv.dateAccepted) ?? parseUzumDate(inv.dateCreated) ?? todayIso(opts.now);
        noteInvoiceCosts(costs, inv, products);
        for (const p of products) {
          for (const s of p.skuForInvoiceDtoList ?? []) {
            const n = num(s.quantityAccepted);
            if (n === 0) continue;
            add(state.accepted, s.id, n);
            addDay(state, s.id, day, n);
            if (!state.first[s.id] || day < state.first[s.id]!) state.first[s.id] = day;
          }
        }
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
        if (!fresh(ret.id)) continue;
        const fbs = /FBS/i.test(ret.type ?? '');
        // FBS qaytarishi yig'ilayotgan bo'lsa ham topilgan: bekor qilinmaganining hammasi hisobga olinadi.
        if (fbs ? /CANCEL/i.test(ret.status ?? '') : !/COMPLET|ASSEMB/i.test(ret.status ?? '')) continue;
        const day = parseUzumDate(ret.completedDate) ?? parseUzumDate(ret.dateCreated) ?? todayIso(opts.now);
        for (const item of ret.returnItems ?? []) {
          if (!item.skuId) continue;
          if (fbs) add(state.fbsGiven, item.skuId, num(item.amount));
          else {
            const n = num(item.packedAmount) || num(item.amount);
            add(state.returned, item.skuId, n);
            addDay(state, item.skuId, day, -n);
          }
        }
      }
      if (returns.length < PAGE) next('fbs');
      else state.page += 1;
    } else if (state.phase === 'fbs') {
      const status = FBS_STATUSES[state.fbsStatus]!;
      const orders = await api.fbsOrdersPage({ shopIds, status, page: state.page, size: PAGE });
      // Butun FBS/DBS tarixi shu yerda o'qiladi: ulanishdan oldingi sotuvlarning turi (Mablag'lar, Buyurtmalar) ham shundan ma'lum bo'ladi.
      await repo.markSaleSchemes(orders.flatMap((o) => fbsOrderEvents(o).map((e) => ({ externalRef: e.externalRef, scheme: e.scheme! }))));
      for (const o of orders) {
        if (!fresh(o.id)) continue;
        state.fbsIds.push(o.id);
        if (status === 'COMPLETED') for (const x of o.orderItems ?? []) if (x.skuId) add(state.fbsSold, x.skuId, num(x.amount));
        // Uzumga topshirilgan, xaridor qaytargan: tovar sotuvchiga qaytib berilishi kerak. DBS'da uni sotuvchining o'zi olib yuradi.
        const back = status === 'RETURNED' && o.scheme !== 'DBS' && (o.deliveringDate || o.deliveredToDeliveryPointDate) ? parseUzumDate(o.returnDate) : null;
        if (back && (o.shopId === undefined || mine.has(o.shopId))) {
          const recent = back > todayIso(new Date(now - RETURN_WAY_DAYS * DAY));
          for (const x of o.orderItems ?? []) {
            const n = x.skuId ? num(x.amount) : 0;
            if (n === 0) continue;
            add(state.fbsBack, x.skuId!, n);
            if (recent) add(state.fbsWay, x.skuId!, n);
            (state.fbsDays[String(x.skuId)] ??= []).push(...Array<string>(n).fill(back));
          }
        }
      }
      if (orders.length === PAGE) state.page += 1;
      else if (state.fbsStatus + 1 < FBS_STATUSES.length) {
        state.fbsStatus += 1;
        state.page = 0;
      } else {
        // Katalog va buyurtmalar bir paytga tegishli bo'lsin: avval katalog, keyin shu paytgacha bo'lgan buyurtmalar.
        const before = Date.now();
        state.snapshotAt = now;
        state.skus = await readCatalog(api, shopIds);
        state.ordersTo = now + (Date.now() - before) + 60_000;
        next('orders');
      }
    } else {
      const from = state.snapshotAt - HISTORY_DAYS * DAY;
      const { orderItems } = await api.ordersPage({ shopIds, dateFrom: from, dateTo: state.ordersTo, page: state.page, size: ORDER_PAGE });
      const byCode = new Map<string, SkuSnapshot | null>();
      for (const s of state.skus) byCode.set(skuKey(s.shopId, s.code), byCode.has(skuKey(s.shopId, s.code)) ? null : s);
      const fbs = new Set(state.fbsIds);
      for (const o of orderItems) {
        const at = Number(o.date);
        const day = Number.isFinite(at) ? parseUzumDate(at) : null;
        if (!day || !fresh(o.id)) continue;
        if (!state.oldest || day < state.oldest) state.oldest = day;
        const sku = o.shopId === undefined ? undefined : byCode.get(skuKey(o.shopId, o.skuTitle));
        if (!sku) continue;
        noteCost(costs, sku.skuId, o, at);
        const amount = num(o.amount);
        // Narx FBO va FBS sotuvlaridan birga olinadi: bitta tovar, bitta narx.
        const price = Number(o.sellPrice);
        const commission = Number(o.commission);
        if (amount > 0 && price > 0 && o.commission != null && Number.isFinite(commission)) {
          const key = String(sku.skuId);
          state.prices[key] = addSale(state.prices[key], { at, units: amount, revenue: price * amount, commission }, state.snapshotAt);
        }
        if (fbs.has(o.orderId ?? o.id)) {
          // Katalogdan keyin tushgani "sotilgan"da hali bo'lmasligi mumkin — ayirilmaydi (xato faqat kamaytirish tomonga).
          if (at < state.snapshotAt) add(state.fbsOrders, sku.skuId, amount);
          continue;
        }
        addDay(state, sku.skuId, day, -amount);
        if (state.snapshotAt - at < RETURN_WAY_DAYS * DAY) add(state.way, sku.skuId, num(o.amountReturns));
      }
      state.page += 1;
      const cut = state.page >= HISTORY_PAGES;
      if (orderItems.length < ORDER_PAGE || cut) {
        await finish(repo, state, shopIds, new Date(state.snapshotAt), cut);
        await repo.setSetting(stateKey, null);
        return true;
      }
    }
    if (Date.now() >= opts.deadline) {
      state.seen = [...seen].slice(-SEEN_KEEP);
      await repo.setSetting(stateKey, JSON.stringify(state));
      return false;
    }
  }
}

async function readCatalog(api: UzumApi, shopIds: number[]): Promise<SkuSnapshot[]> {
  const skus = new Map<number, SkuSnapshot>();
  const positive = (v: unknown) => (v !== null && v !== undefined && Number(v) > 0 ? Number(v) : null);
  for (const shopId of shopIds) {
    for (let page = 0; page < 400; page++) {
      const { productList, totalProductsAmount }: { productList: RawProductCard[]; totalProductsAmount?: number } = await api.productsPage(shopId, page, PRODUCT_PAGE);
      // Uzum bor kartochkalarni bermadi: chala katalog bilan hisoblanmaydi, keyingi safar qayta uriniladi.
      if (productList.length === 0 && (totalProductsAmount ?? 0) > page * PRODUCT_PAGE) throw new UzumApiError(502, "Uzum katalogni to'liq bermadi.");
      for (const card of productList) {
        for (const s of card.skuList ?? []) {
          if (typeof s.skuId !== 'number' || skus.has(s.skuId)) continue;
          // Uzum sotilgan sonni bermasa, hisoblab bo'lmaydi — hammasi yo'qolgan bo'lib chiqmasin.
          if (s.quantitySold === undefined || s.quantitySold === null) continue;
          skus.set(s.skuId, {
            skuId: s.skuId,
            productId: card.productId,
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

async function finish(repo: Repository, state: ScanState, shopIds: number[], at: Date, cut: boolean): Promise<void> {
  const since = todayIso(new Date(at.getTime() - SHORT_DAYS * DAY));
  const today = todayIso(at);
  for (const shopId of shopIds) {
    const mine = state.skus.filter((s) => s.shopId === shopId);
    const priceOf = new Map(mine.map((s) => [s.skuId, compensation(state.prices[String(s.skuId)], s)]));
    const fbo = spreadSurplus(mine.map((s) => ({ skuId: s.skuId, productId: s.productId, ...balanceOf(s, state) })));
    const fbs = spreadSurplus(
      mine.map((s) => ({
        skuId: s.skuId, productId: s.productId, accepted: state.fbsBack[s.skuId] ?? 0, sold: 0, way: state.fbsWay[s.skuId] ?? 0,
        returned: state.fbsGiven[s.skuId] ?? 0, defected: 0, active: 0, mixed: 0,
      })),
    );
    const costs = Object.fromEntries(mine.flatMap((s) => (state.costs?.[s.skuId] ? [[s.skuId, state.costs[s.skuId]!]] : []))) as FoundCosts;
    await saveUzumCosts(repo, shopId, costs, true);
    const before = await readLost(repo, shopId);
    const row = (r: LostBalance & { skuId: number }, scheme: LostScheme) => {
      const lost = lostUnits(r);
      const { accepted, sold, way, returned, defected, active, mixed } = r;
      let since: LostSince;
      if (scheme === 'fbs') since = (state.fbsDays[r.skuId] ?? []).sort().slice(0, lost).map((d): [string, number] => [d, 1]);
      else {
        const first = state.first[r.skuId] ?? today;
        since = lostSince(lost, accepted - sold - returned, state.net[r.skuId] ?? {}, { today, first, ...(cut && state.oldest ? { horizon: state.oldest } : {}) });
      }
      const old = before?.skus.find((o) => o.skuId === r.skuId && o.scheme === scheme);
      // Avval shu SKU o'qilgan bo'lsa: o'shanda yo'q bo'lgan dona keyin yo'qolgan.
      if (old) since = refineSince(since, { at: todayIso(new Date(before!.at)), known: lostUnits(old) + old.way + old.mixed, since: old.since });
      return { skuId: r.skuId, scheme, accepted, sold, way, returned, defected, active, mixed, since, price: priceOf.get(r.skuId) ?? null };
    };
    const skus = [...fbo.filter((r) => lostUnits(r) > 0).map((r) => row(r, 'fbo')), ...fbs.filter((r) => lostUnits(r) > 0).map((r) => row(r, 'fbs'))];
    const short = state.short.filter((i) => i.shop === shopId && i.date >= since).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
    const result: StoredLost = { v: 2, at: at.toISOString(), skus, short };
    await repo.transaction(async (tx) => {
      await tx.setSetting(resultKey(shopId), JSON.stringify(result));
      // Uzum topib bergan bo'lsa, yo'qolgani kamayadi — belgilar ham shunga tushadi, keyingi yo'qolganini yashirmasin.
      // "Yo'lda" va "almashgan" ayirilmaydi: ular vaqtincha, aks holda hal bo'lgan tovar keyin yana "topilmagan" bo'lib chiqardi.
      const claims = await readClaims(tx, shopId);
      const missing = new Map([
        ...fbo.filter((r) => r.accepted > 0).map((r) => [claimId(r.skuId, 'fbo'), lostUnits(r) + r.way + r.mixed] as const),
        ...fbs.filter((r) => r.accepted > 0).map((r) => [claimId(r.skuId, 'fbs'), lostUnits(r) + r.way + r.mixed] as const),
      ]);
      for (const [id, claim] of Object.entries(claims)) {
        // Shu SKU bu safar o'qilmagan bo'lsa (Uzum to'liq javob bermagan), belgi o'zgarmaydi.
        const most = missing.get(id);
        if (most === undefined) continue;
        const done = Math.min(most, claim.done);
        claims[id] = { ...claim, done, sent: Math.min(most - done, claim.sent) };
      }
      if (Object.keys(claims).length) await saveClaims(tx, shopId, claims);
    }, lockOf.uzumShop(shopId));
  }
}
