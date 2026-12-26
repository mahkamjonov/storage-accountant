// Fon ishlari (Uzum yangilash, Telegram hisoboti). Rejali funksiyaga 30 soniya beriladi, fon funksiyasiga 15 daqiqa:
// rejali funksiya faqat turtki beradi, ishni netlify/functions/worker.mts bajaradi. Turtki imzolangan — begona odam ishga tushira olmaydi.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Container } from './container.ts';

export const WORKER_TASKS = ['sync', 'notify'] as const;
export type WorkerTask = (typeof WORKER_TASKS)[number];

export const WORKER_PATH = '/.netlify/functions/worker';
export const SIGNATURE_HEADER = 'x-worker-signature';
/** Fon funksiyasi 15 daqiqada uziladi — zaxira bilan. */
const BACKGROUND_BUDGET_MS = 12 * 60_000;
/** Yangilashdan keyin tezkor xabarlar uchun (jami 15 daqiqadan oshmasin). */
const ALERT_BUDGET_MS = 90_000;
/** Aksiya chegaralari uchun tannarx va qoldiq botga. */
const GUARD_BUDGET_MS = 45_000;
const MAX_AGE_MS = 5 * 60_000;

const sign = (secret: string, body: string) => createHmac('sha256', secret).update(`worker:${body}`).digest('hex');

export function workerRequest(secret: string, task: WorkerTask, now = Date.now()): { body: string; signature: string } {
  const body = JSON.stringify({ task, at: now });
  return { body, signature: sign(secret, body) };
}

/** Imzo to'g'ri va yangi bo'lsa — ish nomi, aks holda null. */
export function readWorkerRequest(secret: string, body: string, signature: string | null, now = Date.now()): WorkerTask | null {
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(signature ?? '');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { task, at } = JSON.parse(body) as { task?: unknown; at?: unknown };
    if (typeof at !== 'number' || Math.abs(now - at) > MAX_AGE_MS) return null;
    return WORKER_TASKS.find((t) => t === task) ?? null;
  } catch {
    return null;
  }
}

/** Fon funksiyasini ishga tushiradi. false — bo'lmadi (masalan, lokal), ishni chaqiruvchining o'zi bajaradi. */
export async function triggerWorker(siteUrl: string | undefined, secret: string, task: WorkerTask, fetchFn: typeof fetch = fetch): Promise<boolean> {
  if (!siteUrl) return false;
  const { body, signature } = workerRequest(secret, task);
  try {
    const res = await fetchFn(`${siteUrl.replace(/\/+$/, '')}${WORKER_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signature },
      body,
      signal: AbortSignal.timeout(8_000),
    });
    return res.status === 202;
  } catch (err) {
    console.error(`Fon ishini boshlab bo'lmadi: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

export async function runTask(container: Pick<Container, 'uzum' | 'notifications' | 'alerts' | 'promos' | 'ready'>, task: WorkerTask, background: boolean): Promise<void> {
  const { uzum, notifications, alerts, promos, ready } = container;
  if (task === 'sync') {
    if (!uzum.configured) return;
    await ready();
    const r = await uzum.syncAll(background ? { budgetMs: BACKGROUND_BUDGET_MS, keyBudgetMs: 120_000, concurrency: 4 } : { budgetMs: 25_000 });
    if (r.keys > 0) console.log(`Uzum: ${r.keys} ta kalit, ${r.synced} tasi yangilandi${r.errors ? `, ${r.errors} tasida xato` : ''}${r.done ? '' : ' — keyingi safar davom etadi'}.`);
    // Rejali funksiyaning 30 soniyasiga sig'maydi: keyingi yangilash fonda ishlaganda aytiladi.
    if (background) {
      await promos.refreshGuards(r.users, { budgetMs: GUARD_BUDGET_MS, concurrency: 2 });
      await alerts.run(r.users, { budgetMs: ALERT_BUDGET_MS, concurrency: 4 });
    }
    return;
  }
  if (!notifications.available) return;
  await ready();
  const r = await notifications.runDue(background ? { budgetMs: BACKGROUND_BUDGET_MS, concurrency: 4 } : { budgetMs: 15_000 });
  if (r.checked > 0) console.log(`Telegram: ${r.checked} ta foydalanuvchi tekshirildi, ${r.sent} ta hisobot yuborildi.`);
}
