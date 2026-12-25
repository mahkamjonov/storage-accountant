// Netlify fon funksiyasi (15 daqiqagacha): Uzumdan yangilash va Telegram hisobotlari. Uni rejali funksiyalar imzolangan
// so'rov bilan ishga tushiradi (uzum-sync.mts, notify.mts), imzosiz so'rov hech narsa qilmaydi.
import type { Config } from '@netlify/functions';

process.env.OMBOR_SERVERLESS = '1';

export default async (req: Request): Promise<void> => {
  const { config } = await import('../../server/config.ts');
  const { readWorkerRequest, runTask, SIGNATURE_HEADER } = await import('../../server/worker.ts');
  const task = readWorkerRequest(config.sessionSecret, await req.text(), req.headers.get(SIGNATURE_HEADER));
  if (!task) return;
  try {
    const { getContainer } = await import('../../server/container.ts');
    await runTask(await getContainer(), task, true);
  } catch (err) {
    // Xato tashqariga chiqarilmaydi: Netlify qayta ishga tushirmasin, keyingi rejali chaqiruv baribir davom ettiradi.
    console.error(err instanceof Error ? err.message : err);
  }
};

export const config: Config = {
  background: true,
};
