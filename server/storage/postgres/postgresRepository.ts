// Postgres adapteri (Netlify DB / Neon yoki istalgan Postgres). Ilovaning qolgan qismi o'zgarmaydi —
// faqat `Repository` interfeysi amalga oshiriladi. Drayver alohida: serverda `pg`, testlarda PGlite.
import { randomUUID } from 'node:crypto';
import {
  includedReasons,
  normalizeCode,
  type Attribute,
  type Movement,
  type OrderCount,
  type Product,
  type SaleScheme,
  type Shop,
  type TakenSale,
  type UzumEvent,
  type UzumExpense,
  type UzumEventStatus,
  type UzumSku,
  type Variant,
} from '../../../domain/index.ts';
import { orderCountSql, SALE_COLUMNS, SUMMARY_COLUMNS, TAKEN, TAKEN_COLUMNS, toOrderCount, toTakenSale } from '../summarySql.ts';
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

/** Minimal SQL mijozi: `pg` Pool/Client ham, PGlite ham shunga mos keladi. */
export interface SqlClient {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

/** Drayver: oddiy so'rovlar va tranzaksiya (BEGIN … COMMIT bitta ulanishda). */
export interface PgDriver extends SqlClient {
  transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

type Row = Record<string, unknown>;

const SCHEMA_VERSION = 11;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  uzum_shop_id BIGINT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS shops_uzum ON shops(uzum_shop_id) WHERE uzum_shop_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL,
  low_stock_threshold INTEGER NOT NULL DEFAULT 10,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  uzum_product_id BIGINT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS products_shop ON products(shop_id);

CREATE TABLE IF NOT EXISTS variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  shop_id TEXT NOT NULL,
  code TEXT,
  code_norm TEXT,
  attributes JSONB NOT NULL DEFAULT '[]',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  uzum_sku_id BIGINT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS variants_product ON variants(product_id);
CREATE UNIQUE INDEX IF NOT EXISTS variants_code ON variants(shop_id, code_norm) WHERE code_norm IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS variants_uzum ON variants(uzum_sku_id) WHERE uzum_sku_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES variants(id),
  type TEXT NOT NULL CHECK (type IN ('received','to_uzum','sold','returned','written_off','adjustment','transfer')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  location TEXT CHECK (location IN ('own','uzum')),
  direction TEXT CHECK (direction IN ('increase','decrease')),
  counted_quantity INTEGER,
  note TEXT,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  voided_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','uzum')),
  source_label TEXT
);
CREATE INDEX IF NOT EXISTS movements_variant ON movements(variant_id);
CREATE INDEX IF NOT EXISTS movements_order ON movements(date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS uzum_skus (
  sku_id BIGINT PRIMARY KEY,
  shop_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  product_title TEXT NOT NULL,
  sku_title TEXT NOT NULL,
  article TEXT,
  seller_sku_code TEXT,
  barcode TEXT,
  characteristics TEXT,
  image TEXT,
  quantity_active INTEGER NOT NULL DEFAULT 0,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uzum_events (
  id TEXT PRIMARY KEY,
  external_ref TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('to_uzum','sold','returned')),
  uzum_shop_id BIGINT,
  location TEXT CHECK (location IN ('own')),
  uzum_sku_id BIGINT,
  sku_title TEXT,
  seller_sku_code TEXT,
  product_title TEXT,
  quantity INTEGER NOT NULL,
  date TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('applied','pending','unmatched','cancelled','ignored')),
  reason TEXT,
  variant_id TEXT,
  movement_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS uzum_events_status ON uzum_events(status);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  telegram_id BIGINT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT,
  username TEXT,
  language TEXT NOT NULL DEFAULT 'uz',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_members (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  source TEXT NOT NULL CHECK (source IN ('owner','uzum')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, user_id)
);
CREATE INDEX IF NOT EXISTS shop_members_user ON shop_members(user_id);

CREATE TABLE IF NOT EXISTS login_requests (
  code TEXT PRIMARY KEY,
  poll_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  user_id TEXT REFERENCES users(id),
  confirmed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uzum_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  secret TEXT NOT NULL,
  invalid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

/**
 * 3-versiya: bir nechta ombor va ko'chirish, tannarx va narx. Faqat yangi ustunlar (mavjud qatorlar o'zgarmaydi);
 * harakat turi cheklovi 'transfer' bilan kengaytiriladi. Faqat bir marta — versiya 3 dan kichik bo'lsa — bajariladi.
 */
const UPGRADE_3 = [
  'ALTER TABLE movements ADD COLUMN IF NOT EXISTS warehouse_id TEXT',
  'ALTER TABLE movements ADD COLUMN IF NOT EXISTS to_warehouse_id TEXT',
  'ALTER TABLE movements DROP CONSTRAINT IF EXISTS movements_type_check',
  "ALTER TABLE movements ADD CONSTRAINT movements_type_check CHECK (type IN ('received','to_uzum','sold','returned','written_off','adjustment','transfer'))",
  'ALTER TABLE variants ADD COLUMN IF NOT EXISTS cost_price BIGINT',
  'ALTER TABLE variants ADD COLUMN IF NOT EXISTS sale_price BIGINT',
  'ALTER TABLE uzum_skus ADD COLUMN IF NOT EXISTS price BIGINT',
  'ALTER TABLE uzum_skus ADD COLUMN IF NOT EXISTS purchase_price BIGINT',
  'ALTER TABLE uzum_skus ADD COLUMN IF NOT EXISTS commission DOUBLE PRECISION',
];

/** 4-versiya: sotuv bo'yicha berilgan/qaytgan son va summa (hisobotlar). Faqat yangi, bo'sh ustunlar — mavjud qatorlar o'zgarmaydi. */
const UPGRADE_4 = [
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS net_quantity INTEGER',
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS issued_quantity INTEGER',
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS returned_quantity INTEGER',
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS revenue BIGINT',
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS payout BIGINT',
];

/** 5-versiya: haqiqiy foyda — sotuvdagi komissiya va yetkazish, Uzumning boshqa xarajatlari. Faqat yangi ustun va jadval. */
const UPGRADE_5 = [
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS commission BIGINT',
  'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS logistics BIGINT',
  `CREATE TABLE IF NOT EXISTS uzum_expenses (
    id BIGINT PRIMARY KEY,
    seller_id BIGINT NOT NULL,
    uzum_shop_id BIGINT,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    amount BIGINT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS uzum_expenses_date ON uzum_expenses(date)',
];

/** 6-versiya: qaytish sabablari (JSON: Uzum matni → dona). Faqat yangi, bo'sh ustun. */
const UPGRADE_6 = ['ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS return_causes TEXT'];

/** 9-versiya: xaridor olgan kun (to'lovlar kalendari). Faqat yangi, bo'sh ustun. */
const UPGRADE_9 = ['ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS issued_on TEXT'];

/** 10-versiya: xarajat nomi va FBS/DBS belgisi (Moliya). Faqat yangi, bo'sh ustunlar. */
const UPGRADE_10 = ['ALTER TABLE uzum_expenses ADD COLUMN IF NOT EXISTS name TEXT', 'ALTER TABLE uzum_events ADD COLUMN IF NOT EXISTS scheme TEXT'];

/** 11-versiya: Uzumdan tashqari sotuv (qayerda va necha pulga). Faqat yangi, bo'sh ustunlar. */
const UPGRADE_11 = ['ALTER TABLE movements ADD COLUMN IF NOT EXISTS channel TEXT', 'ALTER TABLE movements ADD COLUMN IF NOT EXISTS price BIGINT'];

/** 7-versiya: xodimlar. Faqat yangi jadval. */
const UPGRADE_7 = [
  `CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    user_id TEXT REFERENCES users(id),
    name TEXT NOT NULL,
    sections TEXT NOT NULL,
    shop_ids TEXT NOT NULL,
    invite_hash TEXT UNIQUE,
    invite_until TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, user_id)
  )`,
  'CREATE INDEX IF NOT EXISTS staff_user ON staff(user_id)',
];

/** 8-versiya: tez o'qish uchun indekslar. Ma'lumot o'zgarmaydi. */
const UPGRADE_8 = [
  'CREATE INDEX IF NOT EXISTS uzum_events_shop_date ON uzum_events(uzum_shop_id, date)',
  'CREATE INDEX IF NOT EXISTS uzum_events_variant_date ON uzum_events(variant_id, date)',
  'CREATE INDEX IF NOT EXISTS uzum_skus_shop ON uzum_skus(shop_id)',
  'CREATE INDEX IF NOT EXISTS uzum_expenses_shop ON uzum_expenses(uzum_shop_id, date)',
  'CREATE INDEX IF NOT EXISTS login_requests_expires ON login_requests(expires_at)',
];

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Xodim qatori: ro'yxatlar JSON matn sifatida. */
const toStaff = (r: Row): StoredStaff => ({
  id: String(r.id),
  ownerId: String(r.owner_id),
  userId: str(r.user_id),
  name: String(r.name),
  sections: JSON.parse(String(r.sections)) as StoredStaff['sections'],
  shopIds: JSON.parse(String(r.shop_ids)) as string[],
  inviteHash: str(r.invite_hash),
  inviteUntil: str(r.invite_until),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});

function toShop(r: Row): Shop {
  return {
    id: String(r.id),
    name: String(r.name),
    uzumShopId: numOrNull(r.uzum_shop_id),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toProduct(r: Row): Product {
  return {
    id: String(r.id),
    shopId: String(r.shop_id),
    name: String(r.name),
    lowStockThreshold: Number(r.low_stock_threshold),
    archived: r.archived === true,
    uzumProductId: numOrNull(r.uzum_product_id),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toVariant(r: Row): Variant {
  const attrs = typeof r.attributes === 'string' ? JSON.parse(r.attributes) : r.attributes;
  return {
    id: String(r.id),
    productId: String(r.product_id),
    code: str(r.code),
    attributes: (attrs ?? []) as Attribute[],
    archived: r.archived === true,
    uzumSkuId: numOrNull(r.uzum_sku_id),
    costPrice: numOrNull(r.cost_price),
    salePrice: numOrNull(r.sale_price),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toMovement(r: Row): Movement {
  return {
    id: String(r.id),
    variantId: String(r.variant_id),
    type: r.type as Movement['type'],
    quantity: Number(r.quantity),
    location: str(r.location) as Movement['location'],
    direction: str(r.direction) as Movement['direction'],
    countedQuantity: numOrNull(r.counted_quantity),
    note: str(r.note),
    date: String(r.date),
    createdAt: String(r.created_at),
    voidedAt: str(r.voided_at),
    source: r.source as Movement['source'],
    sourceLabel: str(r.source_label),
    warehouseId: str(r.warehouse_id),
    toWarehouseId: str(r.to_warehouse_id),
    channel: str(r.channel) as Movement['channel'],
    price: numOrNull(r.price),
  };
}

function toUzumSku(r: Row): UzumSku {
  return {
    skuId: Number(r.sku_id),
    shopId: Number(r.shop_id),
    productId: Number(r.product_id),
    productTitle: String(r.product_title),
    skuTitle: String(r.sku_title),
    article: str(r.article),
    sellerSkuCode: str(r.seller_sku_code),
    barcode: str(r.barcode),
    characteristics: str(r.characteristics),
    image: str(r.image),
    quantityActive: Number(r.quantity_active),
    price: numOrNull(r.price),
    purchasePrice: numOrNull(r.purchase_price),
    commission: numOrNull(r.commission),
    archived: r.archived === true,
    updatedAt: String(r.updated_at),
  };
}

function toUzumEvent(r: Row): UzumEvent {
  return {
    id: String(r.id),
    externalRef: String(r.external_ref),
    kind: r.kind as UzumEvent['kind'],
    uzumShopId: numOrNull(r.uzum_shop_id),
    location: r.location === 'own' ? 'own' : null,
    uzumSkuId: numOrNull(r.uzum_sku_id),
    skuTitle: str(r.sku_title),
    sellerSkuCode: str(r.seller_sku_code),
    productTitle: str(r.product_title),
    quantity: Number(r.quantity),
    date: String(r.date),
    label: String(r.label),
    status: r.status as UzumEventStatus,
    reason: str(r.reason),
    variantId: str(r.variant_id),
    movementId: str(r.movement_id),
    sale: toSale(r),
    ...(r.scheme ? { scheme: r.scheme as SaleScheme } : {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toSale(r: Row): UzumEvent['sale'] {
  if (r.issued_quantity === null || r.issued_quantity === undefined) return null;
  return {
    net: Number(r.net_quantity ?? r.quantity),
    issued: Number(r.issued_quantity),
    returned: Number(r.returned_quantity ?? 0),
    revenue: numOrNull(r.revenue),
    payout: numOrNull(r.payout),
    commission: numOrNull(r.commission),
    logistics: numOrNull(r.logistics),
    causes: r.return_causes ? (JSON.parse(String(r.return_causes)) as Record<string, number>) : null,
    ...(r.issued_on ? { issuedOn: String(r.issued_on) } : {}),
  };
}

function toSaleRow(r: Row): SaleRow {
  return {
    id: String(r.id),
    kind: r.kind as UzumEvent['kind'],
    uzumShopId: numOrNull(r.uzum_shop_id),
    location: r.location === 'own' ? 'own' : null,
    uzumSkuId: numOrNull(r.uzum_sku_id),
    skuTitle: str(r.sku_title),
    sellerSkuCode: str(r.seller_sku_code),
    productTitle: str(r.product_title),
    quantity: Number(r.quantity),
    date: String(r.date),
    status: r.status as UzumEventStatus,
    reason: str(r.reason),
    variantId: str(r.variant_id),
    movementId: str(r.movement_id),
    sale: toSale(r),
  };
}

function toUzumExpense(r: Row): UzumExpense {
  return {
    id: Number(r.id),
    sellerId: Number(r.seller_id),
    uzumShopId: numOrNull(r.uzum_shop_id),
    date: String(r.date),
    kind: r.kind as UzumExpense['kind'],
    amount: Number(r.amount),
    ...(r.name != null ? { name: String(r.name) } : {}),
  };
}

function toUser(r: Row): AppUser {
  return {
    id: String(r.id),
    telegramId: Number(r.telegram_id),
    firstName: String(r.first_name),
    lastName: str(r.last_name),
    username: str(r.username),
    language: r.language === 'ru' ? 'ru' : 'uz',
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toMembership(r: Row): ShopMembership {
  return {
    shopId: String(r.shop_id),
    userId: String(r.user_id),
    source: r.source as MembershipSource,
    createdAt: String(r.created_at),
  };
}

function toLoginRequest(r: Row): LoginRequest {
  return {
    code: String(r.code),
    pollHash: String(r.poll_hash),
    expiresAt: String(r.expires_at),
    userId: str(r.user_id),
    confirmedAt: str(r.confirmed_at),
    createdAt: String(r.created_at),
  };
}

function toUzumKey(r: Row): StoredUzumKey {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    secret: String(r.secret),
    invalidAt: str(r.invalid_at),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

/** $1, $2 ... belgilari bilan WHERE yasovchi. */
class Params {
  values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
  list(vs: unknown[]): string {
    return vs.map((v) => this.add(v)).join(',');
  }
}

const COLUMN: Record<string, string> = {
  name: 'name',
  lowStockThreshold: 'low_stock_threshold',
  uzumProductId: 'uzum_product_id',
  archived: 'archived',
  uzumShopId: 'uzum_shop_id',
  code: 'code',
  attributes: 'attributes',
  uzumSkuId: 'uzum_sku_id',
  costPrice: 'cost_price',
  salePrice: 'sale_price',
};

export class PostgresRepository implements Repository {
  private migrated: Promise<void> | null = null;

  /** `client` — tranzaksiya ichida bog'langan mijoz; tashqarida — drayverning o'zi. */
  constructor(
    private readonly driver: PgDriver,
    private readonly client: SqlClient = driver,
    private readonly inTx = false,
  ) {}

  /** Jadvallarni yaratadi (bir marta). Birinchi so'rovdan oldin avtomatik chaqiriladi. */
  async migrate(): Promise<void> {
    if (this.inTx) return;
    this.migrated ??= (async () => {
      // Har sovuq ishga tushishda butun sxemani tekshirmaymiz: versiya joyida bo'lsa — bitta o'qish yetarli.
      const current = await this.driver.query<Row>(`SELECT value FROM settings WHERE key = 'schema.version'`).catch(() => null);
      if (Number(current?.rows[0]?.value ?? 0) >= SCHEMA_VERSION) return;
      await this.driver.transaction(async (c) => {
        // Bir vaqtda ishga tushgan bir nechta funksiya bir-biriga xalaqit bermasin.
        await c.query('SELECT pg_advisory_xact_lock(7710001)');
        for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await c.query(stmt);
        const stored = await c.query<Row>(`SELECT value FROM settings WHERE key = 'schema.version'`);
        const version = Number(stored.rows[0]?.value ?? 0);
        if (version < 3) for (const stmt of UPGRADE_3) await c.query(stmt);
        if (version < 4) for (const stmt of UPGRADE_4) await c.query(stmt);
        if (version < 5) for (const stmt of UPGRADE_5) await c.query(stmt);
        if (version < 6) for (const stmt of UPGRADE_6) await c.query(stmt);
        if (version < 7) for (const stmt of UPGRADE_7) await c.query(stmt);
        if (version < 8) for (const stmt of UPGRADE_8) await c.query(stmt);
        if (version < 9) for (const stmt of UPGRADE_9) await c.query(stmt);
        if (version < 10) for (const stmt of UPGRADE_10) await c.query(stmt);
        if (version < 11) for (const stmt of UPGRADE_11) await c.query(stmt);
        await c.query(`INSERT INTO settings (key, value) VALUES ('schema.version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [
          String(Math.max(version, SCHEMA_VERSION)),
        ]);
      });
    })().catch((err) => {
      this.migrated = null;
      throw err;
    });
    return this.migrated;
  }

  private async q(sql: string, params: unknown[] = []): Promise<Row[]> {
    await this.migrate();
    return (await this.client.query<Row>(sql, params)).rows;
  }

  private async one(sql: string, params: unknown[] = []): Promise<Row | undefined> {
    return (await this.q(sql, params))[0];
  }

  private now(): string {
    return new Date().toISOString();
  }

  private async update(table: string, id: string, patch: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<void> {
    const p = new Params();
    const sets: string[] = [];
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || !COLUMN[key]) continue;
      sets.push(`${COLUMN[key]} = ${p.add(key === 'attributes' ? JSON.stringify(value) : value)}`);
    }
    for (const [col, value] of Object.entries(extra)) sets.push(`${col} = ${p.add(value)}`);
    if (sets.length === 0) return;
    sets.push(`updated_at = ${p.add(this.now())}`);
    await this.q(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ${p.add(id)}`, p.values);
  }

  // ---------- Do'konlar ----------

  async listShops(filter: { userId?: string } = {}): Promise<Shop[]> {
    if (filter.userId !== undefined) {
      const sql = 'SELECT s.* FROM shops s JOIN shop_members m ON m.shop_id = s.id WHERE m.user_id = $1 ORDER BY s.created_at, s.id';
      return (await this.q(sql, [filter.userId])).map(toShop);
    }
    return (await this.q('SELECT * FROM shops ORDER BY created_at, id')).map(toShop);
  }

  async getShop(id: string): Promise<Shop | null> {
    const r = await this.one('SELECT * FROM shops WHERE id = $1', [id]);
    return r ? toShop(r) : null;
  }

  async findShopByUzumId(uzumShopId: number): Promise<Shop | null> {
    const r = await this.one('SELECT * FROM shops WHERE uzum_shop_id = $1', [uzumShopId]);
    return r ? toShop(r) : null;
  }

  async createShop(input: NewShop): Promise<Shop> {
    const id = randomUUID();
    const now = this.now();
    await this.q('INSERT INTO shops (id, name, uzum_shop_id, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)', [
      id,
      input.name,
      input.uzumShopId ?? null,
      now,
      now,
    ]);
    return (await this.getShop(id))!;
  }

  async updateShop(id: string, patch: Partial<NewShop>): Promise<Shop | null> {
    await this.update('shops', id, patch);
    return this.getShop(id);
  }

  // ---------- Kartochkalar ----------

  async listProducts(filter: ArchivedFilter = {}): Promise<Product[]> {
    const p = new Params();
    const where: string[] = [];
    if (!filter.includeArchived) where.push('archived = FALSE');
    if (filter.shopId) where.push(`shop_id = ${p.add(filter.shopId)}`);
    const sql = `SELECT * FROM products ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY lower(name), id`;
    return (await this.q(sql, p.values)).map(toProduct);
  }

  async getProduct(id: string): Promise<Product | null> {
    const r = await this.one('SELECT * FROM products WHERE id = $1', [id]);
    return r ? toProduct(r) : null;
  }

  async createProduct(input: NewProduct): Promise<Product> {
    const id = randomUUID();
    const now = this.now();
    await this.q(
      `INSERT INTO products (id, shop_id, name, low_stock_threshold, archived, uzum_product_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, FALSE, $5, $6, $7)`,
      [id, input.shopId, input.name, input.lowStockThreshold, input.uzumProductId ?? null, now, now],
    );
    return (await this.getProduct(id))!;
  }

  async updateProduct(id: string, patch: ProductPatch): Promise<Product | null> {
    await this.update('products', id, patch as Record<string, unknown>);
    return this.getProduct(id);
  }

  // ---------- Variantlar ----------

  async listVariants(filter: ArchivedFilter & { productId?: string } = {}): Promise<Variant[]> {
    const p = new Params();
    const where: string[] = [];
    if (!filter.includeArchived) where.push('archived = FALSE');
    if (filter.productId) where.push(`product_id = ${p.add(filter.productId)}`);
    if (filter.shopId) where.push(`shop_id = ${p.add(filter.shopId)}`);
    const sql = `SELECT * FROM variants ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at, id`;
    return (await this.q(sql, p.values)).map(toVariant);
  }

  async getVariant(id: string): Promise<Variant | null> {
    const r = await this.one('SELECT * FROM variants WHERE id = $1', [id]);
    return r ? toVariant(r) : null;
  }

  async findVariantByCode(shopId: string, code: string): Promise<Variant | null> {
    const norm = normalizeCode(code);
    if (!norm) return null;
    const r = await this.one('SELECT * FROM variants WHERE shop_id = $1 AND code_norm = $2', [shopId, norm]);
    return r ? toVariant(r) : null;
  }

  async findVariantByUzumSku(skuId: number): Promise<Variant | null> {
    const r = await this.one('SELECT * FROM variants WHERE uzum_sku_id = $1', [skuId]);
    return r ? toVariant(r) : null;
  }

  async createVariant(input: NewVariant): Promise<Variant> {
    const product = await this.getProduct(input.productId);
    if (!product) throw new Error(`Unknown product ${input.productId}`);
    const id = randomUUID();
    const now = this.now();
    await this.q(
      `INSERT INTO variants (id, product_id, shop_id, code, code_norm, attributes, archived, uzum_sku_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, $9)`,
      [
        id,
        input.productId,
        product.shopId,
        input.code,
        normalizeCode(input.code) || null,
        JSON.stringify(input.attributes),
        input.uzumSkuId ?? null,
        now,
        now,
      ],
    );
    return (await this.getVariant(id))!;
  }

  async updateVariant(id: string, patch: VariantPatch): Promise<Variant | null> {
    const extra = patch.code !== undefined ? { code_norm: normalizeCode(patch.code) || null } : {};
    await this.update('variants', id, patch as Record<string, unknown>, extra);
    return this.getVariant(id);
  }

  // ---------- Harakatlar ----------

  async listMovements(filter: MovementFilter = {}): Promise<Movement[]> {
    const p = new Params();
    const where: string[] = [];
    if (filter.variantIds) {
      if (filter.variantIds.length === 0) return [];
      where.push(`variant_id = ANY(${p.add(filter.variantIds)})`);
    }
    if (filter.types?.length) where.push(`type = ANY(${p.add(filter.types)})`);
    if (filter.includeVoided === false) where.push('voided_at IS NULL');
    if (filter.source) where.push(`source = ${p.add(filter.source)}`);
    if (filter.dateFrom) where.push(`date >= ${p.add(filter.dateFrom)}`);
    if (filter.dateTo) where.push(`date <= ${p.add(filter.dateTo)}`);
    let sql = `SELECT * FROM movements ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC`;
    if (filter.limit !== undefined) sql += ` LIMIT ${p.add(filter.limit)} OFFSET ${p.add(filter.offset ?? 0)}`;
    return (await this.q(sql, p.values)).map(toMovement);
  }

  async getMovement(id: string): Promise<Movement | null> {
    const r = await this.one('SELECT * FROM movements WHERE id = $1', [id]);
    return r ? toMovement(r) : null;
  }

  async getMovements(ids: string[]): Promise<Movement[]> {
    return ids.length ? (await this.q('SELECT * FROM movements WHERE id = ANY($1)', [ids])).map(toMovement) : [];
  }

  async stockSummaries(variantIds: string[]): Promise<Map<string, StockSummary>> {
    if (variantIds.length === 0) return new Map();
    const rows = await this.q(`SELECT ${SUMMARY_COLUMNS} FROM movements WHERE variant_id = ANY($1) GROUP BY variant_id`, [variantIds]);
    return new Map(rows.map((r) => [String(r.variant_id), { own: Number(r.own), uzum: Number(r.uzum), firstDate: str(r.first_date), lastAt: String(r.last_at) }]));
  }

  async insertMovement(input: NewMovement): Promise<Movement> {
    const id = randomUUID();
    await this.q(
      `INSERT INTO movements (id, variant_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at, source, source_label, warehouse_id, to_warehouse_id, channel, price)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULL, $11, $12, $13, $14, $15, $16)`,
      [
        id,
        input.variantId,
        input.type,
        input.quantity,
        input.location,
        input.direction,
        input.countedQuantity,
        input.note,
        input.date,
        this.now(),
        input.source ?? 'manual',
        input.sourceLabel ?? null,
        input.warehouseId ?? null,
        input.toWarehouseId ?? null,
        input.channel ?? null,
        input.price ?? null,
      ],
    );
    return (await this.getMovement(id))!;
  }

  async voidMovement(id: string, voidedAt: string): Promise<Movement | null> {
    await this.q('UPDATE movements SET voided_at = $1 WHERE id = $2 AND voided_at IS NULL', [voidedAt, id]);
    return this.getMovement(id);
  }

  async shopIdsOf(kind: OwnedKind, ids: string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (ids.length === 0) return result;
    const sql = {
      product: 'SELECT id, shop_id FROM products WHERE id = ANY($1)',
      variant: 'SELECT v.id AS id, p.shop_id AS shop_id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ANY($1)',
      movement:
        'SELECT m.id AS id, p.shop_id AS shop_id FROM movements m JOIN variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id WHERE m.id = ANY($1)',
    }[kind];
    for (const r of await this.q(sql, [ids])) if (r.shop_id != null) result.set(String(r.id), String(r.shop_id));
    return result;
  }

  // ---------- Uzum ----------

  async replaceUzumSkus(uzumShopIds: number[], skus: UzumSku[]): Promise<void> {
    const shopIds = [...new Set([...uzumShopIds, ...skus.map((s) => s.shopId)])];
    if (shopIds.length) await this.q('DELETE FROM uzum_skus WHERE shop_id = ANY($1)', [shopIds]);
    await this.saveUzumSkus(skus);
  }

  async setUzumPrices(prices: { skuId: number; price: number }[]): Promise<void> {
    if (prices.length === 0) return;
    await this.q('UPDATE uzum_skus AS s SET price = x.price FROM unnest($1::bigint[], $2::bigint[]) AS x(sku_id, price) WHERE s.sku_id = x.sku_id', [
      prices.map((p) => p.skuId),
      prices.map((p) => p.price),
    ]);
  }

  async saveUzumSkus(skus: UzumSku[]): Promise<void> {
    // Bo'laklab yoziladi — yuzlab SKU bitta so'rovda.
    for (let i = 0; i < skus.length; i += 200) {
      const p = new Params();
      const rows = skus.slice(i, i + 200).map(
        (s) =>
          `(${p.list([
            s.skuId,
            s.shopId,
            s.productId,
            s.productTitle,
            s.skuTitle,
            s.article,
            s.sellerSkuCode,
            s.barcode,
            s.characteristics,
            s.image,
            s.quantityActive,
            s.archived,
            s.updatedAt,
            s.price ?? null,
            s.purchasePrice ?? null,
            s.commission ?? null,
          ])})`,
      );
      await this.q(
        `INSERT INTO uzum_skus (sku_id, shop_id, product_id, product_title, sku_title, article, seller_sku_code, barcode, characteristics, image, quantity_active, archived, updated_at, price, purchase_price, commission)
         VALUES ${rows.join(',')}
         ON CONFLICT (sku_id) DO UPDATE SET
           shop_id = EXCLUDED.shop_id, product_id = EXCLUDED.product_id, product_title = EXCLUDED.product_title,
           sku_title = EXCLUDED.sku_title, article = EXCLUDED.article, seller_sku_code = EXCLUDED.seller_sku_code,
           barcode = EXCLUDED.barcode, characteristics = EXCLUDED.characteristics, image = EXCLUDED.image,
           quantity_active = EXCLUDED.quantity_active, archived = EXCLUDED.archived, updated_at = EXCLUDED.updated_at,
           price = EXCLUDED.price, purchase_price = EXCLUDED.purchase_price, commission = EXCLUDED.commission`,
        p.values,
      );
    }
  }

  async listUzumSkus(filter: { uzumShopIds?: number[] } = {}): Promise<UzumSku[]> {
    if (filter.uzumShopIds) {
      if (filter.uzumShopIds.length === 0) return [];
      return (await this.q('SELECT * FROM uzum_skus WHERE shop_id = ANY($1) ORDER BY product_title, sku_title', [filter.uzumShopIds])).map(toUzumSku);
    }
    return (await this.q('SELECT * FROM uzum_skus ORDER BY product_title, sku_title')).map(toUzumSku);
  }

  async getUzumEvent(externalRef: string): Promise<UzumEvent | null> {
    const r = await this.one('SELECT * FROM uzum_events WHERE external_ref = $1', [externalRef]);
    return r ? toUzumEvent(r) : null;
  }

  async getUzumEvents(externalRefs: string[]): Promise<UzumEvent[]> {
    return externalRefs.length ? (await this.q('SELECT * FROM uzum_events WHERE external_ref = ANY($1)', [externalRefs])).map(toUzumEvent) : [];
  }

  async listSales(filter: SaleFilter): Promise<SaleRow[]> {
    const p = new Params();
    const where = ["kind = 'sold'"];
    if (filter.uzumShopIds) where.push(`uzum_shop_id = ANY(${p.add(filter.uzumShopIds)})`);
    if (filter.variantIds) where.push(`variant_id = ANY(${p.add(filter.variantIds)})`);
    if (filter.dateFrom) where.push(`date >= ${p.add(filter.dateFrom)}`);
    if (filter.dateTo) where.push(`date <= ${p.add(filter.dateTo)}`);
    return (await this.q(`SELECT ${SALE_COLUMNS} FROM uzum_events WHERE ${where.join(' AND ')} ORDER BY date DESC, created_at DESC`, p.values)).map(toSaleRow);
  }

  async earlierSales(variantIds: string[], from: string, before: string): Promise<Map<string, EarlierSales>> {
    const result = new Map<string, EarlierSales>();
    if (variantIds.length === 0) return result;
    const params = [variantIds, from, before, includedReasons()];
    const scope = `kind = 'sold' AND variant_id = ANY($1) AND date >= $2 AND date < $3`;
    const [last, unwritten] = await Promise.all([
      this.q(
        `SELECT DISTINCT ON (variant_id) variant_id, date, quantity, net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics
         FROM uzum_events WHERE ${scope} AND issued_quantity IS NOT NULL AND COALESCE(net_quantity, quantity) > 0 AND revenue <> 0 AND commission IS NOT NULL AND logistics IS NOT NULL
           AND (status <> 'ignored' OR reason = ANY($4))
         ORDER BY variant_id, date DESC, created_at DESC`,
        params,
      ),
      this.q(
        `SELECT variant_id, MIN(date) AS d FROM uzum_events WHERE ${scope} AND quantity > 0
           AND ((status = 'ignored' AND reason = ANY($4)) OR (status = 'pending' AND movement_id IS NULL))
         GROUP BY variant_id`,
        params,
      ),
    ]);
    for (const r of last) result.set(String(r.variant_id), { last: { date: String(r.date), sale: toSale(r)! }, firstUnwritten: null });
    for (const r of unwritten) result.set(String(r.variant_id), { last: result.get(String(r.variant_id))?.last ?? null, firstUnwritten: String(r.d) });
    return result;
  }

  async listUzumEvents(filter: UzumEventFilter = {}): Promise<UzumEvent[]> {
    const p = new Params();
    const where: string[] = [];
    if (filter.statuses?.length) where.push(`status = ANY(${p.add(filter.statuses)})`);
    if (filter.variantId) where.push(`variant_id = ${p.add(filter.variantId)}`);
    if (filter.dateFrom) where.push(`date >= ${p.add(filter.dateFrom)}`);
    if (filter.uzumShopId !== undefined) where.push(`uzum_shop_id = ${p.add(filter.uzumShopId)}`);
    if (filter.uzumShopIds) {
      const parts: string[] = [];
      if (filter.uzumShopIds.length) parts.push(`uzum_shop_id = ANY(${p.add(filter.uzumShopIds)})`);
      if (filter.withoutShop) parts.push('uzum_shop_id IS NULL');
      where.push(parts.length ? `(${parts.join(' OR ')})` : 'FALSE');
    }
    let sql = `SELECT * FROM uzum_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC`;
    if (filter.limit !== undefined) sql += ` LIMIT ${p.add(filter.limit)}`;
    return (await this.q(sql, p.values)).map(toUzumEvent);
  }

  async saveUzumEvent(input: UzumEventInput): Promise<UzumEvent> {
    const now = this.now();
    await this.q(
      `INSERT INTO uzum_events (id, external_ref, kind, uzum_shop_id, location, uzum_sku_id, sku_title, seller_sku_code, product_title, quantity, date, label, status, reason, variant_id, movement_id, created_at, updated_at, net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics, return_causes, issued_on, scheme)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
       ON CONFLICT (external_ref) DO UPDATE SET
         kind = EXCLUDED.kind, uzum_shop_id = EXCLUDED.uzum_shop_id, location = EXCLUDED.location,
         uzum_sku_id = EXCLUDED.uzum_sku_id, sku_title = EXCLUDED.sku_title, seller_sku_code = EXCLUDED.seller_sku_code,
         product_title = EXCLUDED.product_title, quantity = EXCLUDED.quantity, date = EXCLUDED.date, label = EXCLUDED.label,
         status = EXCLUDED.status, reason = EXCLUDED.reason, variant_id = EXCLUDED.variant_id,
         movement_id = EXCLUDED.movement_id, updated_at = EXCLUDED.updated_at,
         net_quantity = EXCLUDED.net_quantity, issued_quantity = EXCLUDED.issued_quantity, returned_quantity = EXCLUDED.returned_quantity,
         revenue = EXCLUDED.revenue, payout = EXCLUDED.payout,
         commission = EXCLUDED.commission, logistics = EXCLUDED.logistics, return_causes = EXCLUDED.return_causes, issued_on = EXCLUDED.issued_on,
         scheme = COALESCE(EXCLUDED.scheme, uzum_events.scheme)`,
      [
        randomUUID(),
        input.externalRef,
        input.kind,
        input.uzumShopId,
        input.location,
        input.uzumSkuId,
        input.skuTitle,
        input.sellerSkuCode,
        input.productTitle,
        input.quantity,
        input.date,
        input.label,
        input.status,
        input.reason,
        input.variantId,
        input.movementId,
        now,
        input.sale?.net ?? null,
        input.sale?.issued ?? null,
        input.sale?.returned ?? null,
        input.sale?.revenue ?? null,
        input.sale?.payout ?? null,
        input.sale?.commission ?? null,
        input.sale?.logistics ?? null,
        input.sale?.causes ? JSON.stringify(input.sale.causes) : null,
        input.sale?.issuedOn ?? null,
        input.scheme ?? null,
      ],
    );
    return (await this.getUzumEvent(input.externalRef))!;
  }

  async savePastSales(list: UzumEventInput[]): Promise<void> {
    const now = this.now();
    const unique = [...new Map(list.map((e) => [e.externalRef, e])).values()];
    for (let i = 0; i < unique.length; i += 200) {
      const p = new Params();
      const rows = unique.slice(i, i + 200).map(
        (e) =>
          `(${p.list([randomUUID(), e.externalRef, e.kind, e.uzumShopId, e.location, e.uzumSkuId, e.skuTitle, e.sellerSkuCode, e.productTitle, e.quantity, e.date, e.label, e.status, e.reason, e.variantId, e.movementId, now, now, e.sale?.net ?? null, e.sale?.issued ?? null, e.sale?.returned ?? null, e.sale?.revenue ?? null, e.sale?.payout ?? null, e.sale?.commission ?? null, e.sale?.logistics ?? null, e.sale?.causes ? JSON.stringify(e.sale.causes) : null, e.sale?.issuedOn ?? null])})`,
      );
      // O'zgarmagan qator qayta yozilmaydi.
      await this.q(
        `INSERT INTO uzum_events AS x (id, external_ref, kind, uzum_shop_id, location, uzum_sku_id, sku_title, seller_sku_code, product_title, quantity, date, label, status, reason, variant_id, movement_id, created_at, updated_at, net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics, return_causes, issued_on)
         VALUES ${rows.join(',')}
         ON CONFLICT (external_ref) DO UPDATE SET
           date = EXCLUDED.date, updated_at = EXCLUDED.updated_at,
           quantity = CASE WHEN x.status = 'ignored' THEN EXCLUDED.quantity ELSE x.quantity END,
           variant_id = COALESCE(x.variant_id, EXCLUDED.variant_id),
           net_quantity = EXCLUDED.net_quantity, issued_quantity = EXCLUDED.issued_quantity, returned_quantity = EXCLUDED.returned_quantity,
           revenue = EXCLUDED.revenue, payout = EXCLUDED.payout, commission = EXCLUDED.commission, logistics = EXCLUDED.logistics, return_causes = EXCLUDED.return_causes, issued_on = EXCLUDED.issued_on
         WHERE x.kind = 'sold' AND (x.date, x.net_quantity, x.issued_quantity, x.returned_quantity, x.revenue, x.payout, x.commission, x.logistics, x.return_causes, x.issued_on, x.variant_id)
           IS DISTINCT FROM (EXCLUDED.date, EXCLUDED.net_quantity, EXCLUDED.issued_quantity, EXCLUDED.returned_quantity, EXCLUDED.revenue, EXCLUDED.payout, EXCLUDED.commission, EXCLUDED.logistics, EXCLUDED.return_causes, EXCLUDED.issued_on, COALESCE(x.variant_id, EXCLUDED.variant_id))`,
        p.values,
      );
    }
  }

  async countUzumEvents(uzumShopId: number): Promise<Partial<Record<UzumEventStatus, number>>> {
    const rows = await this.q('SELECT status, COUNT(*) AS n FROM uzum_events WHERE uzum_shop_id = $1 GROUP BY status', [uzumShopId]);
    return Object.fromEntries(rows.map((r) => [String(r.status), Number(r.n)]));
  }

  async payoutDays(uzumShopIds: number[], from: string, recent: string): Promise<PayoutRow[]> {
    if (uzumShopIds.length === 0) return [];
    const rows = await this.q(
      `SELECT CASE WHEN issued_quantity > 0 THEN 1 ELSE 0 END AS taken, issued_on, SUM(payout) AS total, SUM(net_quantity) AS units
       FROM uzum_events WHERE uzum_shop_id = ANY($1) AND kind = 'sold' AND net_quantity > 0 AND date >= $2 AND (issued_on IS NOT NULL OR date >= $3)
       GROUP BY 1, 2`,
      [uzumShopIds, from, recent],
    );
    return rows.map((r) => ({ taken: Number(r.taken) === 1, day: str(r.issued_on), sum: Number(r.total ?? 0), units: Number(r.units) }));
  }

  async markSaleSchemes(list: { externalRef: string; scheme: SaleScheme }[]): Promise<void> {
    for (const scheme of ['FBS', 'DBS'] as const) {
      const refs = list.filter((x) => x.scheme === scheme).map((x) => x.externalRef);
      if (refs.length) await this.q('UPDATE uzum_events SET scheme = $1 WHERE external_ref = ANY($2) AND scheme IS NULL', [scheme, refs]);
    }
  }

  async countOrders(uzumShopIds: number[], from: string, to: string): Promise<OrderCount[]> {
    if (uzumShopIds.length === 0) return [];
    const rows = await this.q(orderCountSql("split_part(external_ref, ':', 2)", 'uzum_shop_id = ANY($1) AND date >= $2 AND date <= $3'), [uzumShopIds, from, to]);
    return rows.map(toOrderCount);
  }

  async listTaken(uzumShopIds: number[], from: string, to: string, limit: number): Promise<TakenSale[]> {
    if (uzumShopIds.length === 0) return [];
    const rows = await this.q(`SELECT ${TAKEN_COLUMNS} FROM uzum_events WHERE uzum_shop_id = ANY($1) AND ${TAKEN} AND issued_on >= $2 AND issued_on <= $3 ORDER BY issued_on DESC, external_ref DESC LIMIT $4`, [uzumShopIds, from, to, limit]);
    return rows.map(toTakenSale);
  }

  async revenueSince(uzumShopIds: number[], from: string): Promise<number> {
    if (uzumShopIds.length === 0) return 0;
    const [row] = await this.q(`SELECT SUM(revenue) AS n FROM uzum_events WHERE uzum_shop_id = ANY($1) AND kind = 'sold' AND date >= $2`, [uzumShopIds, from]);
    return Number(row?.n ?? 0);
  }

  async firstSaleDate(uzumShopIds: number[]): Promise<string | null> {
    if (uzumShopIds.length === 0) return null;
    const [row] = await this.q(`SELECT MIN(date) AS d FROM uzum_events WHERE uzum_shop_id = ANY($1) AND kind = 'sold' AND COALESCE(net_quantity, CASE WHEN status = 'cancelled' THEN 0 ELSE quantity END) > 0`, [uzumShopIds]);
    return row?.d ? String(row.d) : null;
  }

  async saveUzumExpenses(list: UzumExpense[]): Promise<void> {
    // Bitta so'rovda bir id ikki marta kelsa, Postgres rad etadi — oxirgisi qoladi.
    const unique = [...new Map(list.map((e) => [e.id, e])).values()];
    for (let i = 0; i < unique.length; i += 200) {
      const p = new Params();
      const rows = unique.slice(i, i + 200).map((e) => `(${p.list([e.id, e.sellerId, e.uzumShopId, e.date, e.kind, e.amount, e.name ?? null])})`);
      // O'zgarmagan qator qayta yozilmaydi.
      await this.q(
        `INSERT INTO uzum_expenses AS x (id, seller_id, uzum_shop_id, date, kind, amount, name) VALUES ${rows.join(',')}
         ON CONFLICT (id) DO UPDATE SET seller_id = EXCLUDED.seller_id, uzum_shop_id = EXCLUDED.uzum_shop_id,
           date = EXCLUDED.date, kind = EXCLUDED.kind, amount = EXCLUDED.amount, name = COALESCE(EXCLUDED.name, x.name)
         WHERE (x.seller_id, x.uzum_shop_id, x.date, x.kind, x.amount, x.name)
           IS DISTINCT FROM (EXCLUDED.seller_id, EXCLUDED.uzum_shop_id, EXCLUDED.date, EXCLUDED.kind, EXCLUDED.amount, COALESCE(EXCLUDED.name, x.name))`,
        p.values,
      );
    }
  }

  async listUzumExpenses(q: UzumExpenseFilter): Promise<UzumExpense[]> {
    if (q.uzumShopIds.length === 0) return [];
    const rows = await this.q(
      `SELECT * FROM uzum_expenses WHERE date >= $1 AND date <= $2 AND (uzum_shop_id = ANY($3)
         OR (uzum_shop_id IS NULL AND seller_id IN (SELECT seller_id FROM uzum_expenses WHERE uzum_shop_id = ANY($3))))
       ORDER BY date, id`,
      [q.from, q.to, q.uzumShopIds],
    );
    return rows.map(toUzumExpense);
  }

  // ---------- Sozlamalar ----------

  async getSetting(key: string): Promise<string | null> {
    const r = await this.one('SELECT value FROM settings WHERE key = $1', [key]);
    return r ? str(r.value) : null;
  }

  async getSettings(keys: string[]): Promise<Map<string, string>> {
    if (keys.length === 0) return new Map();
    const rows = await this.q('SELECT key, value FROM settings WHERE key = ANY($1) AND value IS NOT NULL', [keys]);
    return new Map(rows.map((r) => [String(r.key), String(r.value)]));
  }

  async setSetting(key: string, value: string | null): Promise<void> {
    await this.q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
  }

  // ---------- Foydalanuvchilar ----------

  async getUser(id: string): Promise<AppUser | null> {
    const r = await this.one('SELECT * FROM users WHERE id = $1', [id]);
    return r ? toUser(r) : null;
  }

  async findUserByTelegramId(telegramId: number): Promise<AppUser | null> {
    const r = await this.one('SELECT * FROM users WHERE telegram_id = $1', [telegramId]);
    return r ? toUser(r) : null;
  }

  async saveTelegramUser(profile: TelegramProfile): Promise<AppUser> {
    const now = this.now();
    await this.q(
      `INSERT INTO users (id, telegram_id, first_name, last_name, username, language, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       ON CONFLICT (telegram_id) DO UPDATE SET
         first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, username = EXCLUDED.username,
         language = EXCLUDED.language, updated_at = EXCLUDED.updated_at`,
      [randomUUID(), profile.telegramId, profile.firstName, profile.lastName, profile.username, profile.language, now],
    );
    return (await this.findUserByTelegramId(profile.telegramId))!;
  }

  // ---------- Do'kon a'zoligi ----------

  async listMemberships(userId: string): Promise<ShopMembership[]> {
    return (await this.q('SELECT * FROM shop_members WHERE user_id = $1 ORDER BY created_at', [userId])).map(toMembership);
  }

  async listShopMembers(shopId: string): Promise<ShopMembership[]> {
    return (await this.q('SELECT * FROM shop_members WHERE shop_id = $1 ORDER BY created_at', [shopId])).map(toMembership);
  }

  async addShopMember(input: { shopId: string; userId: string; source: MembershipSource }): Promise<void> {
    await this.q(
      `INSERT INTO shop_members (shop_id, user_id, source, created_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (shop_id, user_id) DO UPDATE SET source = 'owner' WHERE EXCLUDED.source = 'owner'`,
      [input.shopId, input.userId, input.source, this.now()],
    );
  }

  async removeShopMember(shopId: string, userId: string): Promise<void> {
    await this.q('DELETE FROM shop_members WHERE shop_id = $1 AND user_id = $2', [shopId, userId]);
  }

  // ---------- Xodimlar ----------

  async listStaff(ownerId: string): Promise<StoredStaff[]> {
    return (await this.q('SELECT * FROM staff WHERE owner_id = $1 ORDER BY created_at, id', [ownerId])).map(toStaff);
  }

  async listStaffOf(userId: string): Promise<StoredStaff[]> {
    return (await this.q('SELECT * FROM staff WHERE user_id = $1 ORDER BY created_at, id', [userId])).map(toStaff);
  }

  async findStaffByInvite(inviteHash: string): Promise<StoredStaff | null> {
    const r = await this.one('SELECT * FROM staff WHERE invite_hash = $1', [inviteHash]);
    return r ? toStaff(r) : null;
  }

  async saveStaff(row: StoredStaff): Promise<void> {
    await this.q(
      `INSERT INTO staff (id, owner_id, user_id, name, sections, shop_ids, invite_hash, invite_until, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, sections = EXCLUDED.sections, shop_ids = EXCLUDED.shop_ids, invite_hash = EXCLUDED.invite_hash, invite_until = EXCLUDED.invite_until, updated_at = EXCLUDED.updated_at`,
      [row.id, row.ownerId, row.userId, row.name, JSON.stringify(row.sections), JSON.stringify(row.shopIds), row.inviteHash, row.inviteUntil, row.createdAt, row.updatedAt],
    );
  }

  async acceptStaff(id: string, inviteHash: string, userId: string): Promise<boolean> {
    const rows = await this.q(
      'UPDATE staff SET user_id = $3, invite_hash = NULL, invite_until = NULL, updated_at = $4 WHERE id = $1 AND invite_hash = $2 AND user_id IS NULL RETURNING id',
      [id, inviteHash, userId, this.now()],
    );
    return rows.length === 1;
  }

  async deleteStaff(id: string): Promise<void> {
    await this.q('DELETE FROM staff WHERE id = $1', [id]);
  }

  // ---------- Kirish so'rovlari ----------

  async createLoginRequest(input: Omit<LoginRequest, 'userId' | 'confirmedAt'>): Promise<void> {
    await this.q(
      'INSERT INTO login_requests (code, poll_hash, expires_at, user_id, confirmed_at, created_at) VALUES ($1, $2, $3, NULL, NULL, $4)',
      [input.code, input.pollHash, input.expiresAt, input.createdAt],
    );
  }

  async getLoginRequest(code: string): Promise<LoginRequest | null> {
    const r = await this.one('SELECT * FROM login_requests WHERE code = $1', [code]);
    return r ? toLoginRequest(r) : null;
  }

  async findLoginRequestByPoll(pollHash: string): Promise<LoginRequest | null> {
    const r = await this.one('SELECT * FROM login_requests WHERE poll_hash = $1', [pollHash]);
    return r ? toLoginRequest(r) : null;
  }

  async confirmLoginRequest(code: string, userId: string, confirmedAt: string): Promise<boolean> {
    const rows = await this.q(
      'UPDATE login_requests SET user_id = $1, confirmed_at = $2 WHERE code = $3 AND user_id IS NULL RETURNING code',
      [userId, confirmedAt, code],
    );
    return rows.length === 1;
  }

  async deleteLoginRequest(code: string): Promise<void> {
    await this.q('DELETE FROM login_requests WHERE code = $1', [code]);
  }

  async deleteLoginRequestsExpiredBefore(at: string): Promise<void> {
    await this.q('DELETE FROM login_requests WHERE expires_at < $1', [at]);
  }

  // ---------- Uzum kalitlari ----------

  async getUzumKey(userId: string): Promise<StoredUzumKey | null> {
    const r = await this.one('SELECT * FROM uzum_keys WHERE user_id = $1', [userId]);
    return r ? toUzumKey(r) : null;
  }

  async listUzumKeys(): Promise<StoredUzumKey[]> {
    return (await this.q('SELECT * FROM uzum_keys ORDER BY created_at, id')).map(toUzumKey);
  }

  async saveUzumKey(userId: string, secret: string): Promise<StoredUzumKey> {
    const now = this.now();
    await this.q('DELETE FROM uzum_keys WHERE user_id = $1', [userId]);
    await this.q('INSERT INTO uzum_keys (id, user_id, secret, invalid_at, created_at, updated_at) VALUES ($1, $2, $3, NULL, $4, $4)', [
      randomUUID(),
      userId,
      secret,
      now,
    ]);
    return (await this.getUzumKey(userId))!;
  }

  async deleteUzumKey(userId: string): Promise<void> {
    await this.q('DELETE FROM uzum_keys WHERE user_id = $1', [userId]);
  }

  async setUzumKeyInvalid(id: string, invalidAt: string | null): Promise<void> {
    await this.q('UPDATE uzum_keys SET invalid_at = $1, updated_at = $2 WHERE id = $3', [invalidAt, this.now(), id]);
  }

  // ---------- Tranzaksiya ----------

  async transaction<T>(fn: (repo: Repository) => Promise<T>, scope?: string | string[]): Promise<T> {
    if (this.inTx) return fn(this); // ichma-ich — o'sha tranzaksiyada
    await this.migrate();
    return this.driver.transaction(async (client) => {
      // Tekshirish va yozish orasida boshqa so'rov aralashmaydi (bir nechta Netlify funksiyasi bir vaqtda ishlasa ham
      // qoldiq manfiy bo'lmaydi). Nomlangan tranzaksiyalar umumiy qulfni "birga" oladi va faqat o'z nomida navbat kutadi;
      // nomsizi umumiy qulfni yakka oladi — u hammani kutadi va hamma uni kutadi.
      const names = scope === undefined ? [] : [...new Set(Array.isArray(scope) ? scope : [scope])].sort();
      if (names.length === 0) await client.query('SELECT pg_advisory_xact_lock(7710002)');
      else {
        await client.query('SELECT pg_advisory_xact_lock_shared(7710002)');
        for (const name of names) await client.query('SELECT pg_advisory_xact_lock(7710003, hashtext($1))', [name]);
      }
      return fn(new PostgresRepository(this.driver, client, true));
    });
  }

  async close(): Promise<void> {
    await this.driver.close?.();
  }
}
