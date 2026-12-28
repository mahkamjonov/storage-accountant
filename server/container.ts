// Bog'lash nuqtasi: qaysi adapter, qaysi avtorizatsiya va qaysi Uzum mijozi ishlatilishi faqat shu yerda hal qilinadi.
import { RepositoryAuthProvider } from './auth/authProvider.ts';
import { SecretBox } from './auth/secretBox.ts';
import { SessionSigner } from './auth/session.ts';
import { TelegramLogin } from './auth/telegramLogin.ts';
import { config } from './config.ts';
import { HttpSlotboxBot } from './integrations/slotbox/bot.ts';
import { HttpTelegramBot, SlotboxSender } from './integrations/telegram/bot.ts';
import { HttpUzumApi } from './integrations/uzum/client.ts';
import { UzumSyncService } from './integrations/uzum/sync.ts';
import { InventoryService } from './services/inventory.ts';
import { migrateToMultiUser } from './services/multiUserMigration.ts';
import { DeskService } from './services/desk.ts';
import { AlertService } from './services/alerts.ts';
import { NotificationService } from './services/notifications.ts';
import { PromosService } from './services/promos.ts';
import { ReviewsService } from './services/reviews.ts';
import { RequisitesService } from './services/requisites.ts';
import { TariffService } from './services/tariff.ts';
import { SupplyService } from './services/supply.ts';
import type { Repository } from './storage/repository.ts';

/** Adapterlar faqat kerak bo'lganda yuklanadi (Netlify'da SQLite moduli umuman kerak emas). */
export async function createRepository(): Promise<Repository> {
  switch (config.dbDriver) {
    case 'sqlite': {
      const { SqliteRepository } = await import('./storage/sqlite/sqliteRepository.ts');
      return new SqliteRepository(config.sqlitePath);
    }
    case 'postgres': {
      if (!config.databaseUrl) throw new Error('DATABASE_URL sozlanmagan (Postgres manzili).');
      const { createPgDriver } = await import('./storage/postgres/drivers.ts');
      const { PostgresRepository } = await import('./storage/postgres/postgresRepository.ts');
      return new PostgresRepository(await createPgDriver(config.databaseUrl));
    }
    default:
      throw new Error(`Noma'lum DB_DRIVER: ${config.dbDriver}`);
  }
}

export async function createContainer() {
  const repo = await createRepository();
  const box = new SecretBox(config.encryptionKey);
  const inventory = new InventoryService(repo);
  const devLogin = config.devLoginTelegramId ? { telegramId: config.devLoginTelegramId } : null;

  // Ko'p foydalanuvchiga bir martalik o'tish — birinchi so'rovda (bazaga ulanib bo'lmasa, keyingi so'rovda qayta urinadi).
  let migrated: Promise<void> | null = null;
  const ready = () =>
    (migrated ??= migrateToMultiUser(repo, {
      // Lokal SQLite'da egasi ko'rsatilmasa — botsiz kirish foydalanuvchisi. Postgres (masalan, jonli Neon) bilan — faqat OWNER_TELEGRAM_ID.
      ownerTelegramId: config.ownerTelegramId ?? (config.dbDriver === 'sqlite' ? (devLogin?.telegramId ?? null) : null),
      legacyUzumKey: config.uzumApiKey,
      legacyShopIds: config.uzumShopIds,
      box,
    })
      .then((result) => {
        if (result === 'migrated') console.log("Ko'p foydalanuvchiga o'tildi: mavjud do'konlar egasiga biriktirildi.");
        if (result === 'waiting-for-owner') {
          console.warn("Diqqat: OWNER_TELEGRAM_ID berilmagan — mavjud do'konlar hali hech kimga biriktirilmagan.");
        }
      })
      .catch((err: unknown) => {
        migrated = null;
        throw err;
      }));

  const uzum = new UzumSyncService(repo, inventory, { apiFor: (apiKey, limits) => new HttpUzumApi(apiKey, config.uzumApiUrl, undefined, undefined, limits?.maxWaitMs), box });
  const bot = config.slotboxBotUrl && config.slotboxLinkSecret ? new HttpSlotboxBot(config.slotboxBotUrl, config.slotboxLinkSecret, config.slotboxTimeoutMs) : null;
  const sender = config.telegramBotToken ? new HttpTelegramBot(config.telegramBotToken, config.telegramApiUrl) : bot && new SlotboxSender(bot);

  return {
    repo,
    inventory,
    uzum,
    supply: new SupplyService(repo, uzum, bot, (apiKey) => new HttpUzumApi(apiKey, config.uzumApiUrl, config.slotboxTimeoutMs, 0), box, config.telegramBotUsername),
    reviews: new ReviewsService(repo, uzum, bot, config.telegramBotUsername),
    promos: new PromosService(repo, uzum, bot, inventory),
    tariffs: new TariffService(repo, bot, config.telegramBotUsername),
    desk: new DeskService(bot, config.telegramBotUsername),
    auth: new RepositoryAuthProvider(repo),
    sessions: new SessionSigner(config.sessionSecret),
    telegram: new TelegramLogin(repo, { botUsername: config.telegramBotUsername, linkSecret: config.slotboxLinkSecret }),
    notifications: new NotificationService(repo, inventory, sender, { appUrl: config.appUrl }),
    alerts: new AlertService(repo, inventory, sender, { appUrl: config.appUrl }),
    requisites: new RequisitesService(repo, box),
    devLogin,
    ready,
  };
}

export type Container = Awaited<ReturnType<typeof createContainer>>;

let shared: Promise<Container> | null = null;

/** Serverless funksiyalar uchun: bitta jarayonda konteyner bir marta yaratiladi va qayta ishlatiladi. */
export function getContainer(): Promise<Container> {
  shared ??= createContainer().catch((err) => {
    shared = null;
    throw err;
  });
  return shared;
}
