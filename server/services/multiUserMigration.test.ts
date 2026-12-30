// Ko'p foydalanuvchiga o'tish: mavjud ma'lumot egaga (OWNER_TELEGRAM_ID) o'tadi, hech narsa yo'qolmaydi.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { keySettings, LEGACY_SETTINGS } from '../integrations/uzum/sync.ts';
import { createPgliteDriver } from '../storage/postgres/pgliteDriver.ts';
import { PostgresRepository } from '../storage/postgres/postgresRepository.ts';
import type { Repository } from '../storage/repository.ts';
import { SqliteRepository } from '../storage/sqlite/sqliteRepository.ts';
import { adapters, makeUser, testBox } from '../testing.ts';
import { migrateToMultiUser, MULTI_USER_MIGRATION } from './multiUserMigration.ts';

const OWNER = 9_000_000_001;
const LEGACY_KEY = 'eski-uzum-kaliti-env-dan';

/** Eski (bitta foydalanuvchili) bazadagi ma'lumot: ikki do'kon, kartochka, harakat va Uzum sozlamalari. */
async function legacyData(repo: Repository) {
  const local = await repo.createShop({ name: "Mening do'konim" });
  const linked = await repo.createShop({ name: 'Uzum', uzumShopId: 7 });
  const product = await repo.createProduct({ shopId: local.id, name: 'Ko\'ylak', lowStockThreshold: 1 });
  const variant = await repo.createVariant({ productId: product.id, code: 'K-1', attributes: [] });
  await repo.insertMovement({
    variantId: variant.id,
    type: 'received',
    quantity: 3,
    location: null,
    direction: null,
    countedQuantity: null,
    note: null,
    date: '2026-09-01',
  });
  await repo.setSetting('uzum.syncFrom', '2026-08-01');
  await repo.setSetting('uzum.lastSyncAt', '2026-09-30T10:00:00.000Z');
  await repo.setSetting('uzum.stage', 'orders');
  await repo.setSetting('uzum.shopIds', '[7]');
  return { local, linked, product, variant };
}

