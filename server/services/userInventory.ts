// Foydalanuvchi nomidan ishlash: har bir o'qish va yozish faqat u a'zo bo'lgan do'konlar bilan cheklanadi.
// HTTP qatlami InventoryService'ni to'g'ridan-to'g'ri emas, faqat shu orqali chaqiradi. Boshqa odamning
// kartochkasi, varianti yoki yozuvi so'ralsa — "topilmadi" (borligi ham oshkor qilinmaydi).
import { MAIN_WAREHOUSE_ID, type Shop, type ShopWithStats, type Warehouse } from '../../domain/index.ts';
import { USER_TEXT } from '../../domain/index.ts';
import type { OwnedKind, Repository } from '../storage/repository.ts';
import {
  AppError,
  type BatchInput,
  type CreateProductInput,
  type InventoryService,
  type MovementQuery,
  type ProductInput,
  type RecordMovementInput,
  type VariantInput,
  type WarehouseNamer,
} from './inventory.ts';
import { createWarehouse, listWarehouses, updateWarehouse } from './warehouses.ts';

const NOT_FOUND: Record<OwnedKind | 'shop', () => AppError> = {
  shop: () => new AppError(404, 'SHOP_NOT_FOUND', "Do'kon topilmadi."),
  product: () => new AppError(404, 'PRODUCT_NOT_FOUND', "Mahsulot topilmadi. Ro'yxatdan qaytadan tanlang."),
  variant: () => new AppError(404, 'VARIANT_NOT_FOUND', "Mahsulot topilmadi. Ro'yxatdan qaytadan tanlang."),
  movement: () => new AppError(404, 'MOVEMENT_NOT_FOUND', "Yozuv topilmadi. Sahifani yangilab ko'ring."),
};

