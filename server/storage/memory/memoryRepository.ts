// Xotiradagi adapter: testlar uchun va yangi adapter yozishga eng qisqa namuna.
import { randomUUID } from 'node:crypto';
import {
  computeStock,
  isIncludedInCount,
  normalizeCode,
  type Movement,
  type OrderCount,
  type Product,
  type SaleScheme,
  type Shop,
  type TakenSale,
  type UzumEvent,
  type UzumEventStatus,
  type UzumExpense,
  type UzumSku,
  type Variant,
} from '../../../domain/index.ts';
import type {
  AppUser,
  ArchivedFilter,
  EarlierSales,
  LoginRequest,
  MembershipSource,
  MovementFilter,
  NewMovement,
  NewProduct,
  NewShop,
  NewVariant,
  OwnedKind,
  ProductPatch,
  Repository,
  SaleFilter,
  PayoutRow,
  SaleRow,
  ShopMembership,
  StockSummary,
  StoredStaff,
  StoredUzumKey,
  TelegramProfile,
  UzumEventFilter,
  UzumEventInput,
  UzumExpenseFilter,
  VariantPatch,
} from '../repository.ts';

function compareMovements(a: { date: string; createdAt: string }, b: { date: string; createdAt: string }): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
}

function defined<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}

const clone = <T>(x: T): T => structuredClone(x);

interface State {
  shops: Map<string, Shop>;
  products: Map<string, Product>;
  variants: Map<string, Variant>;
  movements: Map<string, Movement>;
  uzumSkus: UzumSku[];
  uzumEvents: Map<string, UzumEvent>;
  uzumExpenses: Map<number, UzumExpense>;
  settings: Map<string, string | null>;
  users: Map<string, AppUser>;
  /** "<shopId>|<userId>" → a'zolik */
  members: Map<string, ShopMembership>;
  loginRequests: Map<string, LoginRequest>;
  /** userId → kalit */
  uzumKeys: Map<string, StoredUzumKey>;
  staff: Map<string, StoredStaff>;
}

export class MemoryRepository implements Repository {
  private s: State = {
    shops: new Map(),
    products: new Map(),
    variants: new Map(),
    movements: new Map(),
    uzumSkus: [],
    uzumEvents: new Map(),
    uzumExpenses: new Map(),
    settings: new Map(),
    users: new Map(),
    members: new Map(),
    loginRequests: new Map(),
    uzumKeys: new Map(),
    staff: new Map(),
  };
  private queue: Promise<unknown> = Promise.resolve();
  private lastTimestamp = 0;

  /** Har chaqiruvda o'suvchi vaqt — tartib barqaror bo'lishi uchun. */
  private now(): string {
    this.lastTimestamp = Math.max(Date.now(), this.lastTimestamp + 1);
    return new Date(this.lastTimestamp).toISOString();
  }

  private shopOf(variant: Pick<Variant, 'productId'>): string | undefined {
    return this.s.products.get(variant.productId)?.shopId;
  }

  /** Artikul do'kon ichida, Uzum SKU esa umuman takrorlanmas. */
  private assertUniqueVariant(id: string | null, productId: string, code: string | null | undefined, uzumSkuId: number | null | undefined) {
    const norm = normalizeCode(code);
    const shopId = this.shopOf({ productId });
    for (const v of this.s.variants.values()) {
      if (v.id === id) continue;
      if (norm && this.shopOf(v) === shopId && normalizeCode(v.code) === norm) throw new Error('UNIQUE constraint failed: variants.code_norm');
      if (uzumSkuId != null && v.uzumSkuId === uzumSkuId) throw new Error('UNIQUE constraint failed: variants.uzum_sku_id');
    }
  }

  // ---------- Do'konlar ----------

  async listShops(filter: { userId?: string } = {}): Promise<Shop[]> {
    const mine = filter.userId !== undefined ? new Set(this.membershipsOf(filter.userId).map((m) => m.shopId)) : null;
    return [...this.s.shops.values()].filter((s) => !mine || mine.has(s.id)).map(clone);
  }

  async getShop(id: string): Promise<Shop | null> {
    const s = this.s.shops.get(id);
    return s ? clone(s) : null;
  }

