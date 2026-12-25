// Netlify rejali funksiyasi: har 20 daqiqada Uzumdan yangilashni boshlaydi (ishni worker.mts fonda bajaradi).
// Nega 20: bepul Neon bazasi 5 daqiqa ishlatilmasa uxlaydi va hisoblash vaqti sarflanmaydi. Tez-tez yangilash bazani
// doim uyg'oq ushlab, oylik bepul limitni tugatadi (har 5 daqiqada ≈ 180 soat/oy, limit 100).
// Yangilash bosqichma-bosqich: vaqt tugasa, keyingi safar to'xtagan kalit, bosqich va sahifadan davom etadi.
import type { Config } from '@netlify/functions';

// Sozlamalar Netlify'da ekanini bilsin (bu yerda NETLIFY o'zgaruvchisi yo'q).
process.env.OMBOR_SERVERLESS = '1';

export default async (): Promise<void> => {
  try {
    const { config } = await import('../../server/config.ts');
    const { runTask, triggerWorker } = await import('../../server/worker.ts');
    if (await triggerWorker(process.env.URL, config.sessionSecret, 'sync')) return;
    // Fon funksiyasi ishga tushmadi — shu yerning o'zida, 30 soniya ichida sig'ganicha.
    const { getContainer } = await import('../../server/container.ts');
    await runTask(await getContainer(), 'sync', false);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
  }
};

export const config: Config = {
  schedule: '*/20 * * * *',
};
