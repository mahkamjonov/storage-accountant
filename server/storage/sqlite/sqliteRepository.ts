// SQLite adapteri. Node.js'ga o'rnatilgan `node:sqlite` ishlatiladi — qo'shimcha server yoki native modul kerak emas.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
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
  UserLanguage,
  UzumEventFilter,
  UzumEventInput,
  UzumExpenseFilter,
  VariantPatch,
} from '../repository.ts';
import { orderCountSql, SALE_COLUMNS, SUMMARY_COLUMNS, TAKEN, TAKEN_COLUMNS, toOrderCount, toTakenSale } from '../summarySql.ts';

type Row = Record<string, SQLInputValue>;
type Migration = string | ((db: DatabaseSync) => void);

const MIGRATIONS: Migration[] = [
  // 1 — MVP: mahsulot = bitta variant
  `
  CREATE TABLE products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    variant TEXT,
    sku TEXT,
    low_stock_threshold INTEGER NOT NULL DEFAULT 10,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    type TEXT NOT NULL CHECK (type IN ('received','to_uzum','sold','returned','written_off','adjustment')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    location TEXT CHECK (location IN ('own','uzum')),
    direction TEXT CHECK (direction IN ('increase','decrease')),
    counted_quantity INTEGER,
    note TEXT,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    voided_at TEXT
  );
  CREATE INDEX movements_product ON movements(product_id);
  CREATE INDEX movements_order ON movements(date DESC, created_at DESC);
  `,
  // 2 — kartochka + variantlar (SKU), Uzum sinxronlash
  `
  CREATE TABLE variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    code TEXT,
    code_norm TEXT,
    attributes TEXT NOT NULL DEFAULT '[]',
    archived INTEGER NOT NULL DEFAULT 0,
    uzum_sku_id INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX variants_product ON variants(product_id);
  CREATE UNIQUE INDEX variants_code ON variants(code_norm) WHERE code_norm IS NOT NULL;
  CREATE UNIQUE INDEX variants_uzum ON variants(uzum_sku_id) WHERE uzum_sku_id IS NOT NULL;

  -- Eski har bir mahsulot: kartochka + bitta variant (id bir xil — harakatlar o'z joyida qoladi).
  INSERT INTO variants (id, product_id, code, attributes, archived, created_at, updated_at)
  SELECT id, id, sku,
         CASE WHEN variant IS NULL OR trim(variant) = '' THEN '[]'
              ELSE json_array(json_object('name', 'Variant', 'value', variant)) END,
         archived, created_at, updated_at
  FROM products;

  ALTER TABLE products DROP COLUMN variant;
  ALTER TABLE products DROP COLUMN sku;
  ALTER TABLE products ADD COLUMN uzum_product_id INTEGER;

  CREATE TABLE movements_v2 (
    id TEXT PRIMARY KEY,
    variant_id TEXT NOT NULL REFERENCES variants(id),
    type TEXT NOT NULL CHECK (type IN ('received','to_uzum','sold','returned','written_off','adjustment')),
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
  INSERT INTO movements_v2 (id, variant_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at)
  SELECT id, product_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at FROM movements;
  DROP TABLE movements;
  ALTER TABLE movements_v2 RENAME TO movements;
  CREATE INDEX movements_variant ON movements(variant_id);
  CREATE INDEX movements_order ON movements(date DESC, created_at DESC);

  CREATE TABLE uzum_skus (
    sku_id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL,
    product_title TEXT NOT NULL,
    sku_title TEXT NOT NULL,
    article TEXT,
    seller_sku_code TEXT,
    barcode TEXT,
    characteristics TEXT,
    image TEXT,
    quantity_active INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE uzum_events (
    id TEXT PRIMARY KEY,
    external_ref TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('to_uzum','sold','returned')),
    uzum_sku_id INTEGER,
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
  CREATE INDEX uzum_events_status ON uzum_events(status);

  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  `,
  // 2b — artikullarni JS'dagi qoida bilan normallashtirish (SQLite upper() kirill harflarini o'zgartirmaydi)
  (db) => {
    const rows = db.prepare('SELECT id, code FROM variants WHERE code IS NOT NULL').all() as Row[];
    const update = db.prepare('UPDATE variants SET code_norm = ? WHERE id = ?');
    for (const r of rows) {
      const norm = normalizeCode(String(r.code));
      update.run(norm === '' ? null : norm, String(r.id));
    }
  },
  // 3 — do'konlar: har bir do'konning hisobi alohida; artikul do'kon ichida takrorlanmas
  `
  CREATE TABLE shops (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    uzum_shop_id INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX shops_uzum ON shops(uzum_shop_id) WHERE uzum_shop_id IS NOT NULL;
  ALTER TABLE products ADD COLUMN shop_id TEXT REFERENCES shops(id);
  CREATE INDEX products_shop ON products(shop_id);
  ALTER TABLE variants ADD COLUMN shop_id TEXT;
  DROP INDEX variants_code;
  CREATE UNIQUE INDEX variants_code ON variants(shop_id, code_norm) WHERE code_norm IS NOT NULL;
  ALTER TABLE uzum_skus ADD COLUMN shop_id INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE uzum_events ADD COLUMN uzum_shop_id INTEGER;
  ALTER TABLE uzum_events ADD COLUMN location TEXT CHECK (location IN ('own'));
  -- Sotuv hodisalari kaliti o'zgardi; harakatga aylanmagan eski hodisalar keyingi yangilashda qayta olinadi.
  DELETE FROM uzum_events WHERE movement_id IS NULL;
  DELETE FROM settings WHERE key LIKE 'uzum.fp.%';
  `,
  // 3b — mavjud mahsulotlar bo'lsa, ular "Asosiy do'kon"ga o'tadi
  (db) => {
    const { n } = db.prepare('SELECT count(*) AS n FROM products').get() as { n: number };
    if (Number(n) === 0) return;
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO shops (id, name, uzum_shop_id, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(id, "Asosiy do'kon", now, now);
    db.prepare('UPDATE products SET shop_id = ?').run(id);
    db.prepare('UPDATE variants SET shop_id = ?').run(id);
  },
  // 4 — ko'p foydalanuvchi: Telegram orqali kirish, do'kon a'zoligi, har kimning o'z Uzum kaliti (faqat yangi jadvallar)
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    telegram_id INTEGER NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT,
    username TEXT,
    language TEXT NOT NULL DEFAULT 'uz',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE shop_members (
    shop_id TEXT NOT NULL REFERENCES shops(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    source TEXT NOT NULL CHECK (source IN ('owner','uzum')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (shop_id, user_id)
  );
  CREATE INDEX shop_members_user ON shop_members(user_id);
  CREATE TABLE login_requests (
    code TEXT PRIMARY KEY,
    poll_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    user_id TEXT REFERENCES users(id),
    confirmed_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE uzum_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
    secret TEXT NOT NULL,
    invalid_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  // 5 — bir nechta ombor va ko'chirish; tannarx va narx. Faqat yangi ustunlar: mavjud yozuvlar o'z joyida qoladi
  // (harakatlar jadvali yangi tur uchun qayta quriladi — barcha qatorlar o'zgarishsiz ko'chiriladi). Qayta ishga tushsa ham xavfsiz.
  (db) => {
    const columns = (table: string) => new Set((db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).map((r) => String(r.name)));
    const ddl = String((db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'movements'").get() as Row).sql);
    if (!ddl.includes("'transfer'") || !columns('movements').has('warehouse_id')) {
      db.exec(`
        CREATE TABLE movements_v5 (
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
          source_label TEXT,
          warehouse_id TEXT,
          to_warehouse_id TEXT
        );
        INSERT INTO movements_v5 (id, variant_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at, source, source_label)
        SELECT id, variant_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at, source, source_label FROM movements;
        DROP TABLE movements;
        ALTER TABLE movements_v5 RENAME TO movements;
        CREATE INDEX movements_variant ON movements(variant_id);
        CREATE INDEX movements_order ON movements(date DESC, created_at DESC);
      `);
    }
    const add = (table: string, column: string, type: string) => {
      if (!columns(table).has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    };
    add('variants', 'cost_price', 'INTEGER');
    add('variants', 'sale_price', 'INTEGER');
    add('uzum_skus', 'price', 'INTEGER');
    add('uzum_skus', 'purchase_price', 'INTEGER');
    add('uzum_skus', 'commission', 'REAL');
  },
  // 6 — sotuv bo'yicha berilgan/qaytgan son va summa (hisobotlar). Faqat yangi, bo'sh ustunlar: mavjud yozuvlar o'zgarmaydi.
  (db) => {
    const have = new Set((db.prepare('PRAGMA table_info(uzum_events)').all() as Row[]).map((r) => String(r.name)));
    for (const column of ['net_quantity', 'issued_quantity', 'returned_quantity', 'revenue', 'payout']) {
      if (!have.has(column)) db.exec(`ALTER TABLE uzum_events ADD COLUMN ${column} INTEGER`);
    }
  },
  // 7 — haqiqiy foyda: sotuvdagi komissiya va yetkazish, Uzumning boshqa xarajatlari. Faqat yangi ustun va jadval.
  (db) => {
    const have = new Set((db.prepare('PRAGMA table_info(uzum_events)').all() as Row[]).map((r) => String(r.name)));
    for (const column of ['commission', 'logistics']) {
      if (!have.has(column)) db.exec(`ALTER TABLE uzum_events ADD COLUMN ${column} INTEGER`);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS uzum_expenses (
        id INTEGER PRIMARY KEY,
        seller_id INTEGER NOT NULL,
        uzum_shop_id INTEGER,
        date TEXT NOT NULL,
        kind TEXT NOT NULL,
        amount INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS uzum_expenses_date ON uzum_expenses(date);
    `);
  },
  // 8 — qaytish sabablari (JSON: Uzum matni → dona). Faqat yangi, bo'sh ustun.
  (db) => {
    const have = new Set((db.prepare('PRAGMA table_info(uzum_events)').all() as Row[]).map((r) => String(r.name)));
    if (!have.has('return_causes')) db.exec('ALTER TABLE uzum_events ADD COLUMN return_causes TEXT');
  },
  // 9 — xodimlar. Faqat yangi jadval.
  `
  CREATE TABLE IF NOT EXISTS staff (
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
  );
  CREATE INDEX IF NOT EXISTS staff_user ON staff(user_id);
  `,
  // 10 — tez o'qish uchun indekslar. Ma'lumot o'zgarmaydi.
  `
  CREATE INDEX IF NOT EXISTS uzum_events_shop_date ON uzum_events(uzum_shop_id, date);
  CREATE INDEX IF NOT EXISTS uzum_events_variant_date ON uzum_events(variant_id, date);
  CREATE INDEX IF NOT EXISTS uzum_skus_shop ON uzum_skus(shop_id);
  CREATE INDEX IF NOT EXISTS uzum_expenses_shop ON uzum_expenses(uzum_shop_id, date);
  CREATE INDEX IF NOT EXISTS login_requests_expires ON login_requests(expires_at);
  `,
  // 11 — xaridor olgan kun (to'lovlar kalendari). Faqat yangi, bo'sh ustun.
  (db) => {
    const have = new Set((db.prepare('PRAGMA table_info(uzum_events)').all() as Row[]).map((r) => String(r.name)));
    if (!have.has('issued_on')) db.exec('ALTER TABLE uzum_events ADD COLUMN issued_on TEXT');
  },
  // 12 — xarajat nomi va FBS/DBS belgisi (Moliya). Faqat yangi, bo'sh ustunlar.
  (db) => {
    const have = (table: string, column: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((r) => r.name === column);
    if (!have('uzum_expenses', 'name')) db.exec('ALTER TABLE uzum_expenses ADD COLUMN name TEXT');
    if (!have('uzum_events', 'scheme')) db.exec('ALTER TABLE uzum_events ADD COLUMN scheme TEXT');
  },
  // 13 — Uzumdan tashqari sotuv (qayerda va necha pulga). Faqat yangi, bo'sh ustunlar.
  (db) => {
    const have = new Set((db.prepare('PRAGMA table_info(movements)').all() as Row[]).map((r) => String(r.name)));
    if (!have.has('channel')) db.exec('ALTER TABLE movements ADD COLUMN channel TEXT');
    if (!have.has('price')) db.exec('ALTER TABLE movements ADD COLUMN price INTEGER');
  },
];

const nullableString = (v: SQLInputValue | undefined) => (v === null || v === undefined ? null : String(v));
const nullableNumber = (v: SQLInputValue | undefined) => (v === null || v === undefined ? null : Number(v));

/** Xodim qatori: ro'yxatlar JSON matn sifatida. */
const toStaff = (r: Row): StoredStaff => ({
  id: String(r.id),
  ownerId: String(r.owner_id),
  userId: nullableString(r.user_id),
  name: String(r.name),
  sections: JSON.parse(String(r.sections)) as StoredStaff['sections'],
  shopIds: JSON.parse(String(r.shop_ids)) as string[],
  inviteHash: nullableString(r.invite_hash),
  inviteUntil: nullableString(r.invite_until),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});

function toShop(r: Row): Shop {
  return {
    id: String(r.id),
    name: String(r.name),
    uzumShopId: nullableNumber(r.uzum_shop_id),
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
    archived: Number(r.archived) === 1,
    uzumProductId: nullableNumber(r.uzum_product_id),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toVariant(r: Row): Variant {
  return {
    id: String(r.id),
    productId: String(r.product_id),
    code: nullableString(r.code),
    attributes: JSON.parse(String(r.attributes)) as Attribute[],
    archived: Number(r.archived) === 1,
    uzumSkuId: nullableNumber(r.uzum_sku_id),
    costPrice: nullableNumber(r.cost_price),
    salePrice: nullableNumber(r.sale_price),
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
    location: nullableString(r.location) as Movement['location'],
    direction: nullableString(r.direction) as Movement['direction'],
    countedQuantity: nullableNumber(r.counted_quantity),
    note: nullableString(r.note),
    date: String(r.date),
    createdAt: String(r.created_at),
    voidedAt: nullableString(r.voided_at),
    source: r.source as Movement['source'],
    sourceLabel: nullableString(r.source_label),
    warehouseId: nullableString(r.warehouse_id),
    toWarehouseId: nullableString(r.to_warehouse_id),
    channel: nullableString(r.channel) as Movement['channel'],
    price: nullableNumber(r.price),
  };
}

function toUzumSku(r: Row): UzumSku {
  return {
    skuId: Number(r.sku_id),
    shopId: Number(r.shop_id),
    productId: Number(r.product_id),
    productTitle: String(r.product_title),
    skuTitle: String(r.sku_title),
    article: nullableString(r.article),
    sellerSkuCode: nullableString(r.seller_sku_code),
    barcode: nullableString(r.barcode),
    characteristics: nullableString(r.characteristics),
    image: nullableString(r.image),
    quantityActive: Number(r.quantity_active),
    price: nullableNumber(r.price),
    purchasePrice: nullableNumber(r.purchase_price),
    commission: nullableNumber(r.commission),
    archived: Number(r.archived) === 1,
    updatedAt: String(r.updated_at),
  };
}

function toUzumEvent(r: Row): UzumEvent {
  return {
    id: String(r.id),
    externalRef: String(r.external_ref),
    kind: r.kind as UzumEvent['kind'],
    uzumShopId: nullableNumber(r.uzum_shop_id),
    location: r.location === 'own' ? 'own' : null,
    uzumSkuId: nullableNumber(r.uzum_sku_id),
    skuTitle: nullableString(r.sku_title),
    sellerSkuCode: nullableString(r.seller_sku_code),
    productTitle: nullableString(r.product_title),
    quantity: Number(r.quantity),
    date: String(r.date),
    label: String(r.label),
    status: r.status as UzumEventStatus,
    reason: nullableString(r.reason),
    variantId: nullableString(r.variant_id),
    movementId: nullableString(r.movement_id),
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
    revenue: nullableNumber(r.revenue),
    payout: nullableNumber(r.payout),
    commission: nullableNumber(r.commission),
    logistics: nullableNumber(r.logistics),
    causes: r.return_causes ? (JSON.parse(String(r.return_causes)) as Record<string, number>) : null,
    ...(r.issued_on ? { issuedOn: String(r.issued_on) } : {}),
  };
}

function toSaleRow(r: Row): SaleRow {
  return {
    id: String(r.id),
    kind: r.kind as UzumEvent['kind'],
    uzumShopId: nullableNumber(r.uzum_shop_id),
    location: r.location === 'own' ? 'own' : null,
    uzumSkuId: nullableNumber(r.uzum_sku_id),
    skuTitle: nullableString(r.sku_title),
    sellerSkuCode: nullableString(r.seller_sku_code),
    productTitle: nullableString(r.product_title),
    quantity: Number(r.quantity),
    date: String(r.date),
    status: r.status as UzumEventStatus,
    reason: nullableString(r.reason),
    variantId: nullableString(r.variant_id),
    movementId: nullableString(r.movement_id),
    sale: toSale(r),
  };
}

function toUzumExpense(r: Row): UzumExpense {
  return {
    id: Number(r.id),
    sellerId: Number(r.seller_id),
    uzumShopId: nullableNumber(r.uzum_shop_id),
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
    lastName: nullableString(r.last_name),
    username: nullableString(r.username),
    language: (r.language === 'ru' ? 'ru' : 'uz') as UserLanguage,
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
    userId: nullableString(r.user_id),
    confirmedAt: nullableString(r.confirmed_at),
    createdAt: String(r.created_at),
  };
}

function toUzumKey(r: Row): StoredUzumKey {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    secret: String(r.secret),
    invalidAt: nullableString(r.invalid_at),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(',');

/** Patch'dagi aniqlangan maydonlardan "col = ?" ro'yxati. */
function buildSet(columns: Record<string, (v: unknown) => SQLInputValue>, patch: Record<string, unknown>) {
  const sets: string[] = [];
  const values: SQLInputValue[] = [];
  for (const [key, toSql] of Object.entries(columns)) {
    if (patch[key] === undefined) continue;
    sets.push(`${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)} = ?`);
    values.push(toSql(patch[key]));
  }
  return { sets, values };
}

const asIs = (v: unknown) => v as SQLInputValue;
const asBool = (v: unknown) => (v ? 1 : 0);

export class SqliteRepository implements Repository {
  private readonly db: DatabaseSync;
  /** Tranzaksiyalarni navbatga qo'yadi: bitta ulanishda bir vaqtda faqat bittasi. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(filePath: string) {
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  private migrate(): void {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    for (let v = version; v < MIGRATIONS.length; v++) {
      const step = MIGRATIONS[v]!;
      this.db.exec('BEGIN');
      try {
        if (typeof step === 'string') this.db.exec(step);
        else step(this.db);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }
  }

  private now(): string {
    return new Date().toISOString();
  }

  // ---------- Do'konlar ----------

  async listShops(filter: { userId?: string } = {}): Promise<Shop[]> {
    if (filter.userId !== undefined) {
      const sql = `SELECT s.* FROM shops s JOIN shop_members m ON m.shop_id = s.id WHERE m.user_id = ? ORDER BY s.created_at, s.rowid`;
      return (this.db.prepare(sql).all(filter.userId) as Row[]).map(toShop);
    }
    return (this.db.prepare('SELECT * FROM shops ORDER BY created_at, rowid').all() as Row[]).map(toShop);
  }

  async getShop(id: string): Promise<Shop | null> {
    const row = this.db.prepare('SELECT * FROM shops WHERE id = ?').get(id) as Row | undefined;
    return row ? toShop(row) : null;
  }

  async findShopByUzumId(uzumShopId: number): Promise<Shop | null> {
    const row = this.db.prepare('SELECT * FROM shops WHERE uzum_shop_id = ?').get(uzumShopId) as Row | undefined;
    return row ? toShop(row) : null;
  }

  async createShop(input: NewShop): Promise<Shop> {
    const id = randomUUID();
    const now = this.now();
    this.db
      .prepare('INSERT INTO shops (id, name, uzum_shop_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, input.name, input.uzumShopId ?? null, now, now);
    return (await this.getShop(id))!;
  }

  async updateShop(id: string, patch: Partial<NewShop>): Promise<Shop | null> {
    const { sets, values } = buildSet({ name: asIs, uzumShopId: asIs }, patch as Record<string, unknown>);
    if (sets.length > 0) {
      this.db.prepare(`UPDATE shops SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, this.now(), id);
    }
    return this.getShop(id);
  }

  // ---------- Kartochkalar ----------

  async listProducts(filter: ArchivedFilter = {}): Promise<Product[]> {
    const where: string[] = [];
    const values: SQLInputValue[] = [];
    if (!filter.includeArchived) where.push('archived = 0');
    if (filter.shopId) {
      where.push('shop_id = ?');
      values.push(filter.shopId);
    }
    const sql = `SELECT * FROM products ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY name COLLATE NOCASE`;
    return (this.db.prepare(sql).all(...values) as Row[]).map(toProduct);
  }

  async getProduct(id: string): Promise<Product | null> {
    const row = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Row | undefined;
    return row ? toProduct(row) : null;
  }

  async createProduct(input: NewProduct): Promise<Product> {
    const now = this.now();
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO products (id, shop_id, name, low_stock_threshold, archived, uzum_product_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(id, input.shopId, input.name, input.lowStockThreshold, input.uzumProductId ?? null, now, now);
    return (await this.getProduct(id))!;
  }

  async updateProduct(id: string, patch: ProductPatch): Promise<Product | null> {
    const { sets, values } = buildSet(
      { name: asIs, lowStockThreshold: asIs, uzumProductId: asIs, archived: asBool },
      patch as Record<string, unknown>,
    );
    if (sets.length > 0) {
      this.db.prepare(`UPDATE products SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, this.now(), id);
    }
    return this.getProduct(id);
  }

  // ---------- Variantlar ----------

  async listVariants(filter: ArchivedFilter & { productId?: string } = {}): Promise<Variant[]> {
    const where: string[] = [];
    const values: SQLInputValue[] = [];
    if (!filter.includeArchived) where.push('archived = 0');
    if (filter.productId) {
      where.push('product_id = ?');
      values.push(filter.productId);
    }
    if (filter.shopId) {
      where.push('shop_id = ?');
      values.push(filter.shopId);
    }
    const sql = `SELECT * FROM variants ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at, rowid`;
    return (this.db.prepare(sql).all(...values) as Row[]).map(toVariant);
  }

  async getVariant(id: string): Promise<Variant | null> {
    const row = this.db.prepare('SELECT * FROM variants WHERE id = ?').get(id) as Row | undefined;
    return row ? toVariant(row) : null;
  }

  async findVariantByCode(shopId: string, code: string): Promise<Variant | null> {
    const norm = normalizeCode(code);
    if (!norm) return null;
    const row = this.db.prepare('SELECT * FROM variants WHERE shop_id = ? AND code_norm = ?').get(shopId, norm) as Row | undefined;
    return row ? toVariant(row) : null;
  }

  async findVariantByUzumSku(skuId: number): Promise<Variant | null> {
    const row = this.db.prepare('SELECT * FROM variants WHERE uzum_sku_id = ?').get(skuId) as Row | undefined;
    return row ? toVariant(row) : null;
  }

  async createVariant(input: NewVariant): Promise<Variant> {
    const now = this.now();
    const id = randomUUID();
    const norm = normalizeCode(input.code) || null;
    const product = this.db.prepare('SELECT shop_id FROM products WHERE id = ?').get(input.productId) as Row | undefined;
    if (!product) throw new Error(`Unknown product ${input.productId}`);
    this.db
      .prepare(
        `INSERT INTO variants (id, product_id, shop_id, code, code_norm, attributes, archived, uzum_sku_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(id, input.productId, product.shop_id ?? null, input.code, norm, JSON.stringify(input.attributes), input.uzumSkuId ?? null, now, now);
    return (await this.getVariant(id))!;
  }

  async updateVariant(id: string, patch: VariantPatch): Promise<Variant | null> {
    const { sets, values } = buildSet(
      { code: asIs, attributes: (v) => JSON.stringify(v), uzumSkuId: asIs, archived: asBool, costPrice: asIs, salePrice: asIs },
      patch as Record<string, unknown>,
    );
    if (patch.code !== undefined) {
      sets.push('code_norm = ?');
      values.push(normalizeCode(patch.code) || null);
    }
    if (sets.length > 0) {
      this.db.prepare(`UPDATE variants SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, this.now(), id);
    }
    return this.getVariant(id);
  }

  // ---------- Harakatlar ----------

  async listMovements(filter: MovementFilter = {}): Promise<Movement[]> {
    const where: string[] = [];
    const values: SQLInputValue[] = [];
    if (filter.variantIds) {
      if (filter.variantIds.length === 0) return [];
      where.push(`variant_id IN (${filter.variantIds.map(() => '?').join(',')})`);
      values.push(...filter.variantIds);
    }
    if (filter.types && filter.types.length > 0) {
      where.push(`type IN (${filter.types.map(() => '?').join(',')})`);
      values.push(...filter.types);
    }
    if (filter.includeVoided === false) where.push('voided_at IS NULL');
    for (const [column, value] of [['source =', filter.source], ['date >=', filter.dateFrom], ['date <=', filter.dateTo]] as const) {
      if (!value) continue;
      where.push(`${column} ?`);
      values.push(value);
    }

    let sql = 'SELECT * FROM movements';
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ' ORDER BY date DESC, created_at DESC';
    if (filter.limit !== undefined) {
      sql += ' LIMIT ? OFFSET ?';
      values.push(filter.limit, filter.offset ?? 0);
    }
    return (this.db.prepare(sql).all(...values) as Row[]).map(toMovement);
  }

  async getMovement(id: string): Promise<Movement | null> {
    const row = this.db.prepare('SELECT * FROM movements WHERE id = ?').get(id) as Row | undefined;
    return row ? toMovement(row) : null;
  }

  /** `IN (…)` ro'yxatlari bo'laklab so'raladi: SQLite'da parametrlar soni cheklangan. */
  private chunked<T>(ids: readonly T[], read: (chunk: T[]) => Row[]): Row[] {
    const rows: Row[] = [];
    for (let i = 0; i < ids.length; i += 500) rows.push(...read(ids.slice(i, i + 500)));
    return rows;
  }

  async getMovements(ids: string[]): Promise<Movement[]> {
    return this.chunked(ids, (c) => this.db.prepare(`SELECT * FROM movements WHERE id IN (${placeholders(c.length)})`).all(...c) as Row[]).map(toMovement);
  }

  async stockSummaries(variantIds: string[]): Promise<Map<string, StockSummary>> {
    const rows = this.chunked(variantIds, (c) => this.db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM movements WHERE variant_id IN (${placeholders(c.length)}) GROUP BY variant_id`).all(...c) as Row[]);
    return new Map(rows.map((r) => [String(r.variant_id), { own: Number(r.own), uzum: Number(r.uzum), firstDate: nullableString(r.first_date), lastAt: String(r.last_at) }]));
  }

  async insertMovement(input: NewMovement): Promise<Movement> {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO movements (id, variant_id, type, quantity, location, direction, counted_quantity, note, date, created_at, voided_at, source, source_label, warehouse_id, to_warehouse_id, channel, price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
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
      );
    return (await this.getMovement(id))!;
  }

  async voidMovement(id: string, voidedAt: string): Promise<Movement | null> {
    this.db.prepare('UPDATE movements SET voided_at = ? WHERE id = ? AND voided_at IS NULL').run(voidedAt, id);
    return this.getMovement(id);
  }

  async shopIdsOf(kind: OwnedKind, ids: string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const sql = {
      product: 'SELECT id, shop_id FROM products WHERE id IN',
      variant: 'SELECT v.id AS id, p.shop_id AS shop_id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id IN',
      movement:
        'SELECT m.id AS id, p.shop_id AS shop_id FROM movements m JOIN variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id WHERE m.id IN',
    }[kind];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const r of this.db.prepare(`${sql} (${placeholders(chunk.length)})`).all(...chunk) as Row[]) {
        if (r.shop_id !== null && r.shop_id !== undefined) result.set(String(r.id), String(r.shop_id));
      }
    }
    return result;
  }

  // ---------- Uzum ----------

  async replaceUzumSkus(uzumShopIds: number[], skus: UzumSku[]): Promise<void> {
    const shopIds = [...new Set([...uzumShopIds, ...skus.map((s) => s.shopId)])];
    if (shopIds.length) this.db.prepare(`DELETE FROM uzum_skus WHERE shop_id IN (${placeholders(shopIds.length)})`).run(...shopIds);
    await this.saveUzumSkus(skus);
  }

  async setUzumPrices(prices: { skuId: number; price: number }[]): Promise<void> {
    const update = this.db.prepare('UPDATE uzum_skus SET price = ? WHERE sku_id = ?');
    for (const p of prices) update.run(p.price, p.skuId);
  }

  async saveUzumSkus(skus: UzumSku[]): Promise<void> {
    const insert = this.db.prepare(
      `INSERT INTO uzum_skus (sku_id, shop_id, product_id, product_title, sku_title, article, seller_sku_code, barcode, characteristics, image, quantity_active, archived, updated_at, price, purchase_price, commission)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(sku_id) DO UPDATE SET
         shop_id = excluded.shop_id, product_id = excluded.product_id, product_title = excluded.product_title,
         sku_title = excluded.sku_title, article = excluded.article, seller_sku_code = excluded.seller_sku_code,
         barcode = excluded.barcode, characteristics = excluded.characteristics, image = excluded.image,
         quantity_active = excluded.quantity_active, archived = excluded.archived, updated_at = excluded.updated_at,
         price = excluded.price, purchase_price = excluded.purchase_price, commission = excluded.commission`,
    );
    for (const s of skus) {
      insert.run(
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
        s.archived ? 1 : 0,
        s.updatedAt,
        s.price ?? null,
        s.purchasePrice ?? null,
        s.commission ?? null,
      );
    }
  }

  async listUzumSkus(filter: { uzumShopIds?: number[] } = {}): Promise<UzumSku[]> {
    if (filter.uzumShopIds) {
      if (filter.uzumShopIds.length === 0) return [];
      const sql = `SELECT * FROM uzum_skus WHERE shop_id IN (${placeholders(filter.uzumShopIds.length)}) ORDER BY product_title, sku_title`;
      return (this.db.prepare(sql).all(...filter.uzumShopIds) as Row[]).map(toUzumSku);
    }
    return (this.db.prepare('SELECT * FROM uzum_skus ORDER BY product_title, sku_title').all() as Row[]).map(toUzumSku);
  }

  async getUzumEvent(externalRef: string): Promise<UzumEvent | null> {
    const row = this.db.prepare('SELECT * FROM uzum_events WHERE external_ref = ?').get(externalRef) as Row | undefined;
    return row ? toUzumEvent(row) : null;
  }

  async getUzumEvents(externalRefs: string[]): Promise<UzumEvent[]> {
    return this.chunked(externalRefs, (c) => this.db.prepare(`SELECT * FROM uzum_events WHERE external_ref IN (${placeholders(c.length)})`).all(...c) as Row[]).map(toUzumEvent);
  }

  async listSales(filter: SaleFilter): Promise<SaleRow[]> {
    const where = ["kind = 'sold'"];
    const values: SQLInputValue[] = [];
    if (filter.uzumShopIds) {
      where.push(`uzum_shop_id IN (${placeholders(filter.uzumShopIds.length)})`);
      values.push(...filter.uzumShopIds);
    }
    if (filter.variantIds) {
      // Butun ro'yxat bitta JSON parametrda: tartib umumiy bo'lib qoladi.
      where.push('variant_id IN (SELECT value FROM json_each(?))');
      values.push(JSON.stringify(filter.variantIds));
    }
    for (const [column, value] of [['date >=', filter.dateFrom], ['date <=', filter.dateTo]] as const) {
      if (!value) continue;
      where.push(`${column} ?`);
      values.push(value);
    }
    return (this.db.prepare(`SELECT ${SALE_COLUMNS} FROM uzum_events WHERE ${where.join(' AND ')} ORDER BY date DESC, created_at DESC`).all(...values) as Row[]).map(toSaleRow);
  }

  async earlierSales(variantIds: string[], from: string, before: string): Promise<Map<string, EarlierSales>> {
    const result = new Map<string, EarlierSales>();
    const reasons = includedReasons();
    const ok = `reason IN (${placeholders(reasons.length)})`;
    const scope = `kind = 'sold' AND variant_id IN (SELECT value FROM json_each(?)) AND date >= ? AND date < ?`;
    const params = [JSON.stringify(variantIds), from, before, ...reasons];
    const last = this.db
      .prepare(
        `SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY variant_id ORDER BY date DESC, created_at DESC) AS rn
           FROM uzum_events WHERE ${scope} AND issued_quantity IS NOT NULL AND COALESCE(net_quantity, quantity) > 0 AND revenue <> 0 AND commission IS NOT NULL AND logistics IS NOT NULL
             AND (status <> 'ignored' OR ${ok})) WHERE rn = 1`,
      )
      .all(...params) as Row[];
    const unwritten = this.db
      .prepare(
        `SELECT variant_id, MIN(date) AS d FROM uzum_events WHERE ${scope} AND quantity > 0
           AND ((status = 'ignored' AND ${ok}) OR (status = 'pending' AND movement_id IS NULL)) GROUP BY variant_id`,
      )
      .all(...params) as Row[];
    for (const r of last) result.set(String(r.variant_id), { last: { date: String(r.date), sale: toSale(r)! }, firstUnwritten: null });
    for (const r of unwritten) result.set(String(r.variant_id), { last: result.get(String(r.variant_id))?.last ?? null, firstUnwritten: String(r.d) });
    return result;
  }

  async listUzumEvents(filter: UzumEventFilter = {}): Promise<UzumEvent[]> {
    const where: string[] = [];
    const values: SQLInputValue[] = [];
    if (filter.statuses?.length) {
      where.push(`status IN (${filter.statuses.map(() => '?').join(',')})`);
      values.push(...filter.statuses);
    }
    if (filter.variantId) {
      where.push('variant_id = ?');
      values.push(filter.variantId);
    }
    if (filter.dateFrom) {
      where.push('date >= ?');
      values.push(filter.dateFrom);
    }
    if (filter.uzumShopId !== undefined) {
      where.push('uzum_shop_id = ?');
      values.push(filter.uzumShopId);
    }
    if (filter.uzumShopIds) {
      const parts: string[] = [];
      if (filter.uzumShopIds.length) {
        parts.push(`uzum_shop_id IN (${placeholders(filter.uzumShopIds.length)})`);
        values.push(...filter.uzumShopIds);
      }
      if (filter.withoutShop) parts.push('uzum_shop_id IS NULL');
      where.push(parts.length ? `(${parts.join(' OR ')})` : '0');
    }
    let sql = `SELECT * FROM uzum_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC`;
    if (filter.limit !== undefined) {
      sql += ' LIMIT ?';
      values.push(filter.limit);
    }
    return (this.db.prepare(sql).all(...values) as Row[]).map(toUzumEvent);
  }

  async saveUzumEvent(input: UzumEventInput): Promise<UzumEvent> {
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO uzum_events (id, external_ref, kind, uzum_shop_id, location, uzum_sku_id, sku_title, seller_sku_code, product_title, quantity, date, label, status, reason, variant_id, movement_id, created_at, updated_at, net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics, return_causes, issued_on, scheme)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(external_ref) DO UPDATE SET
           kind = excluded.kind, uzum_shop_id = excluded.uzum_shop_id, location = excluded.location,
           uzum_sku_id = excluded.uzum_sku_id, sku_title = excluded.sku_title,
           seller_sku_code = excluded.seller_sku_code, product_title = excluded.product_title,
           quantity = excluded.quantity, date = excluded.date, label = excluded.label, status = excluded.status,
           reason = excluded.reason, variant_id = excluded.variant_id, movement_id = excluded.movement_id,
           updated_at = excluded.updated_at, net_quantity = excluded.net_quantity, issued_quantity = excluded.issued_quantity,
           returned_quantity = excluded.returned_quantity, revenue = excluded.revenue, payout = excluded.payout,
           commission = excluded.commission, logistics = excluded.logistics, return_causes = excluded.return_causes, issued_on = excluded.issued_on,
           scheme = COALESCE(excluded.scheme, scheme)`,
      )
      .run(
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
      );
    return (await this.getUzumEvent(input.externalRef))!;
  }

  async savePastSales(list: UzumEventInput[]): Promise<void> {
    const now = this.now();
    const stmt = this.db.prepare(
      `INSERT INTO uzum_events AS x (id, external_ref, kind, uzum_shop_id, location, uzum_sku_id, sku_title, seller_sku_code, product_title, quantity, date, label, status, reason, variant_id, movement_id, created_at, updated_at, net_quantity, issued_quantity, returned_quantity, revenue, payout, commission, logistics, return_causes, issued_on)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(external_ref) DO UPDATE SET
           date = excluded.date, updated_at = excluded.updated_at,
           quantity = CASE WHEN x.status = 'ignored' THEN excluded.quantity ELSE x.quantity END,
           variant_id = COALESCE(x.variant_id, excluded.variant_id),
           net_quantity = excluded.net_quantity, issued_quantity = excluded.issued_quantity, returned_quantity = excluded.returned_quantity,
           revenue = excluded.revenue, payout = excluded.payout, commission = excluded.commission, logistics = excluded.logistics, return_causes = excluded.return_causes, issued_on = excluded.issued_on
         WHERE x.kind = 'sold'`,
    );
    for (const e of list) stmt.run(randomUUID(), e.externalRef, e.kind, e.uzumShopId, e.location, e.uzumSkuId, e.skuTitle, e.sellerSkuCode, e.productTitle, e.quantity, e.date, e.label, e.status, e.reason, e.variantId, e.movementId, now, now, e.sale?.net ?? null, e.sale?.issued ?? null, e.sale?.returned ?? null, e.sale?.revenue ?? null, e.sale?.payout ?? null, e.sale?.commission ?? null, e.sale?.logistics ?? null, e.sale?.causes ? JSON.stringify(e.sale.causes) : null, e.sale?.issuedOn ?? null);
  }

  async countUzumEvents(uzumShopId: number): Promise<Partial<Record<UzumEventStatus, number>>> {
    const rows = this.db.prepare('SELECT status, COUNT(*) AS n FROM uzum_events WHERE uzum_shop_id = ? GROUP BY status').all(uzumShopId);
    return Object.fromEntries(rows.map((r) => [String(r.status), Number(r.n)]));
  }

  async payoutDays(uzumShopIds: number[], from: string, recent: string): Promise<PayoutRow[]> {
    if (uzumShopIds.length === 0) return [];
    const rows = this.db
      .prepare(`SELECT CASE WHEN issued_quantity > 0 THEN 1 ELSE 0 END AS taken, issued_on, SUM(payout) AS total, SUM(net_quantity) AS units
       FROM uzum_events WHERE uzum_shop_id IN (${placeholders(uzumShopIds.length)}) AND kind = 'sold' AND net_quantity > 0 AND date >= ? AND (issued_on IS NOT NULL OR date >= ?)
       GROUP BY 1, 2`)
      .all(...uzumShopIds, from, recent) as Row[];
    return rows.map((r) => ({ taken: Number(r.taken) === 1, day: nullableString(r.issued_on), sum: Number(r.total ?? 0), units: Number(r.units) }));
  }

  async markSaleSchemes(list: { externalRef: string; scheme: SaleScheme }[]): Promise<void> {
    const stmt = this.db.prepare('UPDATE uzum_events SET scheme = ? WHERE external_ref = ? AND scheme IS NULL');
    for (const x of list) stmt.run(x.scheme, x.externalRef);
  }

  async countOrders(uzumShopIds: number[], from: string, to: string): Promise<OrderCount[]> {
    if (uzumShopIds.length === 0) return [];
    const order = "substr(external_ref, 7, instr(substr(external_ref, 7), ':') - 1)";
    return (this.db.prepare(orderCountSql(order, `uzum_shop_id IN (${placeholders(uzumShopIds.length)}) AND date >= ? AND date <= ?`)).all(...uzumShopIds, from, to) as Row[]).map(toOrderCount);
  }

  async listTaken(uzumShopIds: number[], from: string, to: string, limit: number): Promise<TakenSale[]> {
    if (uzumShopIds.length === 0) return [];
    const rows = this.db
      .prepare(`SELECT ${TAKEN_COLUMNS} FROM uzum_events WHERE uzum_shop_id IN (${placeholders(uzumShopIds.length)}) AND ${TAKEN} AND issued_on >= ? AND issued_on <= ? ORDER BY issued_on DESC, external_ref DESC LIMIT ?`)
      .all(...uzumShopIds, from, to, limit) as Row[];
    return rows.map(toTakenSale);
  }

  async revenueSince(uzumShopIds: number[], from: string): Promise<number> {
    if (uzumShopIds.length === 0) return 0;
    const row = this.db.prepare(`SELECT SUM(revenue) AS n FROM uzum_events WHERE uzum_shop_id IN (${placeholders(uzumShopIds.length)}) AND kind = 'sold' AND date >= ?`).get(...uzumShopIds, from);
    return Number(row?.n ?? 0);
  }

  async firstSaleDate(uzumShopIds: number[]): Promise<string | null> {
    if (uzumShopIds.length === 0) return null;
    const row = this.db.prepare(`SELECT MIN(date) AS d FROM uzum_events WHERE uzum_shop_id IN (${placeholders(uzumShopIds.length)}) AND kind = 'sold' AND COALESCE(net_quantity, CASE WHEN status = 'cancelled' THEN 0 ELSE quantity END) > 0`).get(...uzumShopIds);
    return row?.d ? String(row.d) : null;
  }

  async saveUzumExpenses(list: UzumExpense[]): Promise<void> {
    const stmt = this.db.prepare(
      `INSERT INTO uzum_expenses (id, seller_id, uzum_shop_id, date, kind, amount, name) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET seller_id = excluded.seller_id, uzum_shop_id = excluded.uzum_shop_id,
         date = excluded.date, kind = excluded.kind, amount = excluded.amount, name = COALESCE(excluded.name, name)`,
    );
    for (const e of list) stmt.run(e.id, e.sellerId, e.uzumShopId, e.date, e.kind, e.amount, e.name ?? null);
  }

  async listUzumExpenses(q: UzumExpenseFilter): Promise<UzumExpense[]> {
    if (q.uzumShopIds.length === 0) return [];
    const ids = placeholders(q.uzumShopIds.length);
    const rows = this.db
      .prepare(
        `SELECT * FROM uzum_expenses WHERE date >= ? AND date <= ? AND (uzum_shop_id IN (${ids})
           OR (uzum_shop_id IS NULL AND seller_id IN (SELECT seller_id FROM uzum_expenses WHERE uzum_shop_id IN (${ids}))))
         ORDER BY date, id`,
      )
      .all(q.from, q.to, ...q.uzumShopIds, ...q.uzumShopIds) as Row[];
    return rows.map(toUzumExpense);
  }

  // ---------- Sozlamalar ----------

  async getSetting(key: string): Promise<string | null> {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined;
    return row ? nullableString(row.value) : null;
  }

  async getSettings(keys: string[]): Promise<Map<string, string>> {
    const rows = this.chunked(keys, (c) => this.db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders(c.length)}) AND value IS NOT NULL`).all(...c) as Row[]);
    return new Map(rows.map((r) => [String(r.key), String(r.value)]));
  }

  async setSetting(key: string, value: string | null): Promise<void> {
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value);
  }

  // ---------- Foydalanuvchilar ----------

  async getUser(id: string): Promise<AppUser | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
    return row ? toUser(row) : null;
  }

  async findUserByTelegramId(telegramId: number): Promise<AppUser | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(telegramId) as Row | undefined;
    return row ? toUser(row) : null;
  }

  async saveTelegramUser(profile: TelegramProfile): Promise<AppUser> {
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO users (id, telegram_id, first_name, last_name, username, language, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(telegram_id) DO UPDATE SET
           first_name = excluded.first_name, last_name = excluded.last_name, username = excluded.username,
           language = excluded.language, updated_at = excluded.updated_at`,
      )
      .run(randomUUID(), profile.telegramId, profile.firstName, profile.lastName, profile.username, profile.language, now, now);
    return (await this.findUserByTelegramId(profile.telegramId))!;
  }

  // ---------- Do'kon a'zoligi ----------

  async listMemberships(userId: string): Promise<ShopMembership[]> {
    return (this.db.prepare('SELECT * FROM shop_members WHERE user_id = ? ORDER BY created_at').all(userId) as Row[]).map(toMembership);
  }

  async listShopMembers(shopId: string): Promise<ShopMembership[]> {
    return (this.db.prepare('SELECT * FROM shop_members WHERE shop_id = ? ORDER BY created_at').all(shopId) as Row[]).map(toMembership);
  }

  async addShopMember(input: { shopId: string; userId: string; source: MembershipSource }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO shop_members (shop_id, user_id, source, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(shop_id, user_id) DO UPDATE SET source = 'owner' WHERE excluded.source = 'owner'`,
      )
      .run(input.shopId, input.userId, input.source, this.now());
  }

  async removeShopMember(shopId: string, userId: string): Promise<void> {
    this.db.prepare('DELETE FROM shop_members WHERE shop_id = ? AND user_id = ?').run(shopId, userId);
  }

  // ---------- Xodimlar ----------

  async listStaff(ownerId: string): Promise<StoredStaff[]> {
    return (this.db.prepare('SELECT * FROM staff WHERE owner_id = ? ORDER BY created_at, id').all(ownerId) as Row[]).map(toStaff);
  }

  async listStaffOf(userId: string): Promise<StoredStaff[]> {
    return (this.db.prepare('SELECT * FROM staff WHERE user_id = ? ORDER BY created_at, id').all(userId) as Row[]).map(toStaff);
  }

  async findStaffByInvite(inviteHash: string): Promise<StoredStaff | null> {
    const r = this.db.prepare('SELECT * FROM staff WHERE invite_hash = ?').get(inviteHash) as Row | undefined;
    return r ? toStaff(r) : null;
  }

  async saveStaff(row: StoredStaff): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO staff (id, owner_id, user_id, name, sections, shop_ids, invite_hash, invite_until, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, sections = excluded.sections, shop_ids = excluded.shop_ids, invite_hash = excluded.invite_hash, invite_until = excluded.invite_until, updated_at = excluded.updated_at`,
      )
      .run(row.id, row.ownerId, row.userId, row.name, JSON.stringify(row.sections), JSON.stringify(row.shopIds), row.inviteHash, row.inviteUntil, row.createdAt, row.updatedAt);
  }

  async acceptStaff(id: string, inviteHash: string, userId: string): Promise<boolean> {
    const r = this.db
      .prepare('UPDATE staff SET user_id = ?, invite_hash = NULL, invite_until = NULL, updated_at = ? WHERE id = ? AND invite_hash = ? AND user_id IS NULL')
      .run(userId, this.now(), id, inviteHash);
    return Number(r.changes) === 1;
  }

  async deleteStaff(id: string): Promise<void> {
    this.db.prepare('DELETE FROM staff WHERE id = ?').run(id);
  }

  // ---------- Kirish so'rovlari ----------

  async createLoginRequest(input: Omit<LoginRequest, 'userId' | 'confirmedAt'>): Promise<void> {
    this.db
      .prepare('INSERT INTO login_requests (code, poll_hash, expires_at, user_id, confirmed_at, created_at) VALUES (?, ?, ?, NULL, NULL, ?)')
      .run(input.code, input.pollHash, input.expiresAt, input.createdAt);
  }

  async getLoginRequest(code: string): Promise<LoginRequest | null> {
    const row = this.db.prepare('SELECT * FROM login_requests WHERE code = ?').get(code) as Row | undefined;
    return row ? toLoginRequest(row) : null;
  }

  async findLoginRequestByPoll(pollHash: string): Promise<LoginRequest | null> {
    const row = this.db.prepare('SELECT * FROM login_requests WHERE poll_hash = ?').get(pollHash) as Row | undefined;
    return row ? toLoginRequest(row) : null;
  }

  async confirmLoginRequest(code: string, userId: string, confirmedAt: string): Promise<boolean> {
    const r = this.db
      .prepare('UPDATE login_requests SET user_id = ?, confirmed_at = ? WHERE code = ? AND user_id IS NULL')
      .run(userId, confirmedAt, code);
    return Number(r.changes) === 1;
  }

  async deleteLoginRequest(code: string): Promise<void> {
    this.db.prepare('DELETE FROM login_requests WHERE code = ?').run(code);
  }

  async deleteLoginRequestsExpiredBefore(at: string): Promise<void> {
    this.db.prepare('DELETE FROM login_requests WHERE expires_at < ?').run(at);
  }

  // ---------- Uzum kalitlari ----------

  async getUzumKey(userId: string): Promise<StoredUzumKey | null> {
    const row = this.db.prepare('SELECT * FROM uzum_keys WHERE user_id = ?').get(userId) as Row | undefined;
    return row ? toUzumKey(row) : null;
  }

  async listUzumKeys(): Promise<StoredUzumKey[]> {
    return (this.db.prepare('SELECT * FROM uzum_keys ORDER BY created_at, id').all() as Row[]).map(toUzumKey);
  }

  async saveUzumKey(userId: string, secret: string): Promise<StoredUzumKey> {
    const now = this.now();
    this.db.prepare('DELETE FROM uzum_keys WHERE user_id = ?').run(userId);
    this.db
      .prepare('INSERT INTO uzum_keys (id, user_id, secret, invalid_at, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)')
      .run(randomUUID(), userId, secret, now, now);
    return (await this.getUzumKey(userId))!;
  }

  async deleteUzumKey(userId: string): Promise<void> {
    this.db.prepare('DELETE FROM uzum_keys WHERE user_id = ?').run(userId);
  }

  async setUzumKeyInvalid(id: string, invalidAt: string | null): Promise<void> {
    this.db.prepare('UPDATE uzum_keys SET invalid_at = ?, updated_at = ? WHERE id = ?').run(invalidAt, this.now(), id);
  }

  // ---------- Tranzaksiya ----------

  transaction<T>(fn: (repo: Repository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(this.txView);
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Tranzaksiya ichida ichma-ich `transaction` chaqirilsa, navbatsiz bajariladi. */
  private readonly txView: Repository = new Proxy(this, {
    get: (target, prop, receiver) => {
      if (prop === 'transaction') return <T>(fn: (repo: Repository) => Promise<T>) => fn(receiver as Repository);
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  async close(): Promise<void> {
    this.db.close();
  }
}
