// Sozlamalar: .env fayli (bo'lsa) va muhit o'zgaruvchilaridan.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cleanDatabaseUrl } from './dbUrl.ts';
import { cleanBotUrl } from './integrations/slotbox/bot.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

/**
 * Netlify Functions (yoki boshqa serverless) — doimiy disk yo'q, sayt internetda ochiq.
 * Netlify funksiyasi ishlayotganda `NETLIFY` o'zgaruvchisi yo'q (u faqat build paytida bor), shuning uchun
 * funksiya fayllari `OMBOR_SERVERLESS=1` ni o'zlari o'rnatadi.
 */
const serverless = Boolean(
  process.env.OMBOR_SERVERLESS || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT,
);

/**
 * Netlify serverlari UTC bo'yicha ishlaydi: Toshkentda 00:00–05:00 orasidagi sotuv oldingi kunga (oy boshida — oldingi oyga)
 * tushib qolardi. Kunlar O'zbekiston vaqti bilan hisoblanadi.
 */
if (serverless) process.env.TZ = 'Asia/Tashkent';

const dataDir = resolve(process.env.DATA_DIR ?? 'data');
/** Postgres manzili: o'zingizniki yoki Netlify DB (Neon) avtomatik beradigan. */
const rawDatabaseUrl = process.env.DATABASE_URL || process.env.NETLIFY_DATABASE_URL || null;
const databaseUrl = rawDatabaseUrl ? cleanDatabaseUrl(rawDatabaseUrl) : null;

