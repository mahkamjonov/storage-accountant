// Netlify rejali funksiyasi: har soatda Telegram hisobotlarini yuboradi — har bir foydalanuvchiga o'zi tanlagan soatda,
// kuniga bir marta. TELEGRAM_BOT_TOKEN berilmagan bo'lsa, Slotbox botining serveri orqali yuboriladi.
// Bazani alohida uyg'otmaslik uchun soatning 5-daqiqasida (Uzum yangilashi har 20 daqiqada — 0, 20, 40 — baza baribir uyg'oq).
import type { Config } from '@netlify/functions';

process.env.OMBOR_SERVERLESS = '1';

export default async (): Promise<void> => {
  const { getContainer } = await import('../../server/container.ts');
  const { notifications, ready } = await getContainer();
  if (!notifications.available) return;
  try {
    await ready();
    const r = await notifications.runDue({ budgetMs: 25_000 });
    if (r.checked > 0) console.log(`Telegram: ${r.checked} ta foydalanuvchi tekshirildi, ${r.sent} ta hisobot yuborildi.`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
  }
};

export const config: Config = {
  schedule: '5 * * * *',
};
