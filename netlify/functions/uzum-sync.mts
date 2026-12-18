// Netlify rejali funksiyasi: har 20 daqiqada Uzumdan yangilaydi — har bir foydalanuvchining ulangan kaliti bilan navbatma-navbat.
// Nega 20: bepul Neon bazasi 5 daqiqa ishlatilmasa uxlaydi va hisoblash vaqti sarflanmaydi. Tez-tez yangilash bazani
// doim uyg'oq ushlab, oylik bepul limitni tugatadi (har 5 daqiqada ≈ 180 soat/oy, limit 100).
// Rejali funksiya 30 soniya bilan cheklangan — yangilash bosqichma-bosqich: vaqt tugasa, keyingi safar to'xtagan kalit va
// bosqichdan davom etadi.
import type { Config } from '@netlify/functions';

// Sozlamalar Netlify'da ekanini bilsin (bu yerda NETLIFY o'zgaruvchisi yo'q).
process.env.OMBOR_SERVERLESS = '1';

export default async (): Promise<void> => {
  const { getContainer } = await import('../../server/container.ts');
  const { uzum, ready } = await getContainer();
  if (!uzum.configured) return;
  try {
    await ready();
    const r = await uzum.syncAll({ budgetMs: 25_000 });
    if (r.keys > 0) {
      console.log(`Uzum: ${r.keys} ta kalit, ${r.synced} tasi yangilandi${r.errors ? `, ${r.errors} tasida xato` : ''}${r.done ? '' : ' — keyingi safar davom etadi'}.`);
    }
  } catch (err) {
    // Har bir kalitning xatosi Profil sahifasida ko'rinadi.
    console.error(err instanceof Error ? err.message : err);
  }
};

export const config: Config = {
  schedule: '*/20 * * * *',
};
