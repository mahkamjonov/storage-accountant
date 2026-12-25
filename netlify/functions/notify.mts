// Netlify rejali funksiyasi: har soatda Telegram hisobotlarini yuborishni boshlaydi (ishni worker.mts fonda bajaradi) —
// har bir foydalanuvchiga o'zi tanlagan soatda, kuniga bir marta. TELEGRAM_BOT_TOKEN berilmagan bo'lsa, Slotbox botining serveri orqali yuboriladi.
// Bazani alohida uyg'otmaslik uchun soatning 5-daqiqasida (Uzum yangilashi har 20 daqiqada — 0, 20, 40 — baza baribir uyg'oq).
import type { Config } from '@netlify/functions';

// Sozlamalar Netlify'da ekanini bilsin (bu yerda NETLIFY o'zgaruvchisi yo'q).
process.env.OMBOR_SERVERLESS = '1';

export default async (): Promise<void> => {
  try {
    const { config } = await import('../../server/config.ts');
    const { runTask, triggerWorker } = await import('../../server/worker.ts');
    if (await triggerWorker(process.env.URL, config.sessionSecret, 'notify')) return;
    // Fon funksiyasi ishga tushmadi — shu yerning o'zida, 30 soniya ichida sig'ganicha.
    const { getContainer } = await import('../../server/container.ts');
    await runTask(await getContainer(), 'notify', false);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
  }
};

export const config: Config = {
  schedule: '5 * * * *',
};
