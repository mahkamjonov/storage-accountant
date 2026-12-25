import { describe, expect, it, vi } from 'vitest';
import { eachLimit } from './concurrent.ts';
import { RateLimiter } from './http/rateLimit.ts';
import { readWorkerRequest, triggerWorker, workerRequest } from './worker.ts';

describe('Fon ishchisi', () => {
  it("faqat o'zimiz imzolagan, yangi turtki qabul qilinadi", () => {
    const { body, signature } = workerRequest('sir', 'sync', 1_000_000);
    expect(readWorkerRequest('sir', body, signature, 1_000_500)).toBe('sync');
    expect(readWorkerRequest('boshqa', body, signature, 1_000_500)).toBeNull();
    expect(readWorkerRequest('sir', body.replace('sync', 'notify'), signature, 1_000_500)).toBeNull();
    expect(readWorkerRequest('sir', body, null, 1_000_500)).toBeNull();
    expect(readWorkerRequest('sir', body, signature, 1_000_000 + 6 * 60_000)).toBeNull();
  });

  it("202 bo'lmasa — ishni chaqiruvchining o'zi bajaradi", async () => {
    const reply = (status: number) => vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await triggerWorker('https://a.example/', 'sir', 'sync', reply(202))).toBe(true);
    expect(await triggerWorker('https://a.example', 'sir', 'sync', reply(404))).toBe(false);
    expect(await triggerWorker(undefined, 'sir', 'sync', reply(202))).toBe(false);
    expect(await triggerWorker('https://a.example', 'sir', 'sync', (async () => { throw new Error('uzildi'); }) as unknown as typeof fetch)).toBe(false);
    errors.mockRestore();
  });

  it("bir vaqtda belgilangan sondan ko'p ish ketmaydi, to'xtatilsa yangisi boshlanmaydi", async () => {
    let live = 0;
    let most = 0;
    const done: number[] = [];
    await eachLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      most = Math.max(most, ++live);
      await new Promise((r) => setTimeout(r, 2));
      live -= 1;
      done.push(n);
    }, () => done.length >= 3);
    expect(most).toBe(2);
    expect(done.length).toBeLessThan(6);
  });
});

describe("So'rovlar chegarasi", () => {
  it("oynada chegaradan oshgani rad etiladi, keyingi oynada yana ruxsat; xotira o'smaydi", () => {
    let now = 0;
    const limiter = new RateLimiter(1000, () => now, 3);
    expect([1, 2, 3].map(() => limiter.allow('a', 2))).toEqual([true, true, false]);
    expect(limiter.allow('b', 2)).toBe(true);
    now = 1000;
    expect(limiter.allow('a', 2)).toBe(true);
    for (let i = 0; i < 50; i++) limiter.allow(`k${i}`, 2);
    expect(limiter.size).toBeLessThanOrEqual(3);
  });
});