/** Musbat butun son (Telegram ID) yoki null. */
function positiveInt(value: string | undefined): number | null {
  const n = Number(value?.trim());
  return value && Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Serverless'da noto'g'ri sozlangan holda ishga tushmaymiz — yetishmayotganlarning hammasini bir xabarda aytamiz.
if (serverless) {
  const missing: string[] = [];
  if (!process.env.SESSION_SECRET) missing.push('SESSION_SECRET (kamida 32 belgili tasodifiy qator)');
  if ((process.env.ENCRYPTION_KEY ?? '').length < 32) missing.push('ENCRYPTION_KEY (Uzum kalitlarini shifrlash uchun, kamida 32 belgili tasodifiy qator)');
  if (!process.env.SLOTBOX_LINK_SECRET) missing.push('SLOTBOX_LINK_SECRET (Slotbox boti bilan umumiy maxfiy kalit)');
  if (!positiveInt(process.env.OWNER_TELEGRAM_ID)) missing.push("OWNER_TELEGRAM_ID (egasining Telegram ID'si, faqat raqam)");
  if (!rawDatabaseUrl) missing.push('DATABASE_URL (Postgres manzili — neon.tech dan bepul)');
  else if (!databaseUrl) missing.push("to'g'ri DATABASE_URL — u postgresql:// bilan boshlanishi kerak");
  if (missing.length) {
    throw new Error(
      `Netlify'da yetishmayapti: ${missing.join('; ')}. Site configuration → Environment variables'da qo'shing, keyin Deploys → Trigger deploy.`,
    );
  }
}

/**
 * Maxfiy qator sozlamadan; lokal kompyuterda berilmasa — birinchi ishga tushishda yaratiladi va `DATA_DIR`da saqlanadi
 * (server qayta ishga tushsa ham sessiyalar va shifrlangan kalitlar ishlayveradi).
 */
function localSecret(envName: string, fileName: string): string {
  const fromEnv = process.env[envName];
  if (fromEnv) return fromEnv;
  const file = resolve(dataDir, fileName);
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dirname(file), { recursive: true });
  const secret = randomBytes(32).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

// Postgres (masalan, Netlify bilan umumiy Neon bazasi) lokal kompyuterdan ishlatilsa, Uzum kalitlari Netlify'dagi bilan bir xil
// kalit bilan shifrlanishi kerak — aks holda bir tomonda saqlangan kalitni ikkinchi tomon ocholmaydi.
if (!serverless && (process.env.DB_DRIVER ?? (databaseUrl ? 'postgres' : 'sqlite')) === 'postgres' && !process.env.ENCRYPTION_KEY) {
  throw new Error("Postgres bilan ishlash uchun .env'da ENCRYPTION_KEY kerak (Netlify'dagi bilan bir xil). Lokal sinov uchun DB_DRIVER=sqlite qo'ying.");
}

export const config = {
  serverless,
  // PORT emas: ko'p muhitlar (va Vite) PORT'ni o'zlari band qiladi.
  port: Number(process.env.APP_PORT ?? 8787),
  dataDir,
  /** 'sqlite' (lokal, standart) yoki 'postgres' (DATABASE_URL berilsa — avtomatik). */
  dbDriver: serverless ? 'postgres' : (process.env.DB_DRIVER ?? (databaseUrl ? 'postgres' : 'sqlite')),
  databaseUrl,
  sqlitePath: resolve(process.env.SQLITE_PATH ?? resolve(dataDir, 'ombor.db')),
  sessionSecret: localSecret('SESSION_SECRET', '.session-secret'),
  /** Foydalanuvchilarning Uzum API kalitlarini bazada shifrlash kaliti (AES-256-GCM). */
  encryptionKey: localSecret('ENCRYPTION_KEY', '.encryption-key'),
  secureCookies: serverless || process.env.SECURE_COOKIES === '1',
  /** Telegram orqali kirish: bot nomi (t.me/<bot>?start=login_<kod>). */
  telegramBotUsername: (process.env.TELEGRAM_BOT_USERNAME ?? 'slotboxuz_bot').trim().replace(/^@/, '') || null,
  /**
   * Bildirishnomalar uchun bot tokeni (o'sha Slotbox boti, @BotFather'dan). Berilmasa — bildirishnomalar o'chiq.
   * Ilova faqat sendMessage chaqiradi: botning o'z dasturi (getUpdates/webhook) bilan to'qnashmaydi.
   */
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || null,
  /** Faqat sinov uchun: Telegram Bot API manzilini almashtirish (soxta server). */
  telegramApiUrl: process.env.TELEGRAM_API_URL?.trim() || undefined,
  /** Saytning manzili (xabardagi havola uchun). Netlify o'zi URL beradi. */
  appUrl: (process.env.APP_URL || process.env.URL || '').trim().replace(/\/+$/, '') || null,
  /** Bot bilan umumiy maxfiy kalit: bot tasdig'ining imzosi shu bilan tekshiriladi. */
  slotboxLinkSecret: process.env.SLOTBOX_LINK_SECRET || null,
  /** Botning serveri (nakladnoy yaratish va taymslot qidirish). Berilmasa — nakladnoy Excel fayl orqali. Faqat https (lokalda http ham). */
  slotboxBotUrl: cleanBotUrl(process.env.SLOTBOX_BOT_URL),
  /** Bitta so'rovni kutish: Netlify funksiyasi 10 soniyada to'xtaydi. */
  slotboxTimeoutMs: serverless ? 8_500 : 30_000,
  /** Egasining Telegram ID'si: ko'p foydalanuvchiga o'tishda mavjud barcha do'konlar unga tegishli bo'ladi. */
  ownerTelegramId: positiveInt(process.env.OWNER_TELEGRAM_ID),
  /**
   * Faqat lokal ishlab chiqish: botsiz kirish (shu Telegram ID'li foydalanuvchi sifatida). Netlify'da va
   * NODE_ENV=production bo'lsa hech qachon yoqilmaydi.
   */
  devLoginTelegramId: serverless || process.env.NODE_ENV === 'production' ? null : positiveInt(process.env.DEV_LOGIN_TELEGRAM_ID),
  /**
   * Eski yagona Uzum kaliti. Faqat bir martalik o'tish uchun: egasining kaliti sifatida shifrlab saqlanadi.
   * Keyin har kim kalitini Profil → "Uzum'ni ulash"da kiritadi.
   */
  uzumApiKey: process.env.UZUM_API_KEY?.trim() || null,
  /** Faqat sinov uchun: Uzum API manzilini almashtirish (soxta server). */
  uzumApiUrl: process.env.UZUM_API_URL?.trim() || undefined,
  /** Eski: faqat shu do'konlar (vergul bilan). O'tishda egasining kalitiga yoziladi. */
  uzumShopIds: (process.env.UZUM_SHOP_IDS ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isSafeInteger(n) && n > 0),
  /** Avtomatik yangilash oralig'i, daqiqa (lokal server uchun). 0 — faqat qo'lda. Netlify'da jadval netlify.toml'da. */
  uzumSyncMinutes: Number(process.env.UZUM_SYNC_MINUTES ?? 15),
  /**
   * Bitta yangilash chaqiruvi uchun vaqt (ms). Netlify funksiyalari vaqt bilan cheklangan — yangilash bosqichma-bosqich
   * bajariladi va keyingi chaqiruvda to'xtagan joyidan davom etadi. Lokal serverda cheklov yo'q.
   */
  syncBudgetMs: Number(process.env.SYNC_BUDGET_MS ?? (serverless ? 8_000 : 0)) || Infinity,
  production: process.env.NODE_ENV === 'production',
};
