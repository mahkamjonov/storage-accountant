import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeBoot } from './boot.ts';

const shops = { current: 'd1', account: { id: 'men' } };
function boot(shop: string | null, account: string | null, parts: [string, number, unknown][] | null = [['/auth/me', 200, 1], ['/shops', 200, shops], ['/products', 200, { n: 1 }]]) {
  vi.stubGlobal('window', { __boot: { shop, account, paths: ['/auth/me', '/shops', '/products'], parts: Promise.resolve(parts && { parts }) } });
}

describe('Oldindan olingan birinchi ekran', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('har javob bir marta beriladi, keyin serverdan', async () => {
    boot('d1', null);
    expect(await (await takeBoot('/products', 'd1', null))!.json()).toEqual({ n: 1 });
    expect(await takeBoot('/products', 'd1', null)).toBeNull();
    expect(await takeBoot('/lost', 'd1', null)).toBeNull();
  });
  it("saqlangan do'kon yo'q yoki eskirgan: server tanlagani mos kelsa olinadi", async () => {
    boot(null, null);
    expect(await takeBoot('/products', 'd1', 'men')).not.toBeNull();
    boot('eski', null);
    expect(await takeBoot('/products', 'd1', 'men')).not.toBeNull();
  });
  it("boshqa do'kon yoki hisobning ma'lumoti berilmaydi", async () => {
    boot('d1', null);
    expect(await takeBoot('/products', 'd2', 'men')).toBeNull();
    boot('d1', 'boshqa');
    expect(await takeBoot('/products', 'd1', 'begona')).toBeNull();
  });
  it('javob kelmasa oddiy so‘rov ketadi', async () => {
    boot('d1', null, null);
    expect(await takeBoot('/products', 'd1', null)).toBeNull();
    expect(await takeBoot('/products', 'd1', null)).toBeNull();
  });
});