  async findShopByUzumId(uzumShopId: number): Promise<Shop | null> {
    const s = [...this.s.shops.values()].find((x) => x.uzumShopId === uzumShopId);
    return s ? clone(s) : null;
  }

  async createShop(input: NewShop): Promise<Shop> {
    const now = this.now();
    const shop: Shop = { id: randomUUID(), name: input.name, uzumShopId: input.uzumShopId ?? null, createdAt: now, updatedAt: now };
    this.s.shops.set(shop.id, shop);
    return clone(shop);
  }

  async updateShop(id: string, patch: Partial<NewShop>): Promise<Shop | null> {
    const s = this.s.shops.get(id);
    if (!s) return null;
    const updated: Shop = { ...s, ...defined(patch), updatedAt: this.now() };
    this.s.shops.set(id, updated);
    return clone(updated);
  }

  // ---------- Kartochkalar ----------

  async listProducts(filter: ArchivedFilter = {}): Promise<Product[]> {
    return [...this.s.products.values()]
      .filter((p) => filter.includeArchived || !p.archived)
      .filter((p) => !filter.shopId || p.shopId === filter.shopId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  async getProduct(id: string): Promise<Product | null> {
    const p = this.s.products.get(id);
    return p ? clone(p) : null;
  }

  async createProduct(input: NewProduct): Promise<Product> {
    const now = this.now();
    const product: Product = {
      id: randomUUID(),
      shopId: input.shopId,
      name: input.name,
      lowStockThreshold: input.lowStockThreshold,
      uzumProductId: input.uzumProductId ?? null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    this.s.products.set(product.id, product);
    return clone(product);
  }

  async updateProduct(id: string, patch: ProductPatch): Promise<Product | null> {
    const p = this.s.products.get(id);
    if (!p) return null;
    const updated: Product = { ...p, ...defined(patch), updatedAt: this.now() };
    this.s.products.set(id, updated);
    return clone(updated);
  }

  // ---------- Variantlar ----------

  async listVariants(filter: ArchivedFilter & { productId?: string } = {}): Promise<Variant[]> {
    return [...this.s.variants.values()]
      .filter((v) => filter.includeArchived || !v.archived)
      .filter((v) => !filter.productId || v.productId === filter.productId)
      .filter((v) => !filter.shopId || this.shopOf(v) === filter.shopId)
      .map(clone);
  }

  async getVariant(id: string): Promise<Variant | null> {
    const v = this.s.variants.get(id);
    return v ? clone(v) : null;
  }

  async findVariantByCode(shopId: string, code: string): Promise<Variant | null> {
    const norm = normalizeCode(code);
    if (!norm) return null;
    const v = [...this.s.variants.values()].find((x) => this.shopOf(x) === shopId && normalizeCode(x.code) === norm);
    return v ? clone(v) : null;
  }

  async findVariantByUzumSku(skuId: number): Promise<Variant | null> {
    const v = [...this.s.variants.values()].find((x) => x.uzumSkuId === skuId);
    return v ? clone(v) : null;
  }

  async createVariant(input: NewVariant): Promise<Variant> {
    if (!this.s.products.has(input.productId)) throw new Error(`Unknown product ${input.productId}`);
    this.assertUniqueVariant(null, input.productId, input.code, input.uzumSkuId);
    const now = this.now();
    const variant: Variant = {
      id: randomUUID(),
      productId: input.productId,
      code: input.code,
      attributes: clone(input.attributes),
      archived: false,
      uzumSkuId: input.uzumSkuId ?? null,
      costPrice: null,
      salePrice: null,
      createdAt: now,
      updatedAt: now,
    };
    this.s.variants.set(variant.id, variant);
    return clone(variant);
  }

  async updateVariant(id: string, patch: VariantPatch): Promise<Variant | null> {
    const v = this.s.variants.get(id);
    if (!v) return null;
    this.assertUniqueVariant(id, v.productId, patch.code === undefined ? null : patch.code, patch.uzumSkuId);
    const updated: Variant = { ...v, ...clone(defined(patch)), updatedAt: this.now() };
    this.s.variants.set(id, updated);
    return clone(updated);
  }

  // ---------- Harakatlar ----------

  async listMovements(filter: MovementFilter = {}): Promise<Movement[]> {
    const ids = filter.variantIds ? new Set(filter.variantIds) : null;
    let list = [...this.s.movements.values()]
      .filter((m) => !ids || ids.has(m.variantId))
      .filter((m) => !filter.types?.length || filter.types.includes(m.type))
      .filter((m) => filter.includeVoided !== false || m.voidedAt === null)
      .filter((m) => !filter.source || m.source === filter.source)
      .filter((m) => (!filter.dateFrom || m.date >= filter.dateFrom) && (!filter.dateTo || m.date <= filter.dateTo))
      .sort(compareMovements);
    if (filter.limit !== undefined) {
      const offset = filter.offset ?? 0;
      list = list.slice(offset, offset + filter.limit);
    }
    return list.map(clone);
  }

  async getMovement(id: string): Promise<Movement | null> {
    const m = this.s.movements.get(id);
    return m ? clone(m) : null;
  }

  async getMovements(ids: string[]): Promise<Movement[]> {
    return ids.flatMap((id) => this.s.movements.get(id) ?? []).map(clone);
  }

  async stockSummaries(variantIds: string[]): Promise<Map<string, StockSummary>> {
    const result = new Map<string, StockSummary>();
    const byVariant = new Map<string, Movement[]>();
    for (const m of await this.listMovements({ variantIds })) byVariant.set(m.variantId, [...(byVariant.get(m.variantId) ?? []), m]);
    for (const [id, moves] of byVariant) {
      const { own, uzum } = computeStock(moves);
      const dates = moves.filter((m) => m.voidedAt === null).map((m) => m.date).sort();
      result.set(id, { own, uzum, firstDate: dates[0] ?? null, lastAt: moves.map((m) => m.createdAt).sort().at(-1)! });
    }
    return result;
  }

  async insertMovement(input: NewMovement): Promise<Movement> {
    if (!this.s.variants.has(input.variantId)) throw new Error(`Unknown variant ${input.variantId}`);
    const movement: Movement = {
      id: randomUUID(),
      ...input,
      source: input.source ?? 'manual',
      sourceLabel: input.sourceLabel ?? null,
      warehouseId: input.warehouseId ?? null,
      toWarehouseId: input.toWarehouseId ?? null,
      channel: input.channel ?? null,
      price: input.price ?? null,
      createdAt: this.now(),
      voidedAt: null,
    };
    this.s.movements.set(movement.id, movement);
    return clone(movement);
  }

  async voidMovement(id: string, voidedAt: string): Promise<Movement | null> {
    const m = this.s.movements.get(id);
    if (!m) return null;
    if (m.voidedAt === null) this.s.movements.set(id, { ...m, voidedAt });
    return this.getMovement(id);
  }

  async shopIdsOf(kind: OwnedKind, ids: string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    for (const id of ids) {
      let shopId: string | undefined;
      if (kind === 'product') shopId = this.s.products.get(id)?.shopId;
      else if (kind === 'variant') {
        const v = this.s.variants.get(id);
        shopId = v ? this.shopOf(v) : undefined;
      } else {
        const m = this.s.movements.get(id);
        const v = m ? this.s.variants.get(m.variantId) : undefined;
        shopId = v ? this.shopOf(v) : undefined;
      }
      if (shopId) result.set(id, shopId);
    }
    return result;
  }

  // ---------- Uzum ----------

  async replaceUzumSkus(uzumShopIds: number[], skus: UzumSku[]): Promise<void> {
    const replaced = new Set([...uzumShopIds, ...skus.map((s) => s.shopId)]);
    const incoming = new Set(skus.map((s) => s.skuId));
    this.s.uzumSkus = [...this.s.uzumSkus.filter((s) => !replaced.has(s.shopId) && !incoming.has(s.skuId)), ...clone(skus)];
  }

  async saveUzumSkus(skus: UzumSku[]): Promise<void> {
    const incoming = new Set(skus.map((s) => s.skuId));
    this.s.uzumSkus = [...this.s.uzumSkus.filter((s) => !incoming.has(s.skuId)), ...clone(skus)];
  }

  async setUzumPrices(prices: { skuId: number; price: number }[]): Promise<void> {
    const next = new Map(prices.map((p) => [p.skuId, p.price]));
    this.s.uzumSkus = this.s.uzumSkus.map((s) => (next.has(s.skuId) ? { ...s, price: next.get(s.skuId)! } : s));
  }

  async listUzumSkus(filter: { uzumShopIds?: number[] } = {}): Promise<UzumSku[]> {
    const list = filter.uzumShopIds ? this.s.uzumSkus.filter((s) => filter.uzumShopIds!.includes(s.shopId)) : this.s.uzumSkus;
    return clone(list).sort((a, b) => a.productTitle.localeCompare(b.productTitle) || a.skuTitle.localeCompare(b.skuTitle));
  }

  async getUzumEvent(externalRef: string): Promise<UzumEvent | null> {
    const e = this.s.uzumEvents.get(externalRef);
    return e ? clone(e) : null;
  }

  async getUzumEvents(externalRefs: string[]): Promise<UzumEvent[]> {
    return externalRefs.flatMap((ref) => this.s.uzumEvents.get(ref) ?? []).map(clone);
  }

  async listSales(filter: SaleFilter): Promise<SaleRow[]> {
    const variants = filter.variantIds && new Set(filter.variantIds);
    return (await this.listUzumEvents({ uzumShopIds: filter.uzumShopIds, dateFrom: filter.dateFrom }))
      .filter((e) => e.kind === 'sold' && (!variants || (e.variantId !== null && variants.has(e.variantId))) && (!filter.dateTo || e.date <= filter.dateTo))
      .map(({ label: _l, createdAt: _c, updatedAt: _u, externalRef: _r, ...e }) => (e.variantId === null ? e : { ...e, skuTitle: null, sellerSkuCode: null, productTitle: null }));
  }

  async earlierSales(variantIds: string[], from: string, before: string): Promise<Map<string, EarlierSales>> {
    const result = new Map<string, EarlierSales>();
    for (const e of await this.listSales({ variantIds, dateFrom: from })) {
      if (e.date >= before) continue;
      const row = result.get(e.variantId!) ?? { last: null, firstUnwritten: null };
      const s = e.sale;
      if (!row.last && s?.revenue && s.net > 0 && s.commission !== null && s.logistics !== null && (e.status !== 'ignored' || isIncludedInCount(e))) row.last = { date: e.date, sale: s };
      if (e.quantity > 0 && (isIncludedInCount(e) || (e.status === 'pending' && e.movementId === null))) row.firstUnwritten = e.date;
      result.set(e.variantId!, row);
    }
    return result;
  }

  async listUzumEvents(filter: UzumEventFilter = {}): Promise<UzumEvent[]> {
    const list = [...this.s.uzumEvents.values()]
      .filter((e) => !filter.statuses?.length || filter.statuses.includes(e.status))
      .filter((e) => !filter.variantId || e.variantId === filter.variantId)
      .filter((e) => !filter.dateFrom || e.date >= filter.dateFrom)
      .filter((e) => filter.uzumShopId === undefined || e.uzumShopId === filter.uzumShopId)
      .filter(
        (e) =>
          !filter.uzumShopIds ||
          (e.uzumShopId !== null ? filter.uzumShopIds.includes(e.uzumShopId) : filter.withoutShop === true),
      )
      .sort(compareMovements);
    return (filter.limit !== undefined ? list.slice(0, filter.limit) : list).map(clone);
  }

  async saveUzumEvent(input: UzumEventInput): Promise<UzumEvent> {
    const existing = this.s.uzumEvents.get(input.externalRef);
    const now = this.now();
    const event: UzumEvent = {
      ...input,
      id: existing?.id ?? randomUUID(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.s.uzumEvents.set(input.externalRef, event);
    return clone(event);
  }

  async savePastSales(list: UzumEventInput[]): Promise<void> {
    for (const input of list) {
      const old = this.s.uzumEvents.get(input.externalRef);
      if (!old) await this.saveUzumEvent(input);
      else if (old.kind === 'sold') {
        const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = old;
        await this.saveUzumEvent({ ...rest, date: input.date, sale: input.sale, quantity: old.status === 'ignored' ? input.quantity : old.quantity, variantId: old.variantId ?? input.variantId });
      }
    }
  }

  async countUzumEvents(uzumShopId: number): Promise<Partial<Record<UzumEventStatus, number>>> {
    const counts: Partial<Record<UzumEventStatus, number>> = {};
    for (const e of this.s.uzumEvents.values()) if (e.uzumShopId === uzumShopId) counts[e.status] = (counts[e.status] ?? 0) + 1;
    return counts;
  }

  async payoutDays(uzumShopIds: number[], from: string, recent: string): Promise<PayoutRow[]> {
    const rows = new Map<string, PayoutRow>();
    for (const e of this.s.uzumEvents.values()) {
      if (e.kind !== 'sold' || e.uzumShopId === null || !uzumShopIds.includes(e.uzumShopId) || !e.sale || e.sale.net <= 0) continue;
      const day = e.sale.issuedOn ?? null;
      if (e.date < from || (day === null && e.date < recent)) continue;
      const taken = e.sale.issued > 0;
      const row = rows.get(`${taken}${day}`) ?? { taken, day, sum: 0, units: 0 };
      rows.set(`${taken}${day}`, { ...row, sum: row.sum + (e.sale.payout ?? 0), units: row.units + e.sale.net });
    }
    return [...rows.values()];
  }

  async markSaleSchemes(list: { externalRef: string; scheme: SaleScheme }[]): Promise<void> {
    for (const x of list) {
      const e = this.s.uzumEvents.get(x.externalRef);
      if (e && !e.scheme) this.s.uzumEvents.set(x.externalRef, { ...e, scheme: x.scheme });
    }
  }

  async countOrders(uzumShopIds: number[], from: string, to: string): Promise<OrderCount[]> {
    const orders = new Map<string, { uzumShopId: number; place: OrderCount['place']; net: number; issued: number; returned: number; unknown: boolean }>();
    for (const e of this.s.uzumEvents.values()) {
      if (e.kind !== 'sold' || e.uzumShopId === null || !uzumShopIds.includes(e.uzumShopId) || e.date < from || e.date > to) continue;
      const key = `${e.uzumShopId}:${e.externalRef.split(':')[1]}`;
      const o = orders.get(key) ?? { uzumShopId: e.uzumShopId, place: 'FBO', net: 0, issued: 0, returned: 0, unknown: false };
      const net = e.sale?.net ?? e.quantity;
      orders.set(key, {
        uzumShopId: o.uzumShopId,
        place: e.scheme === 'DBS' || o.place === 'DBS' ? 'DBS' : e.scheme || e.location === 'own' || o.place === 'FBS' ? 'FBS' : 'FBO',
        net: o.net + net,
        issued: o.issued + (e.sale?.issued ?? 0),
        returned: o.returned + (e.sale?.returned ?? 0),
        unknown: o.unknown || (!e.sale && e.quantity > 0),
      });
    }
    const counts = new Map<string, OrderCount>();
    for (const o of orders.values()) {
      const state = o.returned > 0 ? 'returned' : o.unknown ? 'unknown' : o.net > 0 ? (o.issued > 0 ? 'bought' : 'way') : 'cancelled';
      const key = `${o.uzumShopId}${o.place}${state}`;
      counts.set(key, { uzumShopId: o.uzumShopId, place: o.place, state, count: (counts.get(key)?.count ?? 0) + 1 });
    }
    return [...counts.values()];
  }

  async listTaken(uzumShopIds: number[], from: string, to: string, limit: number): Promise<TakenSale[]> {
    return [...this.s.uzumEvents.values()]
      .flatMap((e) => {
        const day = e.sale?.issuedOn;
        if (e.kind !== 'sold' || e.uzumShopId === null || !uzumShopIds.includes(e.uzumShopId) || !e.sale || e.sale.net <= 0 || e.sale.payout === null || !day || day < from || day > to) return [];
        return [{ ref: e.externalRef, uzumShopId: e.uzumShopId, date: day, title: e.productTitle ?? e.skuTitle ?? '', units: e.sale.net, amount: e.sale.payout }];
      })
      .sort((a, b) => b.date.localeCompare(a.date) || (a.ref < b.ref ? 1 : -1))
      .slice(0, limit)
      .map(({ ref: _ref, ...x }) => x);
  }

  async revenueSince(uzumShopIds: number[], from: string): Promise<number> {
    let sum = 0;
    for (const e of this.s.uzumEvents.values()) if (e.kind === 'sold' && e.uzumShopId !== null && uzumShopIds.includes(e.uzumShopId) && e.date >= from) sum += e.sale?.revenue ?? 0;
    return sum;
  }

  async firstSaleDate(uzumShopIds: number[]): Promise<string | null> {
    let first: string | null = null;
    for (const e of this.s.uzumEvents.values()) {
      if (e.kind !== 'sold' || e.uzumShopId === null || !uzumShopIds.includes(e.uzumShopId)) continue;
      if ((e.sale?.net ?? (e.status === 'cancelled' ? 0 : e.quantity)) > 0 && (first === null || e.date < first)) first = e.date;
    }
    return first;
  }

  async saveUzumExpenses(list: UzumExpense[]): Promise<void> {
    for (const e of list) {
      const name = e.name ?? this.s.uzumExpenses.get(e.id)?.name;
      this.s.uzumExpenses.set(e.id, clone(name === undefined ? e : { ...e, name }));
    }
  }

  async listUzumExpenses(q: UzumExpenseFilter): Promise<UzumExpense[]> {
    const mine = (e: UzumExpense) => e.uzumShopId !== null && q.uzumShopIds.includes(e.uzumShopId);
    const all = [...this.s.uzumExpenses.values()];
    const sellers = new Set(all.filter(mine).map((e) => e.sellerId));
    return all
      .filter((e) => e.date >= q.from && e.date <= q.to && (mine(e) || (e.uzumShopId === null && sellers.has(e.sellerId))))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
      .map(clone);
  }

  // ---------- Sozlamalar ----------

  async getSetting(key: string): Promise<string | null> {
    return this.s.settings.get(key) ?? null;
  }

  async getSettings(keys: string[]): Promise<Map<string, string>> {
    return new Map(keys.flatMap((k) => (this.s.settings.get(k) != null ? [[k, this.s.settings.get(k)!] as const] : [])));
  }

  async setSetting(key: string, value: string | null): Promise<void> {
    this.s.settings.set(key, value);
  }

  // ---------- Foydalanuvchilar ----------

  async getUser(id: string): Promise<AppUser | null> {
    const u = this.s.users.get(id);
    return u ? clone(u) : null;
  }

  async findUserByTelegramId(telegramId: number): Promise<AppUser | null> {
    const u = [...this.s.users.values()].find((x) => x.telegramId === telegramId);
    return u ? clone(u) : null;
  }

  async saveTelegramUser(profile: TelegramProfile): Promise<AppUser> {
    const existing = [...this.s.users.values()].find((x) => x.telegramId === profile.telegramId);
    const now = this.now();
    const user: AppUser = existing
      ? { ...existing, ...profile, updatedAt: now }
      : { id: randomUUID(), ...profile, createdAt: now, updatedAt: now };
    this.s.users.set(user.id, user);
    return clone(user);
  }

  // ---------- Do'kon a'zoligi ----------

  private membershipsOf(userId: string): ShopMembership[] {
    return [...this.s.members.values()].filter((m) => m.userId === userId);
  }

  async listMemberships(userId: string): Promise<ShopMembership[]> {
    return this.membershipsOf(userId).map(clone);
  }

  async listShopMembers(shopId: string): Promise<ShopMembership[]> {
    return [...this.s.members.values()].filter((m) => m.shopId === shopId).map(clone);
  }

  async addShopMember(input: { shopId: string; userId: string; source: MembershipSource }): Promise<void> {
    if (!this.s.shops.has(input.shopId)) throw new Error(`Unknown shop ${input.shopId}`);
    if (!this.s.users.has(input.userId)) throw new Error(`Unknown user ${input.userId}`);
    const key = `${input.shopId}|${input.userId}`;
    const existing = this.s.members.get(key);
    if (existing) {
      if (input.source === 'owner') this.s.members.set(key, { ...existing, source: 'owner' });
      return;
    }
    this.s.members.set(key, { ...input, createdAt: this.now() });
  }

  async removeShopMember(shopId: string, userId: string): Promise<void> {
    this.s.members.delete(`${shopId}|${userId}`);
  }

  // ---------- Xodimlar ----------

  private staffWhere(ok: (s: StoredStaff) => boolean): StoredStaff[] {
    return [...this.s.staff.values()].filter(ok).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(clone);
  }

  async listStaff(ownerId: string): Promise<StoredStaff[]> {
    return this.staffWhere((s) => s.ownerId === ownerId);
  }

  async listStaffOf(userId: string): Promise<StoredStaff[]> {
    return this.staffWhere((s) => s.userId === userId);
  }

  async findStaffByInvite(inviteHash: string): Promise<StoredStaff | null> {
    return this.staffWhere((s) => s.inviteHash === inviteHash)[0] ?? null;
  }

  async saveStaff(row: StoredStaff): Promise<void> {
    this.s.staff.set(row.id, clone(row));
  }

  async acceptStaff(id: string, inviteHash: string, userId: string): Promise<boolean> {
    const s = this.s.staff.get(id);
    if (!s || s.userId !== null || s.inviteHash !== inviteHash) return false;
    this.s.staff.set(id, { ...s, userId, inviteHash: null, inviteUntil: null, updatedAt: this.now() });
    return true;
  }

  async deleteStaff(id: string): Promise<void> {
    this.s.staff.delete(id);
  }

  // ---------- Kirish so'rovlari ----------

  async createLoginRequest(input: Omit<LoginRequest, 'userId' | 'confirmedAt'>): Promise<void> {
    if (this.s.loginRequests.has(input.code)) throw new Error('UNIQUE constraint failed: login_requests.code');
    if ([...this.s.loginRequests.values()].some((r) => r.pollHash === input.pollHash)) {
      throw new Error('UNIQUE constraint failed: login_requests.poll_hash');
    }
    this.s.loginRequests.set(input.code, { ...input, userId: null, confirmedAt: null });
  }

  async getLoginRequest(code: string): Promise<LoginRequest | null> {
    const r = this.s.loginRequests.get(code);
    return r ? clone(r) : null;
  }

  async findLoginRequestByPoll(pollHash: string): Promise<LoginRequest | null> {
    const r = [...this.s.loginRequests.values()].find((x) => x.pollHash === pollHash);
    return r ? clone(r) : null;
  }

  async confirmLoginRequest(code: string, userId: string, confirmedAt: string): Promise<boolean> {
    const r = this.s.loginRequests.get(code);
    if (!r || r.userId !== null) return false;
    this.s.loginRequests.set(code, { ...r, userId, confirmedAt });
    return true;
  }

  async deleteLoginRequest(code: string): Promise<void> {
    this.s.loginRequests.delete(code);
  }

  async deleteLoginRequestsExpiredBefore(at: string): Promise<void> {
    for (const [code, r] of this.s.loginRequests) if (r.expiresAt < at) this.s.loginRequests.delete(code);
  }

  // ---------- Uzum kalitlari ----------

  async getUzumKey(userId: string): Promise<StoredUzumKey | null> {
    const k = this.s.uzumKeys.get(userId);
    return k ? clone(k) : null;
  }

  async listUzumKeys(): Promise<StoredUzumKey[]> {
    return [...this.s.uzumKeys.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .map(clone);
  }

  async saveUzumKey(userId: string, secret: string): Promise<StoredUzumKey> {
    if (!this.s.users.has(userId)) throw new Error(`Unknown user ${userId}`);
    const now = this.now();
    const key: StoredUzumKey = { id: randomUUID(), userId, secret, invalidAt: null, createdAt: now, updatedAt: now };
    this.s.uzumKeys.set(userId, key);
    return clone(key);
  }

  async deleteUzumKey(userId: string): Promise<void> {
    this.s.uzumKeys.delete(userId);
  }

  async setUzumKeyInvalid(id: string, invalidAt: string | null): Promise<void> {
    for (const [userId, k] of this.s.uzumKeys) {
      if (k.id === id) this.s.uzumKeys.set(userId, { ...k, invalidAt, updatedAt: this.now() });
    }
  }

  // ---------- Tranzaksiya ----------

  transaction<T>(fn: (repo: Repository) => Promise<T>): Promise<T> {
    // Xato bo'lsa, holatni qaytarish uchun nusxa olinadi.
    const run = async (): Promise<T> => {
      const snapshot = clone(this.s);
      try {
        return await fn(this.txView);
      } catch (err) {
        this.s = snapshot;
        throw err;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private readonly txView: Repository = new Proxy(this, {
    get: (target, prop, receiver) => {
      if (prop === 'transaction') return <T>(fn: (repo: Repository) => Promise<T>) => fn(receiver as Repository);
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
