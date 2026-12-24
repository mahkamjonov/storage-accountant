// Uzum bilan sinxronlash: Uzumdagi hujjatlar (nakladnoylar, qaytarishlar, sotuvlar, FBS buyurtmalar) avtomatik harakatga aylanadi.
// Har bir hujjat qatori bitta "hodisa" (UzumEvent) — takrorlanmas kalit bilan, shuning uchun ikki marta yozilmaydi.
// Har bir Uzum do'koni ilovada alohida do'kon: kartochkalar, artikullar va qoldiq aralashmaydi.
// Qoldiq qoidalari bu yerda ham amal qiladi: yozib bo'lmasa, hodisa "kutilmoqda" bo'lib turadi va sababi saqlanadi.
//
// Har bir foydalanuvchi o'z Uzum API kalitini ulaydi (shifrlangan holda saqlanadi). Kalit ochadigan Uzum do'konlari
// ilovada do'kon bo'ladi va foydalanuvchi ularga a'zo bo'ladi. Ikki kishining kaliti bir do'konni ochsa — ikkalasi a'zo,
// ma'lumot bitta. Yangilash har bir kalit uchun alohida bosqichma-bosqich ketadi (sozlamalari `uzum.k.<kalit id>.*`).
import {
  applyEffect,
  checkVoid,
  computeStock,
  computeStockByVariant,
  countBaseline,
  includedInCount,
  isIncludedInCount,
  INCLUDED_IN_COUNT_REASON,
  PAST_SALE_REASON,
  RECONCILE_LABEL,
  formatRuleError,
  movementEffect,
  normalizeCode,
  previewMovement,
  todayIso,
  variantLabel,
  type RuleError,
  type Shop,
  type Stock,
  type UzumEvent,
  type UzumEventDraft,
  type UzumEventStatus,
  type UzumExpense,
  type UzumSku,
  type UzumStatus,
  type Variant,
  UZUM_KEY_TEXT,
} from '../../../domain/index.ts';
import type { SecretBox } from '../../auth/secretBox.ts';
import { AppError, expensesFromKey, type InventoryService } from '../../services/inventory.ts';
import type { Repository, StoredUzumKey, UzumEventFilter, UzumEventInput } from '../../storage/repository.ts';
import { collectPast, type PastProgress } from './past.ts';
import { PAST_START } from '../../services/past.ts';
import { OPEN_INVOICES_KEY, readOpenInvoices, transitBySku } from './transit.ts';
import { collectLost, lostScanDue } from './lost.ts';
import { FBS_STATUSES, UzumApiError, type RawFbsOrder, type RawInvoice, type RawInvoiceProduct, type RawShop, type UzumApi } from './client.ts';
import {
  candidateCodes,
  fbsOrderEvents,
  financeFbsEvents,
  financeOrderEvents,
  invoiceEvents,
  invoiceInTransit,
  invoiceSkuQuantities,
  invoiceStatus,
  mapCatalog,
  mapExpense,
  parseCharacteristics,
  parseUzumDate,
  returnEvents,
} from './mapping.ts';

/** Har bir Uzum kaliti uchun alohida sozlamalar. */
export function keySettings(keyId: string) {
  const p = `uzum.k.${keyId}.`;
  return {
    /** Shu sanadan boshlab hujjatlar hisobga olinadi. */
    syncFrom: `${p}syncFrom`,
    lastSyncAt: `${p}lastSyncAt`,
    lastError: `${p}lastError`,
    /** Keyingi bajariladigan bosqich (bosqichli yangilash uchun). */
    stage: `${p}stage`,
    /** Yangilash qulfi: shu vaqtgacha (ms) shu kalit bilan boshqa yangilash boshlanmaydi. */
    lock: `${p}lockUntil`,
    fbsOrderIds: `${p}fbsOrderIds`,
    /** Shulardan qaytarilganlari: qolgan soni sotuvlar ro'yxatidan olinadi. */
    fbsReturnedIds: `${p}fbsReturnedIds`,
    /** Qaytarishlar ro'yxatini shu sahifadan o'qish (eskidan yangiga tartiblangan). */
    returnsFrom: `${p}returnsFrom`,
    /** Oxirgi yangilashda Uzum qaytargan do'konlar (keyingi bosqichlar shu ro'yxat bilan ishlaydi). */
    shopIds: `${p}shopIds`,
    /** Ixtiyoriy: faqat shu Uzum do'konlari (eski UZUM_SHOP_IDS sozlamasidan). */
    shopFilter: `${p}shopFilter`,
    /** Oldingi tenglashtirishda Uzum bilan farq chiqqan SKU'lar: { skuId: farq }. */
    reconcile: `${p}reconcile`,
    /** Eski sotuvlarga hisobot ma'lumotini bir marta to'ldirish: HISTORY_DONE yoki { v, to, page }. */
    salesHistory: `${p}salesHistory`,
    /** Uzum xarajatlarini birinchi marta (boshlang'ich sanadan) yig'ish: { from, to, page, shops }. */
    expenses: `${p}expenses`,
    /** Ulanishdan oldingi sotuvlar: yarim qolgan o'qish (past.ts). */
    past: `${p}past`,
    /** Yo'qolgan tovarlar hisobi: yarim qolgan o'qish (lost.ts). */
    lost: `${p}lost`,
  };
}
export type KeySettings = ReturnType<typeof keySettings>;

/** Bitta kalitli davrdagi sozlamalar — ko'p foydalanuvchiga o'tishda egasining kalitiga ko'chiriladi. */
export const LEGACY_SETTINGS: Partial<Record<keyof KeySettings, string>> = {
  syncFrom: 'uzum.syncFrom',
  lastSyncAt: 'uzum.lastSyncAt',
  stage: 'uzum.stage',
  fbsOrderIds: 'uzum.fbsOrderIds',
  returnsFrom: 'uzum.returnsFrom',
  shopIds: 'uzum.shopIds',
};

/** Barcha kalitlar uchun umumiy: Uzum hujjatlari id'lari global, shuning uchun bir hujjat bir marta o'qiladi. */
const GLOBAL = {
  fingerprint: (kind: string, id: number) => `uzum.fp.${kind}.${id}`,
  /** Uzum hali qabul qilmagan nakladnoylar: { invoiceId: { skuId: son } } — "Yetkazishda" shundan hisoblanadi. */
  openInvoices: OPEN_INVOICES_KEY,
  /** Rejali yangilash qaysi kalitdan davom etadi. */
  cursor: 'uzum.cursor',
  /** Uzumdagi son ilovadagiga teng chiqqan oxirgi kun: { variantId: 'YYYY-MM-DD' }. */
  verified: 'uzum.verified',
};