export class UserInventory {
  /** Bitta so'rov davomida a'zolik bir marta o'qiladi. */
  private shops: Promise<Shop[]> | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly inventory: InventoryService,
    readonly userId: string,
  ) {}

  // ---------- Huquq ----------

  /** Foydalanuvchi do'konlari. Hali birorta bo'lmasa — unga "Mening do'konim" ochiladi. */
  private myShops(): Promise<Shop[]> {
    this.shops ??= this.loadShops().catch((err: unknown) => {
      this.shops = null;
      throw err;
    });
    return this.shops;
  }

  private async loadShops(): Promise<Shop[]> {
    const shops = await this.repo.listShops({ userId: this.userId });
    if (shops.length > 0) return shops;
    await this.repo.transaction(async (tx) => {
      if ((await tx.listShops({ userId: this.userId })).length > 0) return;
      const shop = await tx.createShop({ name: USER_TEXT.defaultShopName });
      await tx.addShopMember({ shopId: shop.id, userId: this.userId, source: 'owner' });
    });
    return this.repo.listShops({ userId: this.userId });
  }

  private async myShopIds(): Promise<Set<string>> {
    return new Set((await this.myShops()).map((s) => s.id));
  }

  async canAccessShop(shopId: string): Promise<boolean> {
    return (await this.myShopIds()).has(shopId);
  }

  private async assertShop(shopId: string): Promise<void> {
    if (!(await this.canAccessShop(shopId))) throw NOT_FOUND.shop();
  }

  /** Barcha id'lar shu foydalanuvchining do'konlariga tegishlimi. Matn bo'lmaganlar o'tkaziladi — ularni servis rad etadi. */
  private async assertOwned(kind: OwnedKind, ids: unknown[]): Promise<void> {
    const unique = [...new Set(ids.filter((x): x is string => typeof x === 'string'))];
    if (unique.length === 0) return;
    const [owners, mine] = await Promise.all([this.repo.shopIdsOf(kind, unique), this.myShopIds()]);
    for (const id of unique) {
      const shopId = owners.get(id);
      if (!shopId || !mine.has(shopId)) throw NOT_FOUND[kind]();
    }
  }

  // ---------- Do'konlar ----------

  /** Foydalanuvchi do'konlari, har birida mahsulotlar soni. */
  async listShops(): Promise<ShopWithStats[]> {
    const shops = await this.myShops();
    const counts = await Promise.all(shops.map((s) => this.repo.listProducts({ shopId: s.id }).then((ps) => ps.length)));
    return shops.map((s, i) => ({ ...s, productCount: counts[i]! }));
  }

  /** So'ralgan do'kon (faqat o'ziniki); bo'lmasa — birinchisi. */
  async resolveShop(id: string | null | undefined): Promise<Shop> {
    const shops = await this.myShops();
    return shops.find((s) => s.id === id) ?? shops[0]!;
  }

  async renameShop(id: string, name: unknown) {
    await this.assertShop(id);
    return this.inventory.renameShop(id, name);
  }

  // ---------- Kartochkalar ----------

  async listProducts(shopId: string, opts: { includeArchived?: boolean } = {}) {
    await this.assertShop(shopId);
    return this.inventory.listProducts(shopId, opts);
  }

  /** Foydalanuvchining barcha do'konlari mahsulotlari. Marketplace do'konlari bo'lsa — faqat ular. */
  async listAllProducts() {
    const all = await this.listShops();
    const linked = all.filter((s) => s.uzumShopId != null);
    const lists = await Promise.all((linked.length ? linked : all).map((s) => this.inventory.listProducts(s.id)));
    return lists.flat();
  }

  async getProduct(id: string) {
    await this.assertOwned('product', [id]);
    return this.inventory.getProduct(id);
  }

  async overview(shopId: string) {
    await this.assertShop(shopId);
    return this.inventory.overview(shopId);
  }

  async uzumToday(shopId: string) {
    await this.assertShop(shopId);
    return this.inventory.uzumToday(shopId);
  }

  async createProduct(shopId: string, input: CreateProductInput) {
    await this.assertShop(shopId);
    // Uzum kartochkasiga bog'lash faqat sinxronlash orqali — foydalanuvchi kiritmaydi.
    const { name, lowStockThreshold, variants } = input;
    return this.inventory.createProduct(shopId, { name, lowStockThreshold, variants });
  }

  async updateProduct(id: string, input: ProductInput & { archived?: unknown }) {
    await this.assertOwned('product', [id]);
    return this.inventory.updateProduct(id, input);
  }

  async addVariant(productId: string, input: VariantInput) {
    await this.assertOwned('product', [productId]);
    return this.inventory.addVariant(productId, input);
  }

  async updateVariant(id: string, input: { code?: unknown; attributes?: unknown; archived?: unknown; costPrice?: unknown; salePrice?: unknown }) {
    await this.assertOwned('variant', [id]);
    return this.inventory.updateVariant(id, input);
  }

  // ---------- Harakatlar ----------

  async listMovements(q: MovementQuery) {
    if (q.shopId) await this.assertShop(q.shopId);
    if (q.productId) await this.assertOwned('product', [q.productId]);
    if (q.variantId) await this.assertOwned('variant', [q.variantId]);
    if (!q.shopId && !q.productId && !q.variantId) return [];
    return this.inventory.listMovements(q);
  }

  async recordMovement(input: RecordMovementInput) {
    await this.assertOwned('variant', [input.variantId]);
    return this.inventory.recordMovement(input);
  }

  async recordBatch(input: BatchInput) {
    if (Array.isArray(input.items)) {
      await this.assertOwned(
        'variant',
        input.items.map((r) => (r && typeof r === 'object' ? (r as { variantId?: unknown }).variantId : undefined)),
      );
    }
    // Faqat o'z (arxivda bo'lmagan) omborlari.
    const warehouses = await this.listWarehouses();
    for (const id of [input.warehouseId, input.toWarehouseId]) {
      if (id === undefined || id === null || id === '') continue;
      if (!warehouses.some((w) => w.id === id && !w.archived)) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', "Ombor topilmadi. Sahifani yangilab ko'ring.");
    }
    return this.inventory.recordBatch(input, this.namer(warehouses));
  }

  async voidMovement(id: string) {
    await this.assertOwned('movement', [id]);
    return this.inventory.voidMovement(id, this.namer(await this.listWarehouses()));
  }

  async voidBatch(ids: unknown) {
    if (Array.isArray(ids)) await this.assertOwned('movement', ids);
    return this.inventory.voidBatch(ids, this.namer(await this.listWarehouses()));
  }

  // ---------- Omborlar ----------

  private namer(list: Warehouse[]): WarehouseNamer {
    return (id) => list.find((w) => w.id === id)?.name ?? (id === MAIN_WAREHOUSE_ID ? 'Asosiy ombor' : 'Boshqa ombor');
  }

  listWarehouses(): Promise<Warehouse[]> {
    return listWarehouses(this.repo, this.userId);
  }

  createWarehouse(input: { name?: unknown }) {
    return createWarehouse(this.repo, this.userId, input);
  }

  async updateWarehouse(id: string, input: { name?: unknown; archived?: unknown }) {
    return updateWarehouse(this.repo, this.userId, id, input, async (wid) => {
      const totals = await this.inventory.warehouseTotals((await this.myShops()).map((s) => s.id));
      return totals[wid] ?? 0;
    });
  }
}