describe.each(adapters)("Ko'p foydalanuvchiga o'tish (%s)", (_name, makeRepo) => {
  let repo: Repository;
  afterEach(async () => {
    await repo?.close?.();
  });

  it("barcha do'konlar egaga o'tadi, eski kalit shifrlanib egaga yoziladi", async () => {
    repo = await makeRepo();
    const old = await legacyData(repo);
    const box = testBox();

    const result = await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: LEGACY_KEY, legacyShopIds: [7], box });
    expect(result).toBe('migrated');

    const owner = (await repo.findUserByTelegramId(OWNER))!;
    expect(owner).not.toBeNull();
    expect((await repo.listShops({ userId: owner.id })).map((s) => s.id).sort()).toEqual([old.local.id, old.linked.id].sort());
    expect((await repo.listMemberships(owner.id)).every((m) => m.source === 'owner')).toBe(true);
    // Ma'lumot joyida.
    expect(await repo.getProduct(old.product.id)).toMatchObject({ name: "Ko'ylak" });
    expect(await repo.listMovements({ variantIds: [old.variant.id] })).toHaveLength(1);

    const key = (await repo.getUzumKey(owner.id))!;
    expect(key.secret).not.toContain(LEGACY_KEY);
    expect(box.open(key.secret, owner.id)).toBe(LEGACY_KEY);
    const s = keySettings(key.id);
    expect(await repo.getSetting(s.syncFrom)).toBe('2026-08-01');
    expect(await repo.getSetting(s.lastSyncAt)).toBe('2026-09-30T10:00:00.000Z');
    expect(await repo.getSetting(s.stage)).toBe('orders');
    expect(await repo.getSetting(s.shopIds)).toBe('[7]');
    expect(await repo.getSetting(s.shopFilter)).toBe('[7]');
    expect(await repo.getSetting(s.fbsOrderIds)).toBeNull();
    // Eski sozlamalar o'chirilmaydi.
    expect(await repo.getSetting(LEGACY_SETTINGS.syncFrom!)).toBe('2026-08-01');
    expect(await repo.getSetting(MULTI_USER_MIGRATION)).not.toBeNull();
  });

  it('bir marta bajariladi: keyin yaratilgan do\'konlar egaga avtomatik berilmaydi', async () => {
    repo = await makeRepo();
    await legacyData(repo);
    const opts = { ownerTelegramId: OWNER, legacyUzumKey: LEGACY_KEY, box: testBox() };
    expect(await migrateToMultiUser(repo, opts)).toBe('migrated');
    const owner = (await repo.findUserByTelegramId(OWNER))!;
    const firstKey = (await repo.getUzumKey(owner.id))!;

    const other = await makeUser(repo, 42);
    const theirs = await repo.createShop({ name: 'Begona' });
    await repo.addShopMember({ shopId: theirs.id, userId: other.id, source: 'owner' });

    expect(await migrateToMultiUser(repo, opts)).toBe('already-done');
    expect(await migrateToMultiUser(repo, { ...opts, legacyUzumKey: 'boshqa-kalit' })).toBe('already-done');
    expect((await repo.listShops({ userId: owner.id })).map((s) => s.name)).not.toContain('Begona');
    expect((await repo.getUzumKey(owner.id))!.id).toBe(firstKey.id);
  });

  it("OWNER_TELEGRAM_ID berilmasa — kutadi, hech narsa o'zgarmaydi", async () => {
    repo = await makeRepo();
    await legacyData(repo);
    expect(await migrateToMultiUser(repo, { ownerTelegramId: null, legacyUzumKey: LEGACY_KEY, box: testBox() })).toBe('waiting-for-owner');
    expect(await repo.getSetting(MULTI_USER_MIGRATION)).toBeNull();
    expect(await repo.listUzumKeys()).toEqual([]);
    // Keyinroq berilsa — o'tadi.
    expect(await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: null, box: testBox() })).toBe('migrated');
    expect(await repo.listUzumKeys()).toEqual([]);
  });

  it('ega allaqachon kirgan bo\'lsa — o\'sha foydalanuvchi ishlatiladi, kaliti almashtirilmaydi', async () => {
    repo = await makeRepo();
    const { local } = await legacyData(repo);
    const owner = await makeUser(repo, OWNER, 'Ega');
    await repo.saveUzumKey(owner.id, testBox().seal('egasining-yangi-kaliti', owner.id));
    expect(await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: LEGACY_KEY, box: testBox() })).toBe('migrated');
    expect((await repo.getUser(owner.id))!.firstName).toBe('Ega');
    expect((await repo.listShops({ userId: owner.id })).map((s) => s.id)).toContain(local.id);
    expect(testBox().open((await repo.getUzumKey(owner.id))!.secret, owner.id)).toBe('egasining-yangi-kaliti');
  });

  it("egasi kutilayotganda boshqalar ochgan do'konlar keyin egaga berilmaydi", async () => {
    repo = await makeRepo();
    const { local } = await legacyData(repo);
    expect(await migrateToMultiUser(repo, { ownerTelegramId: null, legacyUzumKey: null, box: null })).toBe('waiting-for-owner');
    const other = await makeUser(repo, 42);
    const theirs = await repo.createShop({ name: 'Begona' });
    await repo.addShopMember({ shopId: theirs.id, userId: other.id, source: 'owner' });

    expect(await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: null, box: null })).toBe('migrated');
    const owner = (await repo.findUserByTelegramId(OWNER))!;
    const ownerShops = (await repo.listShops({ userId: owner.id })).map((s) => s.id);
    expect(ownerShops).toContain(local.id);
    expect(ownerShops).not.toContain(theirs.id);
    expect((await repo.listShopMembers(theirs.id)).map((m) => m.userId)).toEqual([other.id]);
  });

  it("bo'sh baza ham o'tadi (do'konlar yo'q)", async () => {
    repo = await makeRepo();
    expect(await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: null, box: null })).toBe('migrated');
    expect(await repo.findUserByTelegramId(OWNER)).not.toBeNull();
  });
});