async function readVerified(repo: Pick<Repository, 'getSetting'>): Promise<Record<string, string>> {
  try {
    const parsed: unknown = JSON.parse((await repo.getSetting(GLOBAL.verified)) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Bitta kalit bilan yangilash konteksti. */
interface KeyRun {
  keyId: string;
  userId: string;
  api: UzumApi;
  s: KeySettings;
  /** Shu vaqtdan (ms) keyin yangi uzun ish boshlanmaydi. */
  deadline: number;
}

/** Yangilash bosqichlari tartibi. */
const STAGES = ['shops', 'catalog', 'invoices', 'returns', 'fbs', 'orders', 'reprocess', 'reconcile', 'history', 'past', 'expenses', 'lost'] as const;
type Stage = (typeof STAGES)[number];

const PAGE_LIMIT = 40;
const DOC_PAGE_SIZE = 50;
const PRODUCT_PAGE_SIZE = 100;
/** Sotuvlar shuncha kun orqaga qayta tekshiriladi (bekor qilish/qaytarish keyinroq bo'lishi mumkin). */
const ORDER_WINDOW_DAYS = 45;
/** FBS ro'yxati sotuvlarnikidan shuncha kun oldindan o'qiladi: chegaradagi buyurtma FBO deb olinmasin. */
const FBS_MARGIN_MS = 3 * 86_400_000;
/** Eski sotuvlar tarixi bir yangilashda shuncha sahifadan o'qiladi (Netlify vaqti cheklangan). */
const HISTORY_PAGES = 3;
/** 2 — komissiya va yetkazish alohida qo'shilgandan keyin tarix yana bir marta o'qiladi (oldingi belgi — 'done'). */
const HISTORY_VERSION = 2;
const HISTORY_DONE = 'done2';
const EXPENSE_PAGE_SIZE = 200;

export interface SyncReport {
  startedAt: string;
  finishedAt: string;
  catalogSkus: number;
  linked: number;
  documents: number;
  changes: Record<UzumEventStatus, number>;
  /** To'liq aylana tugadimi (vaqt cheklovi bo'lsa, bir necha chaqiruvda tugaydi). */
  done: boolean;
  /** Uzumdan avtomatik qo'shilgan SKU'lar soni. */
  imported: number;
  /** Uzumdagi songa tenglashtirilgan SKU'lar soni. */
  reconciled: number;
}

export interface SyncAllReport {
  /** Ishlaydigan kalitlar soni. */
  keys: number;
  /** Shu chaqiruvda aylanasi tugagan kalitlar. */
  synced: number;
  errors: number;
  /** Hamma kalitlar aylanib chiqildimi (aks holda keyingi chaqiruv davom ettiradi). */
  done: boolean;
}

export interface UzumSyncOptions {
  /** Kalit bo'yicha Uzum API mijozi. Berilmasa — integratsiya o'chiq. */
  apiFor?: ((apiKey: string) => UzumApi) | null;
  /** Kalitlarni shifrlash. Berilmasa — integratsiya o'chiq. */
  box?: SecretBox | null;
  now?: () => Date;
}

/** Uzum holati: foydalanuvchi kaliti va tanlangan do'kon bo'yicha. */
export type UzumUserStatus = UzumStatus & { shopLinked: boolean };

interface Catalog {
  byId: Map<number, UzumSku>;
  /** "<uzum do'kon>|<kod>" → SKU */
  byCode: Map<string, UzumSku>;
  /** Uzum do'koni → ilovadagi do'kon */
  shops: Map<number, Shop>;
}

const codeKey = (uzumShopId: number, code: string | null | undefined) => `${uzumShopId}|${normalizeCode(code)}`;

function buildCatalog(skus: UzumSku[], shops: Shop[]): Catalog {
  const byId = new Map<number, UzumSku>();
  const byCode = new Map<string, UzumSku | null>();
  for (const s of skus) {
    byId.set(s.skuId, s);
    for (const c of candidateCodes(s)) {
      const key = codeKey(s.shopId, c);
      const prev = byCode.get(key);
      byCode.set(key, prev === undefined || prev?.skuId === s.skuId ? s : null); // takror bo'lsa — noaniq
    }
  }
  return {
    byId,
    byCode: new Map([...byCode].filter((e): e is [string, UzumSku] => e[1] !== null)),
    shops: new Map(shops.filter((s) => s.uzumShopId !== null).map((s) => [s.uzumShopId!, s])),
  };
}

/** Hodisa qaysi Uzum SKU'siga tegishli (katalog bo'yicha). */
function catalogSku(d: Pick<UzumEventDraft, 'uzumSkuId' | 'uzumShopId' | 'sellerSkuCode' | 'skuTitle'>, catalog: Catalog): UzumSku | undefined {
  if (d.uzumSkuId !== null) {
    const byId = catalog.byId.get(d.uzumSkuId);
    if (byId) return byId;
  }
  if (d.uzumShopId === null) return undefined;
  for (const code of [d.sellerSkuCode, d.skuTitle]) {
    if (!code) continue;
    const sku = catalog.byCode.get(codeKey(d.uzumShopId, code));
    if (sku) return sku;
  }
  return undefined;
}

function emptyCounts(): Record<UzumEventStatus, number> {
  return { applied: 0, pending: 0, unmatched: 0, cancelled: 0, ignored: 0 };
}

function eventToDraft(e: UzumEvent): UzumEventDraft {
  return {
    externalRef: e.externalRef,
    kind: e.kind,
    uzumShopId: e.uzumShopId,
    location: e.location,
    uzumSkuId: e.uzumSkuId,
    skuTitle: e.skuTitle,
    sellerSkuCode: e.sellerSkuCode,
    productTitle: e.productTitle,
    quantity: e.quantity,
    date: e.date,
    label: e.label,
    // Bekor qilinishi kutilayotgan hodisa 0 son bilan saqlanadi.
    cancelled: e.quantity === 0,
    sale: e.sale,
  };
}

/** Yozib bo'lmagan hodisa uchun sotuvchiga tushunarli sabab va nima qilish kerakligi. */
function pendingReason(d: UzumEventDraft, error: RuleError, before: Stock): string {
  if (error.code !== 'NOT_ENOUGH') return formatRuleError(error);
  const fix = `Tovar omborga kelgan bo'lsa, "Omborga qo'shish"da kiriting — shundan keyin bu avtomatik yoziladi.`;
  if (d.kind === 'to_uzum') return `Uzumga ${d.quantity} ta jo'natilgan, lekin ilovada omboringizda ${before.own} ta. ${fix}`;
  if (d.kind === 'sold' && d.location === 'own') {
    return `FBS buyurtma: omboringizdan ${d.quantity} ta jo'natiladi, lekin ilovada omboringizda ${before.own} ta. ${fix}`;
  }
  const what = d.kind === 'sold' ? 'sotilgan' : 'qaytarilgan';
  return (
    `Uzumda ${d.quantity} ta ${what}, lekin ilovada Uzumda ${before.uzum} ta ko'rinadi. ` +
    `Keyingi yangilashda Uzumdagi son bilan tenglashtiriladi.`
  );
}

export class UzumSyncService {
  /** Hozir yangilanayotgan kalitlar. */
  private running = new Set<string>();

  constructor(
    private readonly repo: Repository,
    private readonly inventory: InventoryService,
    private readonly opts: UzumSyncOptions = {},
  ) {
    // Sotuvchi qoldiqni to'g'irlasa — shu variant bo'yicha kutilayotgan hodisalarni darhol qayta urinamiz.
    inventory.onStockChanged((variantIds) => this.retryPending(variantIds));
  }

  /** Serverda Uzum integratsiyasi yoqilganmi (kalitlarni saqlash va ishlatish mumkinmi). */
  get configured(): boolean {
    return Boolean(this.opts.apiFor && this.opts.box);
  }

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  /** Foydalanuvchining ishlayotgan kaliti ochadigan Uzum do'konlari (kalit yo'q yoki rad etilgan bo'lsa — bo'sh). */
  async ownedShopIds(userId: string): Promise<number[]> {
    const key = await this.repo.getUzumKey(userId);
    if (!key || key.invalidAt) return [];
    return JSON.parse((await this.repo.getSetting(keySettings(key.id).shopIds)) ?? '[]') as number[];
  }

  private requireConfigured(): { apiFor: (apiKey: string) => UzumApi; box: SecretBox } {
    if (!this.opts.apiFor || !this.opts.box) {
      throw new AppError(503, 'UZUM_NOT_CONFIGURED', 'Uzum integratsiyasi serverda sozlanmagan (ENCRYPTION_KEY).');
    }
    return { apiFor: this.opts.apiFor, box: this.opts.box };
  }

  // ---------- Holat ----------

  /** Foydalanuvchining Uzum holati (kaliti bo'yicha) va tanlangan do'kon hodisalari soni. */
  async status(userId: string, shop?: Shop | null): Promise<UzumUserStatus> {
    const counts = emptyCounts();
    if (shop?.uzumShopId != null) Object.assign(counts, await this.repo.countUzumEvents(shop.uzumShopId));
    const key = await this.repo.getUzumKey(userId);
    const get = async (name: keyof KeySettings) => (key ? this.repo.getSetting(keySettings(key.id)[name]) : null);
    return {
      available: this.configured,
      configured: key !== null,
      invalid: key?.invalidAt != null,
      shopIds: JSON.parse((await get('shopIds')) ?? '[]') as number[],
      shopLinked: shop ? shop.uzumShopId !== null : false,
      syncFrom: await get('syncFrom'),
      lastSyncAt: await get('lastSyncAt'),
      lastError: await get('lastError'),
      running: key ? this.running.has(key.id) : false,
      counts,
    };
  }

  async setSyncFrom(userId: string, date: string): Promise<void> {
    const key = await this.requireKey(userId);
    await this.repo.setSetting(keySettings(key.id).syncFrom, date);
  }

  // ---------- Kalitni ulash va uzish ----------

  private async requireKey(userId: string): Promise<StoredUzumKey> {
    const key = await this.repo.getUzumKey(userId);
    if (!key) throw new AppError(409, 'UZUM_NOT_CONNECTED', UZUM_KEY_TEXT.notConnected);
    return key;
  }

  /**
   * Foydalanuvchining Uzum kaliti: Uzum'dan do'konlarini o'qib tekshiradi, shifrlab saqlaydi va foydalanuvchini shu
   * do'konlarga a'zo qiladi. Oldingi kaliti bo'lsa — almashtiriladi. Kalit hech qayerga yozilmaydi va qaytarilmaydi.
   */
  async connect(userId: string, apiKey: unknown): Promise<{ shops: Shop[] }> {
    const { apiFor, box } = this.requireConfigured();
    if (typeof apiKey !== 'string' || apiKey.trim() === '') throw new AppError(400, 'KEY_REQUIRED', UZUM_KEY_TEXT.keyRequired);
    const plain = apiKey.trim();
    if (plain.length > 1000) throw new AppError(400, 'KEY_TOO_LONG', UZUM_KEY_TEXT.keyTooLong);

    let uzumShops: RawShop[];
    try {
      uzumShops = await apiFor(plain).shops();
    } catch (err) {
      if (err instanceof UzumApiError && (err.status === 401 || err.status === 403)) throw new AppError(400, 'KEY_REJECTED', UZUM_KEY_TEXT.keyRejected);
      if (err instanceof UzumApiError) throw new AppError(502, 'UZUM_UNAVAILABLE', err.message);
      throw err;
    }
    if (uzumShops.length === 0) throw new AppError(400, 'NO_SHOPS', UZUM_KEY_TEXT.noShops);

    const previous = await this.repo.getUzumKey(userId);
    const previousSyncFrom = previous ? await this.repo.getSetting(keySettings(previous.id).syncFrom) : null;
    const stored = await this.repo.transaction(async (tx) => {
      const saved = await tx.saveUzumKey(userId, box.seal(plain, userId));
      await this.linkShops(tx, userId, uzumShops);
      return saved;
    });
    if (previous) await this.clearKeySettings(previous.id);
    const s = keySettings(stored.id);
    // Kalit almashtirilsa, hisob boshlangan sana saqlanadi (oradagi hujjatlar yo'qolmasin).
    if (previousSyncFrom) await this.repo.setSetting(s.syncFrom, previousSyncFrom);
    await this.repo.setSetting(s.shopIds, JSON.stringify(uzumShops.map((u) => u.id)));
    const ids = new Set(uzumShops.map((u) => u.id));
    return { shops: (await this.repo.listShops({ userId })).filter((x) => x.uzumShopId !== null && ids.has(x.uzumShopId)) };
  }

  /** Kalitni o'chiradi va Uzum orqali olingan a'zoliklarni bekor qiladi. Ma'lumotlar o'chmaydi. */
  async disconnect(userId: string): Promise<void> {
    const key = await this.repo.getUzumKey(userId);
    await this.repo.transaction(async (tx) => {
      await tx.deleteUzumKey(userId);
      await this.dropUzumMemberships(tx, userId, new Set());
    });
    if (key) await this.clearKeySettings(key.id);
  }

  /** Uzum do'konlarini ilovadagi do'konlarga bog'laydi (yo'q bo'lsa — ochadi) va foydalanuvchini a'zo qiladi. */
  private async linkShops(tx: Repository, userId: string, uzumShops: RawShop[]): Promise<void> {
    for (const u of uzumShops) {
      const name = u.name?.trim() || `Do'kon ${u.id}`;
      let shop = await tx.findShopByUzumId(u.id);
      if (!shop) shop = await tx.createShop({ name, uzumShopId: u.id });
      else if (shop.name !== name) await tx.updateShop(shop.id, { name });
      await tx.addShopMember({ shopId: shop.id, userId, source: 'uzum' });
    }
    await this.dropUzumMemberships(tx, userId, new Set(uzumShops.map((u) => u.id)));
  }

  /** Kalit endi ochmaydigan Uzum do'konlaridan a'zolikni olib tashlaydi ('owner' a'zolikka tegmaydi). */
  private async dropUzumMemberships(tx: Repository, userId: string, keep: Set<number>): Promise<void> {
    for (const m of await tx.listMemberships(userId)) {
      if (m.source !== 'uzum') continue;
      const shop = await tx.getShop(m.shopId);
      if (!shop || shop.uzumShopId === null || !keep.has(shop.uzumShopId)) await tx.removeShopMember(m.shopId, userId);
    }
  }

  private async clearKeySettings(keyId: string): Promise<void> {
    for (const name of Object.values(keySettings(keyId))) await this.repo.setSetting(name, null);
  }

  // ---------- To'liq sinxronlash (bosqichma-bosqich) ----------

  /** Foydalanuvchining kaliti bilan yangilash ("Hozir yangilash" tugmasi). */
  async sync(userId: string, opts: { budgetMs?: number } = {}): Promise<SyncReport> {
    this.requireConfigured();
    const key = await this.requireKey(userId);
    if (key.invalidAt) throw new AppError(409, 'UZUM_KEY_INVALID', UZUM_KEY_TEXT.invalid);
    return this.syncKey(key, opts);
  }

  /**
   * Barcha ishlaydigan kalitlar bilan navbatma-navbat yangilash (rejali funksiya). Vaqt tugasa, keyingi chaqiruv
   * to'xtagan kalitdan (va uning to'xtagan bosqichidan) davom etadi. Bitta kalitdagi xato boshqalarini to'xtatmaydi.
   */
  async syncAll(opts: { budgetMs?: number } = {}): Promise<SyncAllReport> {
    const report: SyncAllReport = { keys: 0, synced: 0, errors: 0, done: true };
    if (!this.configured) return report;
    const keys = (await this.repo.listUzumKeys()).filter((k) => !k.invalidAt);
    report.keys = keys.length;
    if (keys.length === 0) return report;
    const budget = opts.budgetMs ?? Infinity;
    const started = Date.now();
    const cursor = await this.repo.getSetting(GLOBAL.cursor);
    const first = Math.max(0, keys.findIndex((k) => k.id === cursor));
    let next = first;
    for (let n = 0; n < keys.length; n++) {
      const i = (first + n) % keys.length;
      const elapsed = Date.now() - started;
      if (n > 0 && elapsed >= budget * 0.6) {
        next = i;
        report.done = false;
        break;
      }
      const key = keys[i]!;
      next = (i + 1) % keys.length;
      try {
        const r = await this.syncKey(key, { budgetMs: budget - elapsed });
        if (!r.done) {
          next = i; // shu kalit keyingi safar to'xtagan bosqichidan davom etadi
          report.done = false;
          break;
        }
        report.synced += 1;
      } catch (err) {
        report.errors += 1;
        console.error(`Uzum (kalit ${key.id.slice(0, 8)}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await this.repo.setSetting(GLOBAL.cursor, keys[next]!.id);
    return report;
  }

  /**
   * Bitta kalit bilan yangilash. `budgetMs` — shu chaqiruv uchun vaqt: Netlify funksiyalari vaqt bilan cheklangan,
   * shuning uchun yangilash bosqichlarga bo'lingan. Vaqt tugasa — to'xtaydi, keyingi chaqiruv to'xtagan bosqichdan
   * davom etadi. `done: true` — to'liq aylana tugadi. Lokal serverda vaqt cheklovi yo'q — hammasi bir martada.
   */
  private async syncKey(key: StoredUzumKey, opts: { budgetMs?: number } = {}): Promise<SyncReport> {
    const { apiFor, box } = this.requireConfigured();
    const s = keySettings(key.id);
    let plain: string;
    try {
      plain = box.open(key.secret, key.userId);
    } catch {
      await this.repo.setSetting(s.lastError, UZUM_KEY_TEXT.keyUnreadable);
      throw new AppError(409, 'UZUM_KEY_UNREADABLE', UZUM_KEY_TEXT.keyUnreadable);
    }
    const budget = opts.budgetMs ?? Infinity;
    const started = Date.now();
    const run: KeyRun = { keyId: key.id, userId: key.userId, api: apiFor(plain), s, deadline: started + budget * 0.7 };
    await this.acquireLock(run, budget);
    this.running.add(key.id);
    const startedAt = this.now().toISOString();
    const report: SyncReport = { startedAt, finishedAt: startedAt, catalogSkus: 0, linked: 0, documents: 0, changes: emptyCounts(), done: false, imported: 0, reconciled: 0 };
    try {
      let stage = Number((await this.repo.getSetting(s.stage)) ?? 0) || 0;
      if (stage >= STAGES.length) stage = 0;
      let ran = 0;
      while (stage < STAGES.length) {
        // Har chaqiruvda kamida bitta bosqich; keyingisi faqat vaqt yetarli bo'lsa.
        if (ran > 0 && Date.now() - started >= budget * 0.6) break;
        await this.runStage(run, STAGES[stage]!, report);
        stage += 1;
        ran += 1;
        await this.repo.setSetting(s.stage, String(stage));
      }
      report.finishedAt = this.now().toISOString();
      if (stage >= STAGES.length) {
        report.done = true;
        await this.repo.setSetting(s.stage, '0');
        await this.repo.setSetting(s.lastSyncAt, report.finishedAt);
      }
      await this.repo.setSetting(s.lastError, null);
      return report;
    } catch (err) {
      const message = err instanceof UzumApiError || err instanceof AppError ? err.message : `Kutilmagan xato: ${String(err)}`;
      await this.repo.setSetting(s.lastError, message);
      throw err instanceof AppError ? err : new AppError(502, 'UZUM_SYNC_FAILED', message);
    } finally {
      this.running.delete(key.id);
      await this.repo.setSetting(s.lock, null);
    }
  }

  /** Bitta kalit bilan bir vaqtda faqat bitta yangilash (bir nechta server nusxasi bo'lsa ham). Qulf muddati o'tsa — bo'shaydi. */
  private async acquireLock(run: KeyRun, budget: number): Promise<void> {
    const ttl = Number.isFinite(budget) ? budget + 60_000 : 30 * 60_000;
    await this.repo.transaction(async (tx) => {
      const until = Number((await tx.getSetting(run.s.lock)) ?? 0);
      if (this.running.has(run.keyId) || until > Date.now()) {
        throw new AppError(409, 'SYNC_RUNNING', 'Yangilash allaqachon ketyapti. Bir ozdan keyin qarang.');
      }
      await tx.setSetting(run.s.lock, String(Date.now() + ttl));
    });
  }

  /** Uzum kalitni rad etdi: kalit ishlamaydi deb belgilanadi va u orqali olingan a'zoliklar bekor qilinadi. */
  private async revokeKey(run: KeyRun): Promise<void> {
    await this.repo.transaction(async (tx) => {
      await tx.setUzumKeyInvalid(run.keyId, this.now().toISOString());
      await this.dropUzumMemberships(tx, run.userId, new Set());
    });
  }

  private async syncFrom(run: KeyRun): Promise<string> {
    let syncFrom = await this.repo.getSetting(run.s.syncFrom);
    if (!syncFrom) {
      // Birinchi ulanish: shu kundan boshlab hisoblanadi (eski hujjatlar ikki marta hisoblanmasligi uchun).
      syncFrom = todayIso(this.now());
      await this.repo.setSetting(run.s.syncFrom, syncFrom);
    }
    return syncFrom;
  }

  /** Uzum'ning o'zi shu kalit uchun oxirgi marta qaytargan do'konlar ("shops" bosqichida saqlanadi). */
  private async uzumShopIds(run: KeyRun): Promise<number[]> {
    return JSON.parse((await this.repo.getSetting(run.s.shopIds)) ?? '[]') as number[];
  }

  private async runStage(run: KeyRun, stage: Stage, report: SyncReport): Promise<void> {
    const api = run.api;
    const syncFrom = await this.syncFrom(run);
    const track = (status: UzumEventStatus | null) => {
      if (status) report.changes[status] += 1;
    };
    const now = this.now();
    const windowStart = new Date(now.getTime() - ORDER_WINDOW_DAYS * 86_400_000);
    const dateFrom = Math.max(new Date(`${syncFrom}T00:00:00`).getTime(), windowStart.getTime());

    switch (stage) {
      // 1. Do'konlar: har bir Uzum do'koni — ilovada alohida do'kon
      case 'shops': {
        let uzumShops: RawShop[];
        try {
          uzumShops = await api.shops();
        } catch (err) {
          if (err instanceof UzumApiError && (err.status === 401 || err.status === 403)) {
            await this.revokeKey(run);
            throw new AppError(409, 'UZUM_KEY_INVALID', UZUM_KEY_TEXT.invalid);
          }
          throw err;
        }
        const filter = JSON.parse((await this.repo.getSetting(run.s.shopFilter)) ?? '[]') as number[];
        if (filter.length) uzumShops = uzumShops.filter((s) => filter.includes(s.id));
        await this.repo.transaction(async (tx) => {
          // Yangilash paytida kalit uzilgan yoki almashtirilgan bo'lsa — a'zolikni qayta tiklamaymiz.
          const current = await tx.getUzumKey(run.userId);
          if (current?.id !== run.keyId) throw new AppError(409, 'UZUM_KEY_CHANGED', "Uzum kaliti o'zgardi. Qaytadan yangilang.");
          await this.linkShops(tx, run.userId, uzumShops);
        });
        if (uzumShops.length === 0) throw new AppError(502, 'NO_SHOPS', "Uzum'da do'kon topilmadi. API kaliti to'g'ri do'konga tegishlimi?");
        await this.repo.setSetting(run.s.shopIds, JSON.stringify(uzumShops.map((s) => s.id)));
        return;
      }

      // 2. Katalog: SKU, to'liq kod, Uzumdagi qoldiq — har bir do'kon uchun
      case 'catalog': {
        const shopIds = await this.uzumShopIds(run);
        const skus = await this.fetchCatalog(api, shopIds, now.toISOString());
        await this.repo.transaction((tx) => tx.replaceUzumSkus(shopIds, skus));
        report.catalogSkus = skus.length;
        const catalog = buildCatalog(skus, await this.shopsOf(shopIds));
        report.linked += await this.autoLink(skus, catalog);
        // Uzumdagi kartochkalar ilovaga o'zi qo'shiladi (yangi do'kon ulanganda ham, Uzumda yangi SKU paydo bo'lganda ham).
        for (const shop of catalog.shops.values()) {
          const r = await this.importFromUzum(shop);
          report.imported += r.variants;
        }
        return;
      }

      // 3. Yetkazib berish nakladnoylari (FBO) → "Uzumga jo'natdim"
      case 'invoices': {
        const shopIds = await this.uzumShopIds(run);
        const catalog = await this.loadCatalog(shopIds);
        for (let page = 0; page < PAGE_LIMIT; page++) {
          const invoices = await api.invoicesPage(page, DOC_PAGE_SIZE);
          const inRange = invoices.filter((inv) => (parseUzumDate(inv.dateCreated) ?? '9999') >= syncFrom);
          for (const inv of inRange) {
            if (typeof inv.shopId === 'number' && !shopIds.includes(inv.shopId)) continue;
            const fp = this.invoiceFingerprint(inv);
            if ((await this.repo.getSetting(GLOBAL.fingerprint('invoice', inv.id))) === fp) continue;
            const products = inv.productForInvoiceDto?.length
              ? inv.productForInvoiceDto
              : await api.invoiceProducts(inv.shopId ?? shopIds[0]!, inv.id);
            for (const d of invoiceEvents(inv, products)) track(await this.processDraft(d, catalog));
            await this.setOpenInvoice(inv.id, invoiceInTransit(inv) ? invoiceSkuQuantities(products) : null);
            await this.repo.setSetting(GLOBAL.fingerprint('invoice', inv.id), fp);
            report.documents += 1;
          }
          if (invoices.length < DOC_PAGE_SIZE || this.olderPage(invoices.map((i) => ({ id: i.id, date: i.dateCreated })), syncFrom)) break;
        }
        return;
      }

      // 4. Qaytarish nakladnoylari (Uzum omboridan sotuvchiga) → "Qaytdi"
      case 'returns': {
        const catalog = await this.loadCatalog(await this.uzumShopIds(run));
        // Ro'yxat eskidan yangiga: har safar boshidan varaqlamaymiz. Yakunlanmagan qaytarish bor eng birinchi sahifadan
        // (yoki oxirgi sahifadan) boshlaymiz — yangi va hali yopilmaganlar shu yerda.
        const startPage = Number((await this.repo.getSetting(run.s.returnsFrom)) ?? 0) || 0;
        let firstOpen: number | null = null;
        let lastNonEmpty = startPage;
        for (let page = startPage; page < startPage + PAGE_LIMIT; page++) {
          const returns = await api.returnsPage(page, DOC_PAGE_SIZE);
          if (returns.length > 0) lastNonEmpty = page;
          for (const ret of returns) {
            const drafts = returnEvents(ret);
            if (drafts === null && firstOpen === null) firstOpen = page; // hali yakunlanmagan — keyingi safar shu yerdan
            const date = parseUzumDate(ret.completedDate) ?? parseUzumDate(ret.dateCreated) ?? '9999';
            if (date < syncFrom || drafts === null) continue;
            const fp = `${ret.status}|${ret.completedDate}|${ret.canceledDate}|${ret.returnItems?.length ?? 0}`;
            if ((await this.repo.getSetting(GLOBAL.fingerprint('return', ret.id))) === fp) continue;
            for (const d of drafts) track(await this.processDraft(d, catalog));
            await this.repo.setSetting(GLOBAL.fingerprint('return', ret.id), fp);
            report.documents += 1;
          }
          if (returns.length < DOC_PAGE_SIZE) break;
          // Yangidan eskiga tartiblangan bo'lsa (boshqa hisoblarda shunday bo'lishi mumkin) — eski sahifada to'xtaymiz.
          if (this.olderPage(returns.map((r) => ({ id: r.id, date: r.completedDate ?? r.dateCreated })), syncFrom)) break;
        }
        // Boshlang'ich sahifadan hech narsa kelmasa (ro'yxat qisqargan) — keyingi safar boshidan.
        const next = lastNonEmpty === startPage && startPage > 0 ? 0 : Math.min(firstOpen ?? lastNonEmpty, lastNonEmpty);
        await this.repo.setSetting(run.s.returnsFrom, String(next));
        return;
      }

      // 5. FBS/DBS buyurtmalar → "Sotildi (FBS)": omborimdan
      case 'fbs': {
        const shopIds = await this.uzumShopIds(run);
        const catalog = await this.loadCatalog(shopIds);
        const fbsOrderIds = new Set<number>();
        const returnedIds: number[] = [];
        const fbsOrders: RawFbsOrder[] = [];
        for (const status of FBS_STATUSES) {
          for (let page = 0; page < PAGE_LIMIT; page++) {
            const orders = await api.fbsOrdersPage({ shopIds, status, dateFrom: dateFrom - FBS_MARGIN_MS, dateTo: now.getTime(), page, size: DOC_PAGE_SIZE });
            fbsOrders.push(...orders);
            if (orders.length < DOC_PAGE_SIZE) break;
          }
        }
        for (const order of fbsOrders) {
          if (fbsOrderIds.has(order.id)) continue;
          fbsOrderIds.add(order.id);
          if (order.status === 'RETURNED') returnedIds.push(order.id);
          for (const d of fbsOrderEvents(order)) {
            if (d.date < syncFrom) continue;
            if (order.status === 'RETURNED') {
              // Bir qismi qaytgan bo'lishi mumkin: qolgani sotuvlar ro'yxatidan ma'lum (birinchi marta — keyingi bosqichda).
              const kept = (await this.repo.getUzumEvent(d.externalRef))?.sale?.net ?? 0;
              if (kept > 0) Object.assign(d, { quantity: Math.min(kept, d.quantity), cancelled: false });
            }
            track(await this.processDraft(d, catalog));
          }
          report.documents += 1;
        }
        // Keyingi bosqich (sotuvlar ro'yxati) shu buyurtmalarni ikkinchi marta hisoblamasligi uchun.
        await this.repo.setSetting(run.s.fbsOrderIds, JSON.stringify([...fbsOrderIds]));
        await this.repo.setSetting(run.s.fbsReturnedIds, returnedIds.length ? JSON.stringify(returnedIds) : null);
        return;
      }

      // 6. Sotuvlar ro'yxati → "Sotildi": Uzum omboridan (FBS buyurtmalar oldingi bosqichda hisoblangan)
      case 'orders': {
        const shopIds = await this.uzumShopIds(run);
        const catalog = await this.loadCatalog(shopIds);
        const fbsOrderIds = new Set<number>(JSON.parse((await this.repo.getSetting(run.s.fbsOrderIds)) ?? '[]'));
        const returnedIds = new Set<number>(JSON.parse((await this.repo.getSetting(run.s.fbsReturnedIds)) ?? '[]'));
        for (let page = 0; page < PAGE_LIMIT * 5; page++) {
          const { orderItems, totalElements } = await api.ordersPage({ shopIds, dateFrom, dateTo: now.getTime(), page, size: DOC_PAGE_SIZE });
          const fbo = orderItems.filter((o) => !fbsOrderIds.has(o.orderId ?? o.id));
          for (const d of financeOrderEvents(fbo)) {
            if (d.date < syncFrom) continue;
            track(await this.processDraft(d, catalog));
          }
          // FBS buyurtmalar qoldiqqa oldingi bosqichda yozilgan — bu yerdan faqat narx va qaytarish olinadi.
          const fbs = orderItems.filter((o) => fbsOrderIds.has(o.orderId ?? o.id));
          for (const d of financeOrderEvents(fbs)) await this.saveSaleStats(d);
          for (const d of financeFbsEvents(fbs.filter((o) => returnedIds.has(o.orderId ?? o.id)))) {
            if (d.date >= syncFrom) track(await this.processDraft(d, catalog));
          }
          report.documents += orderItems.length;
          if (orderItems.length < DOC_PAGE_SIZE) break;
          if (totalElements !== undefined && (page + 1) * DOC_PAGE_SIZE >= totalElements) break;
        }
        return;
      }

      // 7. Oldin bog'lanmagan yoki kutilayotganlarni qayta urinish (katalog yangilangan bo'lishi mumkin)
      case 'reprocess': {
        const scope = { uzumShopIds: await this.uzumShopIds(run), withoutShop: true };
        for (const status of await this.reprocessStored(['unmatched', 'pending'], scope)) track(status);
        return;
      }

      // 8. Uzumdagi son bilan solishtirish — hamma hujjat yozilgandan keyin, Uzumdan yangi olingan son bilan
      case 'reconcile': {
        const shopIds = await this.uzumShopIds(run);
        const skus = await this.fetchCatalog(api, shopIds, now.toISOString());
        await this.repo.transaction((tx) => tx.replaceUzumSkus(shopIds, skus));
        report.reconciled += await this.reconcile(run, skus, todayIso(now));
        return;
      }

      // 9. Hisobot uchun: oddiy oynadan (45 kun) eski sotuvlarga narx va qaytarish sonini bir marta to'ldirish. Qoldiqqa tegmaydi.
      case 'history': {
        const stored = await this.repo.getSetting(run.s.salesHistory);
        if (stored === HISTORY_DONE) return;
        const start = new Date(`${syncFrom}T00:00:00`).getTime();
        // Oraliq oxiri birinchi safar qotiriladi — aks holda kun o'tishi bilan sahifalar siljib ketadi.
        const saved = stored?.startsWith('{') ? (JSON.parse(stored) as { v?: number; to: number; page: number }) : null;
        const state = saved?.v === HISTORY_VERSION ? saved : { v: HISTORY_VERSION, to: windowStart.getTime() + 86_400_000, page: 0 };
        const shopIds = await this.uzumShopIds(run);
        let done = state.to <= start || shopIds.length === 0;
        for (let n = 0; n < HISTORY_PAGES && !done; n++) {
          const { orderItems } = await api.ordersPage({ shopIds, dateFrom: start, dateTo: state.to, page: state.page, size: DOC_PAGE_SIZE });
          for (const d of financeOrderEvents(orderItems)) await this.saveSaleStats(d);
          done = orderItems.length < DOC_PAGE_SIZE;
          state.page += 1;
          await this.repo.setSetting(run.s.salesHistory, done ? HISTORY_DONE : JSON.stringify(state));
        }
        if (done) await this.repo.setSetting(run.s.salesHistory, HISTORY_DONE);
        return;
      }

      // Hisobot uchun: ulanishdan oldingi sotuvlar. Qoldiqqa tegmaydi.
      case 'past': {
        await this.collectPastSales(run, syncFrom);
        return;
      }

      // 10. Uzum xarajatlari (saqlash, reklama, boshqa xizmatlar) — oylik foyda uchun. Qoldiqqa tegmaydi.
      case 'expenses': {
        const shopIds = await this.uzumShopIds(run);
        if (shopIds.length === 0) return;
        try {
          await this.collectExpenses(run, shopIds, windowStart.getTime(), now.getTime());
        } catch (err) {
          // Kalitda bu bo'limga ruxsat bo'lmasligi mumkin: qoldiq va sotuvlar yangilanaveradi, hisobot "yig'ilmagan" deydi.
          if (!(err instanceof UzumApiError)) throw err;
          console.error(`Uzum xarajatlari olinmadi (${err.status})`);
        }
        return;
      }

      // 11. Yo'qolgan tovarlar: Uzum hujjatlarining butun tarixi, kuniga bir marta. Qoldiqqa tegmaydi.
      case 'lost': {
        const shopIds = await this.uzumShopIds(run);
        if (shopIds.length === 0 || !(await lostScanDue(this.repo, run.s.lost, shopIds, now))) return;
        try {
          await collectLost(this.repo, api, { stateKey: run.s.lost, shopIds, now, deadline: run.deadline });
        } catch (err) {
          // Bu qo'shimcha hisob: xatosi qoldiq va sotuvlar yangilanishini to'xtatmasin (keyingi safar davom etadi).
          if (!(err instanceof UzumApiError)) throw err;
          console.error(`Yo'qolgan tovarlar hisoblanmadi (${err.status})`);
        }
        return;
      }
    }
  }

  private async collectPastSales(run: KeyRun, syncFrom: string): Promise<PastProgress> {
    const shopIds = await this.uzumShopIds(run);
    const catalog = await this.loadCatalog(shopIds);
    const known = new Map<string, string | null>();
    return collectPast(this.repo, run.api, {
      stateKey: run.s.past,
      shopIds,
      until: syncFrom,
      now: this.now(),
      today: todayIso(this.now()),
      deadline: run.deadline,
      resolve: async (d) => {
        const key = `${d.uzumShopId}|${d.sellerSkuCode}|${d.skuTitle}`;
        if (!known.has(key)) known.set(key, (await this.resolveVariant(this.repo, d, catalog))?.id ?? null);
        return known.get(key)!;
      },
    });
  }

  /**
   * Hisobotlar sahifasi: ulanishdan oldingi sotuv va xarajatlarni hoziroq yig'ish yoki davom ettirish. Kalit endi ulangan
   * bo'lsa, avval oddiy yangilash (katalog, qoldiq) o'tadi. `done: false` — yana chaqirilsa, to'xtagan joyidan davom etadi.
   */
  async scanPast(userId: string, opts: { budgetMs?: number } = {}): Promise<PastProgress> {
    const { apiFor, box } = this.requireConfigured();
    const key = await this.requireKey(userId);
    if (key.invalidAt) throw new AppError(409, 'UZUM_KEY_INVALID', UZUM_KEY_TEXT.invalid);
    const s = keySettings(key.id);
    if (!(await this.repo.getSetting(s.lastSyncAt))) {
      await this.syncKey(key, opts);
      return { done: false, percent: 0 };
    }
    let plain: string;
    try {
      plain = box.open(key.secret, key.userId);
    } catch {
      throw new AppError(409, 'UZUM_KEY_UNREADABLE', UZUM_KEY_TEXT.keyUnreadable);
    }
    const budget = opts.budgetMs ?? Infinity;
    const run: KeyRun = { keyId: key.id, userId, api: apiFor(plain), s, deadline: Date.now() + budget * 0.7 };
    await this.acquireLock(run, budget);
    this.running.add(key.id);
    try {
      const sales = await this.collectPastSales(run, await this.syncFrom(run));
      // Vaqt sotuvlarga ketgan bo'lsa, xarajatlar keyingi chaqiruvda (bu chaqiruvda hech narsa o'qilmagan bo'lsa — hozir).
      if (!sales.done || (!sales.idle && Date.now() >= run.deadline)) return { done: false, percent: sales.percent };
      const shopIds = await this.uzumShopIds(run);
      const now = this.now().getTime();
      try {
        return { done: await this.collectExpenses(run, shopIds, now - ORDER_WINDOW_DAYS * 86_400_000, now), percent: 100 };
      } catch (err) {
        // Kalitda xarajatlarga ruxsat bo'lmasligi mumkin: sotuvlar baribir to'liq.
        if (err instanceof UzumApiError && (err.status === 401 || err.status === 403)) return { done: true, percent: 100 };
        throw err;
      }
    } catch (err) {
      if (err instanceof UzumApiError) throw new AppError(502, 'UZUM_SYNC_FAILED', err.message);
      throw err;
    } finally {
      this.running.delete(key.id);
      await this.repo.setSetting(s.lock, null);
    }
  }

  /**
   * Yo'qolgan tovarlar hisobini hoziroq boshlash yoki davom ettirish ("Yo'qolgan tovarlar" sahifasi). `done: false` — vaqt
   * tugadi, yana chaqirilsa to'xtagan joyidan davom etadi.
   */
  async scanLost(userId: string, opts: { budgetMs?: number } = {}): Promise<{ done: boolean }> {
    const { apiFor, box } = this.requireConfigured();
    const key = await this.requireKey(userId);
    if (key.invalidAt) throw new AppError(409, 'UZUM_KEY_INVALID', UZUM_KEY_TEXT.invalid);
    let plain: string;
    try {
      plain = box.open(key.secret, key.userId);
    } catch {
      throw new AppError(409, 'UZUM_KEY_UNREADABLE', UZUM_KEY_TEXT.keyUnreadable);
    }
    const budget = opts.budgetMs ?? Infinity;
    const run: KeyRun = { keyId: key.id, userId, api: apiFor(plain), s: keySettings(key.id), deadline: Date.now() + budget * 0.7 };
    const shopIds = await this.uzumShopIds(run);
    if (shopIds.length === 0) return { done: true };
    await this.acquireLock(run, budget);
    this.running.add(key.id);
    try {
      return { done: await collectLost(this.repo, run.api, { stateKey: run.s.lost, shopIds, now: this.now(), deadline: run.deadline }) };
    } catch (err) {
      if (err instanceof UzumApiError) throw new AppError(502, 'UZUM_SYNC_FAILED', err.message);
      throw err;
    } finally {
      this.running.delete(key.id);
      await this.repo.setSetting(run.s.lock, null);
    }
  }

  /**
   * Birinchi marta — butun tarix (bir necha yangilashga bo'linishi mumkin); to'liq yig'ilgach har bir do'konga
   * belgi qo'yiladi va keyin faqat oxirgi 45 kun qayta o'qiladi (Uzum keyinroq qaytarishi yoki bekor qilishi mumkin).
   * true — hammasi yig'ilgan.
   */
  private async collectExpenses(run: KeyRun, shopIds: number[], windowFrom: number, to: number): Promise<boolean> {
    const read = async (page: number, range: { from: number; to: number }) => {
      const rows = await run.api.expensesPage({ shopIds, dateFrom: range.from, dateTo: range.to, page, size: EXPENSE_PAGE_SIZE });
      const list = rows.map(mapExpense).filter((e): e is UzumExpense => e !== null);
      if (list.length) await this.repo.transaction((tx) => tx.saveUzumExpenses(list));
      return rows.length < EXPENSE_PAGE_SIZE;
    };
    const marks = await Promise.all(shopIds.map((id) => this.repo.getSetting(expensesFromKey(id))));
    if (marks.every((m) => m !== null && m <= PAST_START)) {
      for (let page = 0; page < PAGE_LIMIT; page++) if (await read(page, { from: windowFrom, to })) break;
      return true;
    }
    const stored = await this.repo.getSetting(run.s.expenses);
    const saved = stored ? (JSON.parse(stored) as { from: string; to: number; page: number; shops: string }) : null;
    const shops = shopIds.join(',');
    // Oraliq oxiri qotiriladi — yangi xarajatlar qo'shilganda sahifalar siljimasin.
    const state = saved?.from === PAST_START && saved.shops === shops ? saved : { from: PAST_START, to, page: 0, shops };
    do {
      if (await read(state.page, { from: new Date(`${PAST_START}T00:00:00`).getTime(), to: state.to })) {
        for (const id of shopIds) await this.repo.setSetting(expensesFromKey(id), PAST_START);
        await this.repo.setSetting(run.s.expenses, null);
        return true;
      }
      state.page += 1;
      await this.repo.setSetting(run.s.expenses, JSON.stringify(state));
    } while (Date.now() < run.deadline);
    return false;
  }

  /** Uzum katalogi (SKU'lar va Uzumdagi son) — shu do'konlar bo'yicha. */
  private async fetchCatalog(api: UzumApi, shopIds: number[], nowIso: string): Promise<UzumSku[]> {
    const skus: UzumSku[] = [];
    for (const shopId of shopIds) {
      const cards = [];
      for (let page = 0; page < PAGE_LIMIT; page++) {
        const { productList, totalProductsAmount } = await api.productsPage(shopId, page, PRODUCT_PAGE_SIZE);
        cards.push(...productList);
        if (productList.length < PRODUCT_PAGE_SIZE) break;
        if (totalProductsAmount !== undefined && (page + 1) * PRODUCT_PAGE_SIZE >= totalProductsAmount) break;
      }
      // Bitta SKU ikki marta kelmasin (sahifalar orasida yoki do'konlar orasida).
      for (const sku of mapCatalog(cards, shopId, nowIso)) if (!skus.some((x) => x.skuId === sku.skuId)) skus.push(sku);
    }
    return skus;
  }

  /**
   * "Uzumda sotuvda" (ilova hisobi) Uzumning o'z soniga teng bo'lishi kerak. Teng bo'lsa — SKU tasdiqlangan deb belgilanadi
   * (shu kungacha bo'lgan Uzum hodisalari shu songa kirgan). Farq bo'lsa — darrov tuzatilmaydi: sotuv Uzum hisobotiga
   * kechikib tushishi mumkin, keyingi yangilashda o'zi yo'qoladi. Farq ketma-ket ikki yangilashda saqlansa — tarixda
   * ko'rinadigan "Uzum bilan tenglashtirish" yozuvi qo'shiladi. Natija — tenglashtirilgan SKU'lar soni.
   */
  private async reconcile(run: KeyRun, skus: UzumSku[], today: string): Promise<number> {
    const bySku = new Map<number, Variant>();
    for (const shop of await this.shopsOf([...new Set(skus.map((x) => x.shopId))])) {
      for (const v of await this.repo.listVariants({ shopId: shop.id })) if (v.uzumSkuId !== null && !v.archived) bySku.set(v.uzumSkuId, v);
    }
    const linked: { sku: UzumSku; variant: Variant }[] = [];
    for (const sku of skus) {
      const variant = bySku.get(sku.skuId);
      if (!sku.archived && variant) linked.push({ sku, variant });
    }
    if (linked.length === 0) {
      await this.repo.setSetting(run.s.reconcile, null);
      return 0;
    }
    const transit = await transitBySku(this.repo);
    const stocks = computeStockByVariant(await this.repo.listMovements({ variantIds: linked.map((l) => l.variant.id) }));
    const seen = JSON.parse((await this.repo.getSetting(run.s.reconcile)) ?? '{}') as Record<string, number>;
    const next: Record<string, number> = {};
    const verified: string[] = [];
    let fixed = 0;
    for (const { sku, variant } of linked) {
      const stock = stocks.get(variant.id) ?? { own: 0, uzum: 0, total: 0 };
      const inTransitRaw = transit.get(sku.skuId) ?? 0;
      const onSale = stock.uzum - Math.min(inTransitRaw, Math.max(0, stock.uzum));
      const diff = sku.quantityActive - onSale;
      if (diff === 0) {
        verified.push(variant.id);
        continue;
      }
      if (seen[String(sku.skuId)] === undefined) {
        next[String(sku.skuId)] = diff;
        continue;
      }
      // Uzumdagi qoldiq = sotuvda (Uzum soni) + yo'lda (hali qabul qilinmagan nakladnoylar).
      const target = sku.quantityActive + inTransitRaw;
      const delta = target - stock.uzum;
      if (delta !== 0) {
        await this.repo.insertMovement({
          variantId: variant.id,
          type: 'adjustment',
          quantity: Math.abs(delta),
          location: 'uzum',
          direction: delta > 0 ? 'increase' : 'decrease',
          countedQuantity: target,
          note: `Uzumda sotuvda ${sku.quantityActive} ta, ilovada ${onSale} ta edi`,
          date: today,
          source: 'uzum',
          sourceLabel: RECONCILE_LABEL,
        });
        fixed += 1;
      }
    }
    await this.repo.setSetting(run.s.reconcile, Object.keys(next).length ? JSON.stringify(next) : null);
    if (verified.length) {
      await this.repo.transaction(async (tx) => {
        const all = await readVerified(tx);
        for (const id of verified) all[id] = today;
        await tx.setSetting(GLOBAL.verified, JSON.stringify(all));
      });
    }
    return fixed;
  }

  /** Ochiq (Uzum hali qabul qilmagan) nakladnoylar ro'yxatini yangilaydi. `skus` null — nakladnoy yopildi. */
  private async setOpenInvoice(invoiceId: number, skus: Record<string, number> | null): Promise<void> {
    // Bir nechta kalit bir vaqtda yangilashi mumkin — o'qish va yozish bitta tranzaksiyada.
    await this.repo.transaction(async (tx) => {
      const open = await readOpenInvoices(tx);
      if (skus && Object.keys(skus).length > 0) open[String(invoiceId)] = skus;
      else if (String(invoiceId) in open) delete open[String(invoiceId)];
      else return;
      await tx.setSetting(GLOBAL.openInvoices, JSON.stringify(open));
    });
  }

  private invoiceFingerprint(inv: RawInvoice): string {
    const lines = (inv.productForInvoiceDto ?? []).flatMap((p) => (p.skuForInvoiceDtoList ?? []).map((s) => `${s.id}:${s.quantityToStock}`));
    // "v2" — "Yetkazishda" qo'shilganda barcha nakladnoylar bir marta qayta o'qilsin (yozuvlar takrorlanmaydi).
    return `v2|${invoiceStatus(inv)}|${inv.dateAccepted ?? ''}|${inv.totalToStock}|${lines.join(',')}`;
  }

  /**
   * Sahifa yangidan eskiga tartiblangan (ID kamayib boradi) va undagi hamma hujjat boshlang'ich sanadan eski bo'lsa —
   * keyingi sahifalar ham eski, varaqlash kerak emas. Tartib sanalar bo'yicha emas, ID bo'yicha aniqlanadi.
   */
  private olderPage(items: { id: number; date: string | number | null | undefined }[], syncFrom: string): boolean {
    if (items.length === 0) return false;
    const descending = items.every((x, i) => i === 0 || x.id < items[i - 1]!.id);
    const dates = items.map((x) => parseUzumDate(x.date));
    return descending && dates.every((d) => d !== null && d < syncFrom);
  }

  // ---------- Katalog bog'lash ----------

  /** Kodi mos kelgan Uzum SKU'larini o'sha do'kondagi variantlarga bog'laydi. Bog'langanlar soni. */
  private async autoLink(skus: UzumSku[], catalog: Catalog): Promise<number> {
    let linked = 0;
    for (const sku of skus) {
      const shop = catalog.shops.get(sku.shopId);
      if (!shop) continue;
      linked += await this.repo.transaction(async (tx) => {
        if (await tx.findVariantByUzumSku(sku.skuId)) return 0;
        for (const code of candidateCodes(sku)) {
          const v = await tx.findVariantByCode(shop.id, code);
          if (v && v.uzumSkuId === null) {
            await tx.updateVariant(v.id, { uzumSkuId: sku.skuId });
            return 1;
          }
        }
        return 0;
      });
    }
    return linked;
  }

  private async resolveVariant(tx: Repository, d: UzumEventDraft, catalog: Catalog): Promise<Variant | null> {
    if (d.uzumSkuId !== null) {
      const v = await tx.findVariantByUzumSku(d.uzumSkuId);
      if (v) return v;
    }
    const sku = catalogSku(d, catalog);
    if (sku) {
      const v = await tx.findVariantByUzumSku(sku.skuId);
      if (v) return v;
    }
    const uzumShopId = d.uzumShopId ?? sku?.shopId ?? null;
    const shop = uzumShopId !== null ? catalog.shops.get(uzumShopId) : undefined;
    if (!shop) return null;
    const codes = [d.sellerSkuCode, ...(sku ? candidateCodes(sku) : []), d.skuTitle].filter((c): c is string => Boolean(c));
    for (const code of codes) {
      const v = await tx.findVariantByCode(shop.id, code);
      if (!v) continue;
      if (sku && v.uzumSkuId === null) return (await tx.updateVariant(v.id, { uzumSkuId: sku.skuId }))!;
      return v;
    }
    return null;
  }

  // ---------- Hodisani qo'llash ----------

  private async saveSaleStats(d: UzumEventDraft): Promise<void> {
    if (!d.sale) return;
    await this.repo.transaction(async (tx) => {
      const e = await tx.getUzumEvent(d.externalRef);
      if (e?.kind !== 'sold') return;
      const { id: _id, createdAt: _created, updatedAt: _updated, ...rest } = e;
      await tx.saveUzumEvent({ ...rest, date: d.date, sale: d.sale! });
    });
  }

  /**
   * Saytning o'zida yaratilgan (yoki bekor qilingan) nakladnoy: keyingi yangilashni kutmasdan yoziladi, reja o'sha tovarni ikkinchi
   * marta jo'nattirmasin. Kalitlari yangilashdagi bilan bir xil, takrorlanmaydi.
   */
  async recordInvoice(inv: { id: number; uzumShopId: number; number: string; cancelled: boolean }, lines: { skuId: number; quantity: number }[]): Promise<void> {
    const catalog = await this.loadCatalog([inv.uzumShopId]);
    const raw: RawInvoice = { id: inv.id, shopId: inv.uzumShopId, invoiceNumber: Number(inv.number) || inv.id, dateCreated: this.now().getTime(), status: inv.cancelled ? 'CANCELED' : 'CREATED' };
    const products: RawInvoiceProduct[] = [];
    for (const l of lines) {
      const existing = await this.repo.getUzumEvent(`invoice:${inv.id}:sku:${l.skuId}`);
      if (inv.cancelled && !existing) continue;
      const sku = catalog.byId.get(l.skuId);
      products.push({ id: sku?.productId ?? 0, productTitle: sku?.productTitle, skuForInvoiceDtoList: [{ id: l.skuId, skuTitle: sku?.skuTitle, quantityToStock: l.quantity }] });
    }
    for (const d of invoiceEvents(raw, products)) await this.processDraft(d, catalog);
    await this.setOpenInvoice(inv.id, inv.cancelled ? null : invoiceSkuQuantities(products));
  }

  private async processDraft(draft: UzumEventDraft, catalog: Catalog): Promise<UzumEventStatus | null> {
    return this.repo.transaction(async (tx) => {
      const existing = await tx.getUzumEvent(draft.externalRef);
      // FBS ekani bir marta aniqlangan sotuv qaytib FBO bo'lmaydi (sotuvlar ro'yxatida FBS belgisi yo'q).
      const d = existing?.location === 'own' && draft.kind === 'sold' ? { ...draft, location: 'own' as const } : draft;
      const nowIso = this.now().toISOString();
      const sku = catalogSku(d, catalog);
      const base = {
        externalRef: d.externalRef,
        kind: d.kind,
        uzumShopId: d.uzumShopId ?? sku?.shopId ?? existing?.uzumShopId ?? null,
        location: d.location,
        uzumSkuId: d.uzumSkuId ?? sku?.skuId ?? existing?.uzumSkuId ?? null,
        skuTitle: d.skuTitle,
        sellerSkuCode: d.sellerSkuCode,
        productTitle: d.productTitle,
        quantity: d.quantity,
        date: d.date,
        label: d.label,
        sale: d.sale ?? existing?.sale ?? null,
      };
      const save = async (patch: Pick<UzumEventInput, 'status' | 'reason' | 'variantId' | 'movementId'> & { quantity?: number }) => {
        const unchanged =
          existing &&
          existing.status === patch.status &&
          existing.reason === patch.reason &&
          existing.variantId === patch.variantId &&
          existing.movementId === patch.movementId &&
          existing.quantity === (patch.quantity ?? base.quantity) &&
          existing.location === base.location &&
          existing.date === base.date;
        await tx.saveUzumEvent({ ...base, ...patch });
        return unchanged ? null : patch.status;
      };

      const stored = existing?.movementId ? await tx.getMovement(existing.movementId) : null;
      const live = stored && stored.voidedAt === null ? stored : null;

      const moved = existing !== null && existing.location !== d.location;
      const baselineOf = async (variant: Variant) => {
        // SKU ilovada qachondan beri bor (soat nomuvofiq bo'lib, "bugun"dan keyin chiqsa — hisobga olinmaydi).
        const created = todayIso(new Date(variant.createdAt));
        return countBaseline(
          await tx.listMovements({ variantIds: [variant.id] }),
          (await readVerified(tx))[variant.id] ?? null,
          created <= todayIso(this.now()) ? created : null,
        );
      };

      // Sotuvchi qo'lda bekor qilgan — tegmaymiz. (Uzum omborida sanalganiga kirgan sotuv FBS bo'lib chiqsa — omborim bo'yicha qayta qaraladi.)
      // Ulanishdan oldingi deb saqlangan sotuv shu oraliqqa kirib qolsa (sana surilgan yoki boshqa kalit) — odatdagidek qaraladi.
      if ((existing?.status === 'ignored' && existing.reason !== PAST_SALE_REASON && !(moved && isIncludedInCount(existing))) || (stored && stored.voidedAt !== null && existing?.status === 'applied')) {
        return save({
          status: 'ignored',
          reason: existing?.reason ?? "Siz qo'lda bekor qildingiz",
          variantId: existing?.variantId ?? null,
          movementId: existing?.movementId ?? null,
        });
      }

      // Uzumda bekor qilingan (yoki FBS buyurtma qaytarilgan)
      if (d.cancelled || d.quantity <= 0) {
        if (live) {
          const stock = computeStock(await tx.listMovements({ variantIds: [live.variantId] }));
          const check = checkVoid(stock, live);
          if (!check.ok) {
            return save({
              status: 'pending',
              quantity: 0,
              reason: `Uzumda bekor qilindi, lekin ilovadagi yozuvni bekor qilib bo'lmadi: ${formatRuleError(check.error)}`,
              variantId: live.variantId,
              movementId: live.id,
            });
          }
          await tx.voidMovement(live.id, nowIso);
        }
        return save({ status: 'cancelled', reason: null, variantId: existing?.variantId ?? live?.variantId ?? null, movementId: existing?.movementId ?? null });
      }

      const variant = live ? await tx.getVariant(live.variantId) : await this.resolveVariant(tx, d, catalog);
      if (!variant) {
        const code = d.sellerSkuCode ?? d.skuTitle ?? sku?.skuTitle ?? (d.uzumSkuId !== null ? `SKU ${d.uzumSkuId}` : '—');
        return save({
          status: 'unmatched',
          reason: `Ilovada "${code}" kodli mahsulot yo'q. Uzum sahifasida bog'lang yoki Uzumdan import qiling.`,
          variantId: null,
          movementId: null,
        });
      }

      const location = d.location === 'own' ? 'own' : null;

      // Oldin yozilgan: soni va joyi o'zgarmagan bo'lsa — tayyor; o'zgargan bo'lsa — eskisini bekor qilib, yangisini yozamiz.
      if (live) {
        if (live.quantity === d.quantity && (live.location ?? null) === location) {
          return save({ status: 'applied', reason: null, variantId: variant.id, movementId: live.id });
        }
        // Joyi o'zgardi (FBO deb yozilgan sotuv FBS ekan): omborim shu sotuvdan keyin sanalgan bo'lsa, u songa kirgan.
        if ((live.location ?? null) !== location && includedInCount(d, await baselineOf(variant))) {
          await tx.voidMovement(live.id, nowIso);
          return save({ status: 'ignored', reason: INCLUDED_IN_COUNT_REASON, variantId: variant.id, movementId: null });
        }
        const stock = computeStock(await tx.listMovements({ variantIds: [variant.id] }));
        const withoutOld = applyEffect(stock, movementEffect(live), -1);
        const preview = previewMovement(withoutOld, { type: d.kind, quantity: d.quantity, location });
        if (!preview.ok) {
          return save({
            status: 'pending',
            reason: `${live.quantity !== d.quantity ? `Uzumda o'zgardi (${live.quantity} → ${d.quantity} ta). ` : ''}${pendingReason(d, preview.error, withoutOld)}`,
            variantId: variant.id,
            movementId: live.id,
          });
        }
        await tx.voidMovement(live.id, nowIso);
        const m = await tx.insertMovement({
          variantId: variant.id,
          type: d.kind,
          quantity: d.quantity,
          location,
          direction: null,
          countedQuantity: null,
          note: live.quantity !== d.quantity ? `Uzumda soni o'zgardi: ${live.quantity} → ${d.quantity}` : null,
          date: d.date,
          source: 'uzum',
          sourceLabel: d.label,
        });
        return save({ status: 'applied', reason: null, variantId: variant.id, movementId: m.id });
      }

      // Sanab qo'yilgan songa (boshlang'ich qoldiq, sanab tuzatish, Uzum bilan tenglashtirish) allaqachon kirgan hodisa
      // qayta ayirilmaydi — aks holda bir sotuv yoki jo'natma ikki marta hisoblanadi.
      if (includedInCount(d, await baselineOf(variant))) {
        return save({ status: 'ignored', reason: INCLUDED_IN_COUNT_REASON, variantId: variant.id, movementId: null });
      }

      const r = await this.inventory.tryInsert(tx, {
        variantId: variant.id,
        type: d.kind,
        quantity: d.quantity,
        location,
        note: null,
        date: d.date,
        source: 'uzum',
        sourceLabel: d.label,
      });
      if (!r.ok) {
        return save({ status: 'pending', reason: pendingReason(d, r.error, r.before), variantId: variant.id, movementId: null });
      }
      return save({ status: 'applied', reason: null, variantId: variant.id, movementId: r.movement.id });
    });
  }

  /** Ilovadagi do'konlar — shu Uzum do'konlariga bog'langanlari. */
  private async shopsOf(uzumShopIds: number[]): Promise<Shop[]> {
    const shops = await Promise.all(uzumShopIds.map((id) => this.repo.findShopByUzumId(id)));
    return shops.filter((s): s is Shop => s !== null);
  }

  /** Faqat shu Uzum do'konlarining katalogi (boshqa foydalanuvchilarning do'konlari aralashmaydi). */
  private async loadCatalog(uzumShopIds: number[]): Promise<Catalog> {
    return buildCatalog(await this.repo.listUzumSkus({ uzumShopIds }), await this.shopsOf(uzumShopIds));
  }

  /** Saqlangan hodisalarni (eski sanadan boshlab) qayta qo'llaydi. `scope` — qaysi do'konlarniki yoki qaysi variantlarniki. */
  private async reprocessStored(
    statuses: UzumEventStatus[],
    scope: Pick<UzumEventFilter, 'uzumShopIds' | 'withoutShop'> & { variantIds?: string[] },
    catalog?: Catalog,
  ): Promise<(UzumEventStatus | null)[]> {
    let events = await this.repo.listUzumEvents({ statuses, uzumShopIds: scope.uzumShopIds, withoutShop: scope.withoutShop });
    if (scope.variantIds) {
      const ids = new Set(scope.variantIds);
      events = events.filter((e) => e.variantId !== null && ids.has(e.variantId));
    }
    if (events.length === 0) return [];
    const cat = catalog ?? (await this.loadCatalog([...new Set(events.map((e) => e.uzumShopId).filter((x): x is number => x !== null))]));
    const results: (UzumEventStatus | null)[] = [];
    for (const e of events.reverse()) results.push(await this.processDraft(eventToDraft(e), cat));
    return results;
  }

  async retryPending(variantIds: string[]): Promise<void> {
    if (variantIds.length === 0) return;
    await this.reprocessStored(['pending'], { variantIds });
  }

  // ---------- Sotuvchi amallari (joriy do'kon bo'yicha) ----------

  async listEvents(shop: Shop, statuses?: UzumEventStatus[], limit = 200): Promise<UzumEvent[]> {
    if (shop.uzumShopId === null) return [];
    return this.repo.listUzumEvents({ statuses, limit, uzumShopId: shop.uzumShopId });
  }

  async catalog(shop: Shop): Promise<(UzumSku & { variantId: string | null })[]> {
    if (shop.uzumShopId === null) return [];
    const skus = await this.repo.listUzumSkus({ uzumShopIds: [shop.uzumShopId] });
    const variants = await this.repo.listVariants({ includeArchived: true, shopId: shop.id });
    const bySku = new Map(variants.filter((v) => v.uzumSkuId !== null).map((v) => [v.uzumSkuId!, v.id]));
    return skus.map((s) => ({ ...s, variantId: bySku.get(s.skuId) ?? null }));
  }

  /**
   * Do'konning ilovada yo'q Uzum SKU'larini qo'shadi (yangilash vaqtida avtomatik chaqiriladi): kartochka, variantlar (xususiyat va kod bilan)
   * va Uzumdagi hozirgi qoldiq. Bu SKU'larning import paytigacha bo'lgan hodisalari shu qoldiqqa kirgan — ular qayta yozilmaydi.
   */
  async importFromUzum(shop: Shop, uzumProductIds?: number[]): Promise<{ products: number; variants: number }> {
    if (shop.uzumShopId === null) throw new AppError(409, 'SHOP_NOT_LINKED', "Bu do'kon Uzumga bog'lanmagan.");
    const uzumShopId = shop.uzumShopId;
    const skus = await this.repo.listUzumSkus({ uzumShopIds: [uzumShopId] });
    const groups = new Map<number, UzumSku[]>();
    for (const s of skus) {
      if (s.archived) continue;
      if (uzumProductIds && !uzumProductIds.includes(s.productId)) continue;
      const list = groups.get(s.productId);
      if (list) list.push(s);
      else groups.set(s.productId, [s]);
    }

    const today = todayIso(this.now());
    const result = { products: 0, variants: 0 };
    const importedSkuIds: number[] = [];
    for (const [uzumProductId, list] of groups) {
      await this.repo.transaction(async (tx) => {
        const fresh: { sku: UzumSku; code: string | null }[] = [];
        for (const sku of list) {
          if (await tx.findVariantByUzumSku(sku.skuId)) continue;
          let taken = false;
          for (const c of candidateCodes(sku)) if (await tx.findVariantByCode(shop.id, c)) taken = true;
          if (taken) continue; // kodi bor variant — avtomatik bog'lanadi, import kerak emas
          fresh.push({ sku, code: sku.sellerSkuCode ?? sku.article ?? sku.skuTitle });
        }
        if (fresh.length === 0) return;

        // Uzumdagi bu kartochka ilovada bor bo'lsa (masalan, Uzumda yangi rang qo'shilgan) — o'shanga qo'shamiz.
        const existing = (await tx.listProducts({ shopId: shop.id, includeArchived: true })).find((p) => p.uzumProductId === uzumProductId);
        const product =
          existing ??
          (await tx.createProduct({
            shopId: shop.id,
            name: fresh[0]!.sku.productTitle || fresh[0]!.sku.skuTitle,
            lowStockThreshold: 10,
            uzumProductId,
          }));
        const seen = new Set<string>(
          existing ? (await tx.listVariants({ productId: existing.id, includeArchived: true })).map((v) => variantLabel(v.attributes).toLowerCase()) : [],
        );
        for (const { sku, code } of fresh) {
          let attributes = parseCharacteristics(sku.characteristics);
          if (seen.has(variantLabel(attributes).toLowerCase())) attributes = [{ name: 'SKU', value: sku.skuTitle }];
          seen.add(variantLabel(attributes).toLowerCase());
          const variant = await tx.createVariant({ productId: product.id, code, attributes, uzumSkuId: sku.skuId });
          if (sku.quantityActive > 0) {
            await tx.insertMovement({
              variantId: variant.id,
              type: 'adjustment',
              quantity: sku.quantityActive,
              location: 'uzum',
              direction: 'increase',
              countedQuantity: sku.quantityActive,
              note: "Boshlang'ich qoldiq (Uzum ma'lumoti)",
              date: today,
              source: 'uzum',
              sourceLabel: 'Uzumdan import',
            });
          }
          importedSkuIds.push(sku.skuId);
          result.variants += 1;
        }
        if (!existing) result.products += 1;
      });
    }

    // Import qilingan SKU'larning eski Uzum-ombori hodisalari (sotuv, jo'natish) Uzumdagi qoldiqqa allaqachon kirgan.
    // FBS sotuvlar esa omborimga tegishli — ular import qoldig'iga kirmaydi, shuning uchun qayta qo'llanadi.
    if (importedSkuIds.length) {
      const scope = { uzumShopIds: [uzumShopId], withoutShop: true };
      const catalog = await this.loadCatalog([uzumShopId]);
      const ids = new Set(importedSkuIds);
      for (const e of await this.repo.listUzumEvents({ statuses: ['unmatched'], ...scope })) {
        const sku = catalogSku(e, catalog);
        if (!sku || !ids.has(sku.skuId) || e.location === 'own') continue;
        const variant = await this.repo.findVariantByUzumSku(sku.skuId);
        const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = e;
        await this.repo.saveUzumEvent({ ...rest, status: 'ignored', reason: INCLUDED_IN_COUNT_REASON, variantId: variant?.id ?? null });
      }
      await this.reprocessStored(['unmatched'], scope, catalog);
    }
    return result;
  }
}
