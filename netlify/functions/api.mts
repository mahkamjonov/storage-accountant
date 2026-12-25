// Netlify Function: butun API (/api/*). Xuddi lokal serverdagi Hono ilovasi — faqat boshqa joyda ishga tushadi.
import type { Config } from '@netlify/functions';

// Sozlamalar Netlify'da ekanini bilsin (bu yerda NETLIFY o'zgaruvchisi yo'q).
process.env.OMBOR_SERVERLESS = '1';

type Handler = (req: Request) => Response | Promise<Response>;
let handler: Promise<Handler> | null = null;

async function load(): Promise<Handler> {
  const { config } = await import('../../server/config.ts');
  const { getContainer } = await import('../../server/container.ts');
  const { createApp } = await import('../../server/http/app.ts');
  const container = await getContainer();
  // Botsiz kirish Netlify'da hech qachon yoqilmaydi (sozlamada ham o'chiq, bu yerda yana bir bor).
  const app = createApp({ ...container, devLogin: null, secureCookies: config.secureCookies, syncBudgetMs: config.syncBudgetMs });
  return (req) => app.fetch(req);
}

export default async (req: Request): Promise<Response> => {
  try {
    // Xato ham saqlanadi: sozlamalar faqat qayta deploy bilan o'zgaradi, har so'rovda bir xil tushunarli xabar chiqadi.
    handler ??= load();
    return await (await handler)(req);
  } catch (err) {
    // Sabab (masalan, qaysi sozlama yetishmasligi) faqat Netlify jurnalida: begonaga ichki ma'lumot ko'rsatilmaydi.
    console.error(err);
    return Response.json({ error: { code: 'SERVER_CONFIG', message: "Server hozir ishlamayapti. Bir ozdan keyin qaytadan urinib ko'ring." } }, { status: 500 });
  }
};

export const config: Config = {
  path: '/api/*',
  // Bitta manzildan daqiqasiga 1000 ta: mobil internetda ko'p odam bitta manzildan chiqadi, shuning uchun chegara keng.
  rateLimit: { windowLimit: 1000, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
