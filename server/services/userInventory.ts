// Foydalanuvchi nomidan ishlash: har bir o'qish va yozish faqat u a'zo bo'lgan do'konlar bilan cheklanadi.
// HTTP qatlami InventoryService'ni to'g'ridan-to'g'ri emas, faqat shu orqali chaqiradi. Boshqa odamning
// kartochkasi, varianti yoki yozuvi so'ralsa — "topilmadi" (borligi ham oshkor qilinmaydi).
import type { Period, Shop, ShopWithStats } from '../../domain/index.ts';
import { USER_TEXT } from '../../domain/index.ts';
import { lockOf, type OwnedKind, type Repository } from '../storage/repository.ts';
import {
  AppError,
  type BatchInput,
  type CreateProductInput,
  type InventoryService,
  type MovementQuery,
  type ProductInput,
  type RecordMovementInput,
  type VariantInput,
} from './inventory.ts';
import { lostReport, noteLostFile, setLostClaims, setLostPrices } from './lost.ts';
import { readPayouts, savePayoutSchedule } from './payouts.ts';
import { readLimits, unlocked } from './tariff.ts';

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
    /** Xodimga egasining faqat shu do'konlari ochiq; null — hammasi. */
    private readonly only: readonly string[] | null = null,
  ) {}

  /** Uzumga ulangan do'konlarning hammasi ochiq emas (xodim yoki obuna): umumiy xarajatlar hisobotga qo'shilmaydi. */
  private partial = false;
  /** Obunaga sig'magan do'konlar: ma'lumoti turibdi, lekin ochilmaydi. */
  private closed: Shop[] = [];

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
    const all = await this.repo.listShops({ userId: this.userId });
    const shops = all.length > 1 ? unlocked(all, await readLimits(this.repo, this.userId)) : all;
    this.closed = all.filter((s) => !shops.includes(s));
    this.partial = this.closed.length > 0;
    if (this.only) {
      const open = shops.filter((s) => this.only!.includes(s.id));
      if (!open.length) throw new AppError(403, 'NO_SHOPS', "Sizga ochilgan do'kon yo'q. Do'kon egasiga ayting.");
      this.partial = all.some((s) => s.uzumShopId !== null && !open.includes(s));
      return open;
    }
    if (shops.length > 0) return shops;
    await this.repo.transaction(async (tx) => {
      if ((await tx.listShops({ userId: this.userId })).length > 0) return;
      const shop = await tx.createShop({ name: USER_TEXT.defaultShopName });
      await tx.addShopMember({ shopId: shop.id, userId: this.userId, source: 'owner' });
    }, lockOf.user(this.userId));
    return this.repo.listShops({ userId: this.userId });
  }

  private async myShopIds(): Promise<Set<string>> {
    return new Set((await this.myShops()).map((s) => s.id));
  }

  /** Foydalanuvchining do'konlari (ta'minlash xizmati uchun). */
  ownShops(): Promise<Shop[]> {
    return this.myShops();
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

  /** Obuna yopgan do'konlar: egasiga nomi ko'rinadi, xolos. */
  async lockedShops(): Promise<ShopWithStats[]> {
    await this.myShops();
    return this.only ? [] : this.closed.map((s) => ({ ...s, productCount: 0, locked: true }));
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

  /** Davr uchun sotuv hisoboti: bitta do'kon yoki (`shopId` null) barcha do'konlar birga. */
  async salesReport(shopId: string | null, period: Period) {
    if (shopId !== null) await this.assertShop(shopId);
    const all = await this.myShops();
    const linked = all.filter((s) => s.uzumShopId != null);
    const ids = shopId !== null ? [shopId] : (linked.length ? linked : all).map((s) => s.id);
    return this.inventory.salesReport(ids, period, { wholeAccount: !this.partial && (shopId === null || linked.length <= 1) });
  }

  /** To'lovlar kalendari: Uzum balansi hisobning hammasiga bitta, shuning uchun do'konlar ajratilmaydi. */
  async payouts() {
    const ids = (await this.myShops()).map((s) => s.uzumShopId).filter((x): x is number => x !== null);
    return readPayouts(this.repo, this.userId, ids, !this.partial);
  }

  /** Mablag'lar: doim hamma do'kon birga, bittasini sahifaning o'zi ajratadi. */
  async money(period: Period) {
    const all = await this.myShops();
    const linked = all.filter((s) => s.uzumShopId != null);
    return this.inventory.moneyReport(linked.map((s) => s.id), period, { wholeAccount: !this.partial, payouts: this.payouts(), ownerId: this.userId });
  }

  async setOwnExpenses(input: unknown) {
    return this.inventory.setOwnExpenses(this.userId, (await this.myShops()).map((s) => s.id), input);
  }

  setPayoutSchedule(value: unknown) {
    return savePayoutSchedule(this.repo, this.userId, value);
  }

  /** Uzumda yo'qolgan tovarlar: bitta do'kon yoki (`shopId` null) barcha do'konlar. */
  async lost(shopId: string | null) {
    return lostReport(this.repo, await this.lostShops(shopId));
  }

  async setLostClaims(items: unknown) {
    await setLostClaims(this.repo, await this.myShops(), items);
  }

  async noteLostFile(items: unknown) {
    await noteLostFile(this.repo, await this.myShops(), items);
  }

  async setLostPrices(items: unknown) {
    await setLostPrices(this.repo, await this.myShops(), items);
  }

  private async lostShops(shopId: string | null): Promise<Shop[]> {
    if (shopId !== null) await this.assertShop(shopId);
    return (await this.myShops()).filter((s) => shopId === null || s.id === shopId);
  }

  getTaxRate() {
    return this.inventory.getTaxRate(this.userId);
  }

  setTaxRate(rate: unknown) {
    return this.inventory.setTaxRate(this.userId, rate);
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
    return this.inventory.recordBatch(input);
  }

  async voidMovement(id: string) {
    await this.assertOwned('movement', [id]);
    return this.inventory.voidMovement(id);
  }

  async voidBatch(ids: unknown) {
    if (Array.isArray(ids)) await this.assertOwned('movement', ids);
    return this.inventory.voidBatch(ids);
  }

  /** Bir nechta SKU narxini birdan (Excel'dan import). */
  async updatePrices(items: unknown) {
    if (Array.isArray(items)) {
      await this.assertOwned(
        'variant',
        items.map((r) => (r && typeof r === 'object' ? (r as { variantId?: unknown }).variantId : undefined)),
      );
    }
    return this.inventory.updatePrices(items);
  }
}