describe('Bazani yangilash: faqat qo\'shiladi', () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it("SQLite: eski fayl (5-versiya) yangi jadvallar bilan ochiladi, ma'lumot joyida", async () => {
    dir = mkdtempSync(join(tmpdir(), 'ombor-migr-'));
    const file = join(dir, 'ombor.sqlite');
    const first = new SqliteRepository(file);
    const old = await legacyData(first);
    await first.close();

    // Ko'p foydalanuvchidan oldingi holatga qaytaramiz.
    const raw = new DatabaseSync(file);
    raw.exec('DROP TABLE uzum_keys; DROP TABLE login_requests; DROP TABLE shop_members; DROP TABLE users; PRAGMA user_version = 5;');
    raw.close();

    const repo = new SqliteRepository(file);
    try {
      expect(await repo.listShops()).toHaveLength(2);
      expect(await repo.listMovements({ variantIds: [old.variant.id] })).toHaveLength(1);
      expect(await migrateToMultiUser(repo, { ownerTelegramId: OWNER, legacyUzumKey: null, box: null })).toBe('migrated');
      const owner = (await repo.findUserByTelegramId(OWNER))!;
      expect(await repo.listShops({ userId: owner.id })).toHaveLength(2);
    } finally {
      await repo.close();
    }
    // Qayta ochish — hech narsa buzilmaydi.
    const again = new SqliteRepository(file);
    try {
      expect(await migrateToMultiUser(again, { ownerTelegramId: OWNER, legacyUzumKey: null, box: null })).toBe('already-done');
      expect(await again.listShops()).toHaveLength(2);
    } finally {
      await again.close();
    }
  });

  it('Postgres: sxema qayta-qayta ishga tushsa ham xavfsiz (bir nechta funksiya bir vaqtda)', async () => {
    const driver = await createPgliteDriver();
    try {
      const a = new PostgresRepository(driver);
      const old = await legacyData(a);
      await migrateToMultiUser(a, { ownerTelegramId: OWNER, legacyUzumKey: null, box: null });
      const b = new PostgresRepository(driver);
      const c = new PostgresRepository(driver);
      await Promise.all([b.migrate(), c.migrate()]);
      expect(await b.listShops()).toHaveLength(2);
      expect(await b.listMovements({ variantIds: [old.variant.id] })).toHaveLength(1);
      const owner = (await c.findUserByTelegramId(OWNER))!;
      expect(await c.listShops({ userId: owner.id })).toHaveLength(2);
      expect(await c.getSetting('schema.version')).toBe('11');
    } finally {
      await driver.close?.();
    }
  });

  it("Postgres: 2-versiyadagi baza omborlar va narxlar bilan kengayadi, eski yozuvlar joyida", async () => {
    const driver = await createPgliteDriver();
    try {
      const a = new PostgresRepository(driver);
      const old = await legacyData(a);
      // 2-versiyadagi holatga qaytaramiz.
      for (const sql of [
        'ALTER TABLE movements DROP COLUMN warehouse_id',
        'ALTER TABLE movements DROP COLUMN to_warehouse_id',
        'ALTER TABLE movements DROP CONSTRAINT movements_type_check',
        "ALTER TABLE movements ADD CONSTRAINT movements_type_check CHECK (type IN ('received','to_uzum','sold','returned','written_off','adjustment'))",
        'ALTER TABLE variants DROP COLUMN cost_price',
        'ALTER TABLE variants DROP COLUMN sale_price',
        'ALTER TABLE uzum_skus DROP COLUMN price',
        'ALTER TABLE uzum_skus DROP COLUMN purchase_price',
        'ALTER TABLE uzum_skus DROP COLUMN commission',
        ...['net_quantity', 'issued_quantity', 'returned_quantity', 'revenue', 'payout', 'return_causes', 'issued_on'].map((c) => `ALTER TABLE uzum_events DROP COLUMN ${c}`),
        "INSERT INTO uzum_events (id, external_ref, kind, quantity, date, label, status, created_at, updated_at) VALUES ('e1', 'order:1:A', 'sold', 3, '2026-11-01', 'Buyurtma', 'applied', 'x', 'x')",
      ]) await driver.query(sql);
      await a.setSetting('schema.version', '2');

      const b = new PostgresRepository(driver);
      const before = await b.listMovements({ variantIds: [old.variant.id] });
      expect(before).toHaveLength(1);
      expect(before[0]!.warehouseId).toBeNull();
      // Eski sotuv o'z joyida, hisobot ma'lumoti hali yo'q
      expect(await b.getUzumEvent('order:1:A')).toMatchObject({ quantity: 3, status: 'applied', sale: null });
      await b.insertMovement({ variantId: old.variant.id, type: 'transfer', quantity: 1, location: null, direction: null, countedQuantity: null, note: null, date: '2026-12-01', warehouseId: null, toWarehouseId: 'x' });
      expect(await b.listMovements({ variantIds: [old.variant.id] })).toHaveLength(2);
      expect((await b.updateVariant(old.variant.id, { costPrice: 1200 }))!.costPrice).toBe(1200);
      const sale = { net: 0, issued: 1, returned: 1, revenue: 0, payout: 0, commission: 0, logistics: 0, causes: { 'Брак': 1 } };
      await b.saveUzumEvent({ externalRef: 'order:9:X', kind: 'sold', uzumShopId: 7, location: null, uzumSkuId: null, skuTitle: 'X', sellerSkuCode: 'X', productTitle: 'X', quantity: 0, date: '2026-12-01', label: 'x', status: 'cancelled', reason: null, variantId: null, movementId: null, sale });
      expect((await b.getUzumEvent('order:9:X'))!.sale).toEqual(sale);
      expect(await b.getSetting('schema.version')).toBe('11');
    } finally {
      await driver.close?.();
    }
  });

  it("Postgres: 9-versiyadagi baza xarajat nomi va sotuv turi bilan kengayadi, eski yozuvlar joyida", async () => {
    const driver = await createPgliteDriver();
    try {
      const a = new PostgresRepository(driver);
      const old = await legacyData(a);
      for (const sql of [
        'ALTER TABLE uzum_expenses DROP COLUMN name',
        'ALTER TABLE uzum_events DROP COLUMN scheme',
        'ALTER TABLE movements DROP COLUMN channel',
        'ALTER TABLE movements DROP COLUMN price',
        "INSERT INTO uzum_events (id, external_ref, kind, quantity, date, label, status, created_at, updated_at) VALUES ('e1', 'order:1:A', 'sold', 3, '2026-12-01', 'Buyurtma', 'applied', 'x', 'x')",
      ]) await driver.query(sql);
      const count = async (t: string) => Number(((await driver.query(`SELECT COUNT(*) AS n FROM ${t}`)) as { rows: { n: unknown }[] }).rows[0]!.n);
      const tables = ['shops', 'products', 'variants', 'movements', 'uzum_events', 'uzum_expenses'];
      const before = await Promise.all(tables.map(count));
      await a.setSetting('schema.version', '9');

      const b = new PostgresRepository(driver);
      const event = (await b.getUzumEvent('order:1:A'))!;
      expect(event).toMatchObject({ quantity: 3, status: 'applied', date: '2026-12-01' });
      expect(event.scheme).toBeUndefined();
      const moves = await b.listMovements({ variantIds: [old.variant.id] });
      expect(moves).toHaveLength(1);
      expect(moves[0]).toMatchObject({ channel: null, price: null });
      expect(await Promise.all(tables.map(count))).toEqual(before);
      expect(await b.getSetting('schema.version')).toBe('11');
    } finally {
      await driver.close?.();
    }
  });
});
