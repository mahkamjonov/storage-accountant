import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { config } from './config.ts';
import { createContainer } from './container.ts';
import { createApp } from './http/app.ts';

const container = await createContainer();
await container.ready();
const app = new Hono();
app.route('/', createApp({ ...container, secureCookies: config.secureCookies, syncBudgetMs: config.syncBudgetMs }));

// Qurilgan interfeys (npm run build) bo'lsa, shu serverning o'zi uni beradi.
const dist = resolve('web/dist');
if (existsSync(dist)) {
  app.use('/*', serveStatic({ root: 'web/dist' }));
  // Har safar o'qiladi: qayta build qilinganda server qayta ishga tushirilmasa ham yangi versiya beriladi.
  app.get('*', (c) => c.html(readFileSync(resolve(dist, 'index.html'), 'utf8')));
}

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  console.log(`Sellerbox ishga tushdi: http://localhost:${port}`);
  if (!existsSync(dist)) console.log("Interfeys uchun: npm run dev (yoki avval npm run build)");
  if (container.devLogin) console.log(`Botsiz lokal kirish yoqilgan (DEV_LOGIN_TELEGRAM_ID). Faqat o'z kompyuteringizda ishlating.`);
  if (!config.slotboxLinkSecret) console.log("SLOTBOX_LINK_SECRET berilmagan — Telegram orqali kirish bot tasdig'ini qabul qilmaydi.");
});

// Uzum bilan avtomatik yangilash: har bir foydalanuvchining ulangan kaliti bilan navbatma-navbat.
let timer: NodeJS.Timeout | undefined;
if (container.uzum.configured) {
  const run = () =>
    container.uzum
      .syncAll()
      .then(async (r) => {
        if (config.telegramBotToken) await container.alerts.run(r.users);
        if (r.keys > 0) console.log(`Uzum yangilandi: ${r.synced} ta kalit${r.errors ? `, ${r.errors} tasida xato` : ''}.`);
      })
      .catch((err: Error) => console.error(`Uzum yangilashda xato: ${err.message}`));
  setTimeout(run, 3000);
  if (config.uzumSyncMinutes > 0) timer = setInterval(run, config.uzumSyncMinutes * 60_000);
}

// Telegram hisoboti (token berilgan bo'lsa; lokal sinov odamlarga xabar yubormasin): har soatda tekshiriladi (har kim o'zi tanlagan soatda, kuniga bir marta oladi).
let notifyTimer: NodeJS.Timeout | undefined;
if (config.telegramBotToken) {
  const notify = () =>
    container.notifications
      .runDue()
      .then((r) => {
        if (r.sent > 0) console.log(`Telegram: ${r.sent} ta hisobot yuborildi.`);
      })
      .catch((err: Error) => console.error(`Telegram bildirishnomalarida xato: ${err.message}`));
  setTimeout(notify, 10_000);
  notifyTimer = setInterval(notify, 60 * 60_000);
}

let closing = false;
/** Boshlangan so'rovlar tugaydi, keyin baza yopiladi. 10 soniyada tugamasa — baribir chiqiladi. */
function shutdown() {
  if (closing) process.exit(1);
  closing = true;
  clearInterval(timer);
  clearInterval(notifyTimer);
  setTimeout(() => process.exit(0), 10_000).unref();
  server.close(() => {
    void Promise.resolve(container.repo.close?.()).finally(() => process.exit(0));
  });
}
// Kutilmagan bitta xato butun serverni yiqitmasin.
process.on('unhandledRejection', (err) => console.error('Kutilmagan xato:', err));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
