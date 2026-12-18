// Ko'p foydalanuvchiga bir martalik o'tish (ma'lumot qo'shadi, hech narsani o'chirmaydi).
// Jadvallar adapterlarning o'z sxemasida yaratiladi; bu yerda — ma'lumotlar:
// - mavjud (hali hech kimga tegishli bo'lmagan) barcha do'konlar OWNER_TELEGRAM_ID egasiga (shu Telegram ID'li foydalanuvchiga) a'zolik bo'ladi;
// - UZUM_API_KEY berilgan bo'lsa — u egasining kaliti sifatida shifrlab saqlanadi va eski yangilash sozlamalari
//   (hisob boshlangan sana va h.k.) shu kalitga ko'chiriladi.
// Bajarilgani `migration.multiUser` sozlamasida belgilanadi — keyingi ishga tushishlarda hech narsa qilmaydi.
import { USER_TEXT } from '../../domain/index.ts';
import type { SecretBox } from '../auth/secretBox.ts';
import { keySettings, LEGACY_SETTINGS } from '../integrations/uzum/sync.ts';
import type { Repository } from '../storage/repository.ts';

export const MULTI_USER_MIGRATION = 'migration.multiUser';

export interface MultiUserMigrationOptions {
  ownerTelegramId: number | null;
  /** Eski yagona Uzum kaliti (UZUM_API_KEY). */
  legacyUzumKey: string | null;
  /** Eski UZUM_SHOP_IDS: faqat shu Uzum do'konlari. */
  legacyShopIds?: number[];
  box: SecretBox | null;
  now?: () => Date;
}

export type MultiUserMigrationResult = 'migrated' | 'already-done' | 'waiting-for-owner';

export async function migrateToMultiUser(repo: Repository, opts: MultiUserMigrationOptions): Promise<MultiUserMigrationResult> {
  if (await repo.getSetting(MULTI_USER_MIGRATION)) return 'already-done';
  const telegramId = opts.ownerTelegramId;
  if (!telegramId) return 'waiting-for-owner';

  // Bir vaqtda ishga tushgan bir nechta server nusxasi: tranzaksiya ichida qayta tekshiriladi.
  return repo.transaction(async (tx) => {
    if (await tx.getSetting(MULTI_USER_MIGRATION)) return 'already-done';
    const owner =
      (await tx.findUserByTelegramId(telegramId)) ??
      (await tx.saveTelegramUser({ telegramId, firstName: USER_TEXT.fallbackName, lastName: null, username: null, language: 'uz' }));

    // Faqat hali hech kimga tegishli bo'lmagan (ko'p foydalanuvchidan oldingi) do'konlar — boshqalar ochgan do'konlarga tegilmaydi.
    for (const shop of await tx.listShops()) {
      if ((await tx.listShopMembers(shop.id)).length === 0) await tx.addShopMember({ shopId: shop.id, userId: owner.id, source: 'owner' });
    }

    if (opts.legacyUzumKey && opts.box && !(await tx.getUzumKey(owner.id))) {
      const key = await tx.saveUzumKey(owner.id, opts.box.seal(opts.legacyUzumKey, owner.id));
      const s = keySettings(key.id);
      for (const [name, legacy] of Object.entries(LEGACY_SETTINGS) as [keyof typeof s, string][]) {
        const value = await tx.getSetting(legacy);
        if (value !== null) await tx.setSetting(s[name], value);
      }
      if (opts.legacyShopIds?.length) await tx.setSetting(s.shopFilter, JSON.stringify(opts.legacyShopIds));
    }

    await tx.setSetting(MULTI_USER_MIGRATION, (opts.now?.() ?? new Date()).toISOString());
    return 'migrated';
  });
}
