import { describe, expect, it, vi } from 'vitest';
import { RepositoryAuthProvider } from '../auth/authProvider.ts';
import { SessionSigner } from '../auth/session.ts';
import { LOGIN_TTL_MS, PICKUP_GRACE_MS, signBody, TelegramLogin } from '../auth/telegramLogin.ts';
import type { RawShop, UzumApi } from '../integrations/uzum/client.ts';
import { UzumApiError } from '../integrations/uzum/client.ts';
import { UzumSyncService } from '../integrations/uzum/sync.ts';
import { InventoryService } from '../services/inventory.ts';
import { RequisitesService } from '../services/requisites.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { testBox } from '../testing.ts';
import { createApp } from './app.ts';

/** Test uchun bot bilan umumiy kalit (haqiqiy emas). */
const LINK_SECRET = 'test-slotbox-link-secret-not-real';
const START = Date.parse('2026-10-01T07:00:00.000Z');

/** Uzum o'rniga: har qanday kalit shu do'konlarni ochadi, "yaroqsiz" kalit rad etiladi. Ma'lumot yo'q. */
class FakeUzum implements UzumApi {
  constructor(
    private readonly key: string,
    private readonly shopList: RawShop[],
  ) {}
  async shops() {
    if (this.key === 'yaroqsiz') throw new UzumApiError(401, 'Uzum API kaliti qabul qilinmadi.');
    return this.shopList;
  }
  async productsPage() {
    return { productList: [], totalProductsAmount: 0 };
  }
  async invoicesPage() {
    return [];
  }
  async invoiceProducts() {
    return [];
  }
  async returnsPage() {
    return [];
  }
  async expensesPage() {
    return [];
  }
  async ordersPage() {
    return { orderItems: [], totalElements: 0 };
  }
  async fbsOrdersPage() {
    return [];
  }
}

function makeEnv(opts: { devLogin?: { telegramId: number } | null; botUsername?: string | null; secureCookies?: boolean } = {}) {
  const repo = new MemoryRepository();
  const inventory = new InventoryService(repo);
  let now = START;
  const telegram = new TelegramLogin(repo, {
    botUsername: opts.botUsername === undefined ? 'slotboxuz_bot' : opts.botUsername,
    linkSecret: LINK_SECRET,
    now: () => now,
  });
  const uzumShops: RawShop[] = [{ id: 7, name: 'Uzumdagi do\'kon' }];
  const uzum = new UzumSyncService(repo, inventory, {
    apiFor: (key) => new FakeUzum(key, uzumShops),
    box: testBox(),
    now: () => new Date(now),
  });
  const app = createApp({
    repo,
    inventory,
    uzum,
    auth: new RepositoryAuthProvider(repo),
    sessions: new SessionSigner('test-session-secret'),
    telegram,
    requisites: new RequisitesService(repo, testBox()),
    devLogin: opts.devLogin ?? null,
    secureCookies: opts.secureCookies,
  });
  return {
    app,
    repo,
    advance: (ms: number) => {
      now += ms;
    },
    nowSeconds: () => Math.floor(now / 1000),
  };
}

type Env = ReturnType<typeof makeEnv>;

/** Brauzer: cookie'larni saqlaydi va har so'rovda yuboradi. */
function browser(env: Env) {
  const jar = new Map<string, string>();
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await env.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = res.headers.getSetCookie();
    for (const sc of setCookies) {
      const [pair, ...attrs] = sc.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i).trim();
      const value = pair!.slice(i + 1).trim();
      if (!value || attrs.some((a) => /^\s*max-age=0$/i.test(a))) jar.delete(name);
      else jar.set(name, value);
    }
    return { status: res.status, json: (await res.json()) as any, setCookies };
  };
  return { call, jar };
}

function confirmBody(env: Env, code: string, over: Record<string, unknown> = {}) {
  return {
    code,
    telegram_id: 5_550_001,
    first_name: 'Ali',
    last_name: 'Valiyev',
    username: 'ali_v',
    language: 'uz',
    ts: env.nowSeconds(),
    ...over,
  };
}

/** Slotbox boti: tanani imzolab yuboradi. `signature: null` — sarlavhasiz. */
async function botConfirm(env: Env, body: unknown, opts: { secret?: string; signature?: string | null } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const signature = opts.signature !== undefined ? opts.signature : signBody(opts.secret ?? LINK_SECRET, raw);
  if (signature !== null) headers['x-slotbox-signature'] = signature;
  const res = await env.app.request('/api/auth/telegram/confirm', { method: 'POST', headers, body: raw });
  return { status: res.status, json: (await res.json()) as any };
}

/** To'liq kirish: brauzer boshlaydi, bot tasdiqlaydi, brauzer sessiyani oladi. */
async function login(env: Env, telegramId: number, firstName = 'Ali') {
  const b = browser(env);
  const start = await b.call('POST', '/auth/telegram/start', {});
  expect(start.status).toBe(200);
  const confirmed = await botConfirm(env, confirmBody(env, start.json.code, { telegram_id: telegramId, first_name: firstName }));
  expect(confirmed.status).toBe(200);
  const status = await b.call('GET', '/auth/telegram/status');
  expect(status.json.status).toBe('ok');
  return { ...b, user: status.json.user };
}

describe('Telegram orqali kirish', () => {
  it("to'liq oqim: kod → bot tasdig'i → brauzer o'zi kiradi", async () => {
    const env = makeEnv();
    const b = browser(env);
    expect((await b.call('GET', '/auth/options')).json).toEqual({ telegram: true, devLogin: false });

    const start = await b.call('POST', '/auth/telegram/start', {});
    expect(start.status).toBe(200);
    expect(Object.keys(start.json).sort()).toEqual(['botUrl', 'code', 'expiresAt']);
    const { code } = start.json;
    expect(code).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(Buffer.from(code, 'base64url')).toHaveLength(24);
    expect(start.json.botUrl).toBe(`https://t.me/slotboxuz_bot?start=login_${code}`);
    expect(start.json.expiresAt).toBe(new Date(START + LOGIN_TTL_MS).toISOString());
    const loginCookie = start.setCookies.find((c) => c.startsWith('ombor_login='))!;
    expect(loginCookie).toMatch(/HttpOnly/i);
    expect(loginCookie).toMatch(/SameSite=Lax/i);
    expect(loginCookie).toMatch(/Path=\/api\/auth\/telegram/i);
    expect(loginCookie).not.toMatch(/Secure/i);
    expect(loginCookie).not.toContain(code);

    expect((await b.call('GET', '/auth/telegram/status')).json).toMatchObject({ status: 'pending', botUrl: start.json.botUrl });
    expect((await b.call('GET', '/auth/me')).status).toBe(401);

    expect(await botConfirm(env, confirmBody(env, code))).toEqual({ status: 200, json: { ok: true } });

    const ok = await b.call('GET', '/auth/telegram/status');
    expect(ok.json).toMatchObject({ status: 'ok', user: { telegramId: 5_550_001, displayName: 'Ali Valiyev', username: 'ali_v', language: 'uz' } });
    expect(b.jar.has('ombor_session')).toBe(true);
    expect(b.jar.has('ombor_login')).toBe(false);
    expect((await b.call('GET', '/auth/me')).json.user.telegramId).toBe(5_550_001);
    // So'rov bazadan o'chirildi.
    expect(await env.repo.getLoginRequest(code)).toBeNull();
  });

  it("Secure cookie — production sozlamasida", async () => {
    const env = makeEnv({ secureCookies: true });
    const start = await browser(env).call('POST', '/auth/telegram/start', {});
    expect(start.setCookies.find((c) => c.startsWith('ombor_login='))).toMatch(/Secure/i);
  });

  it("bot yuboradigan aniq ko'rinish (UTF-8 ismlar, bo'sh joysiz JSON) qabul qilinadi", async () => {
    const env = makeEnv();
    const b = browser(env);
    const { code } = (await b.call('POST', '/auth/telegram/start', {})).json;
    // Python: json.dumps(..., ensure_ascii=False, separators=(",", ":")).encode()
    const raw = `{"code":"${code}","telegram_id":777,"first_name":"Дилшод","last_name":null,"username":null,"language":"ru","ts":${env.nowSeconds()}}`;
    expect(await botConfirm(env, raw)).toEqual({ status: 200, json: { ok: true } });
    const ok = await b.call('GET', '/auth/telegram/status');
    expect(ok.json.user).toMatchObject({ telegramId: 777, displayName: 'Дилшод', language: 'ru' });
  });

  it("noto'g'ri imzo rad etiladi va hech kim kirmaydi", async () => {
    const env = makeEnv();
    const b = browser(env);
    const { code } = (await b.call('POST', '/auth/telegram/start', {})).json;
    const body = confirmBody(env, code);
    const bad = { status: 401, json: { ok: false, error: 'bad_signature' } };

    expect(await botConfirm(env, body, { secret: 'boshqa-kalit' })).toEqual(bad);
    expect(await botConfirm(env, body, { signature: null })).toEqual(bad);
    expect(await botConfirm(env, body, { signature: 'sha256=abc' })).toEqual(bad);
    expect(await botConfirm(env, body, { signature: signBody(LINK_SECRET, JSON.stringify(body)).slice(7) })).toEqual(bad);
    // Imzo bitta tana uchun, yuborilgani boshqa (telegram_id almashtirilgan).
    const signedFor = signBody(LINK_SECRET, JSON.stringify(body));
    expect(await botConfirm(env, { ...body, telegram_id: 666 }, { signature: signedFor })).toEqual(bad);

    expect((await b.call('GET', '/auth/telegram/status')).json.status).toBe('pending');
    expect(await env.repo.findUserByTelegramId(5_550_001)).toBeNull();
    expect(await env.repo.findUserByTelegramId(666)).toBeNull();
    // Kod hali ishlaydi: to'g'ri imzo bilan tasdiqlanadi.
    expect((await botConfirm(env, body)).status).toBe(200);
  });

  it("eski (yoki kelajakdagi) ts rad etiladi — 120 soniyadan ko'p farq", async () => {
    const env = makeEnv();
    const b = browser(env);
    const { code } = (await b.call('POST', '/auth/telegram/start', {})).json;
    const t = env.nowSeconds();
    const bad = { status: 401, json: { ok: false, error: 'bad_signature' } };
    expect(await botConfirm(env, confirmBody(env, code, { ts: t - 121 }))).toEqual(bad);
    expect(await botConfirm(env, confirmBody(env, code, { ts: t + 121 }))).toEqual(bad);
    expect((await b.call('GET', '/auth/telegram/status')).json.status).toBe('pending');
    expect((await botConfirm(env, confirmBody(env, code, { ts: t - 120 }))).status).toBe(200);
  });

  it("noma'lum, muddati o'tgan va ishlatilgan kod — 410 expired", async () => {
    const env = makeEnv();
    const gone = { status: 410, json: { ok: false, error: 'expired' } };
    expect(await botConfirm(env, confirmBody(env, 'A'.repeat(32)))).toEqual(gone);

    // Ishlatilgan: ikkinchi marta tasdiqlab bo'lmaydi (boshqa odam nomidan ham).
    const b1 = browser(env);
    const used = (await b1.call('POST', '/auth/telegram/start', {})).json.code;
    expect((await botConfirm(env, confirmBody(env, used))).status).toBe(200);
    expect(await botConfirm(env, confirmBody(env, used, { telegram_id: 999 }))).toEqual(gone);
    expect((await b1.call('GET', '/auth/telegram/status')).json.user.telegramId).toBe(5_550_001);
    // Brauzer olib ketgandan keyin ham.
    expect(await botConfirm(env, confirmBody(env, used))).toEqual(gone);

    // Muddati o'tgan: 5 daqiqa.
    const b2 = browser(env);
    const late = (await b2.call('POST', '/auth/telegram/start', {})).json.code;
    env.advance(LOGIN_TTL_MS);
    expect(await botConfirm(env, confirmBody(env, late))).toEqual(gone);
    expect((await b2.call('GET', '/auth/telegram/status')).json).toEqual({ status: 'expired' });
    expect(b2.jar.has('ombor_session')).toBe(false);
    expect(b2.jar.has('ombor_login')).toBe(false);
    expect(await env.repo.findUserByTelegramId(999)).toBeNull();
  });

  it("noto'g'ri tana — 400 bad_request", async () => {
    const env = makeEnv();
    const { code } = (await browser(env).call('POST', '/auth/telegram/start', {})).json;
    const badRequest = { status: 400, json: { ok: false, error: 'bad_request' } };
    expect(await botConfirm(env, '{buzuq json')).toEqual(badRequest);
    expect(await botConfirm(env, '[]')).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code.slice(1)))).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code, { telegram_id: '5550001' }))).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code, { telegram_id: -1 }))).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code, { first_name: undefined }))).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code, { ts: 'hozir' }))).toEqual(badRequest);
    expect(await botConfirm(env, confirmBody(env, code, { first_name: 'x'.repeat(5000) }))).toEqual(badRequest);
  });

  it("brauzer cookie'sisiz tasdiq hech kimni kiritmaydi (kodni bilgan begona ham)", async () => {
    const env = makeEnv();
    const victim = browser(env);
    const { code } = (await victim.call('POST', '/auth/telegram/start', {})).json;
    const attacker = browser(env);
    // Begona o'z kirishini boshlagan (o'z cookie'si bor) va boshqasini hech narsasiz so'raydi.
    await attacker.call('POST', '/auth/telegram/start', {});
    const stranger = browser(env);

    expect((await botConfirm(env, confirmBody(env, code))).status).toBe(200);

    expect((await attacker.call('GET', '/auth/telegram/status')).json.status).toBe('pending');
    expect((await stranger.call('GET', '/auth/telegram/status')).json).toEqual({ status: 'expired' });
    expect((await stranger.call('GET', `/auth/telegram/status?code=${code}`)).json).toEqual({ status: 'expired' });
    expect((await stranger.call('GET', '/auth/telegram/status', undefined, { cookie: `ombor_login=${code}` })).json).toEqual({
      status: 'expired',
    });
    for (const b of [attacker, stranger]) {
      expect(b.jar.has('ombor_session')).toBe(false);
      expect((await b.call('GET', '/auth/me')).status).toBe(401);
    }
    // Faqat boshlagan brauzer kiradi.
    expect((await victim.call('GET', '/auth/telegram/status')).json.status).toBe('ok');
  });

  it('bir martalik: sessiya bir marta beriladi', async () => {
    const env = makeEnv();
    const b = browser(env);
    const { code } = (await b.call('POST', '/auth/telegram/start', {})).json;
    const loginCookie = b.jar.get('ombor_login')!;
    await botConfirm(env, confirmBody(env, code));
    expect((await b.call('GET', '/auth/telegram/status')).json.status).toBe('ok');
    // Eski login cookie nusxasi bilan qayta so'rash — sessiya berilmaydi.
    const copy = browser(env);
    copy.jar.set('ombor_login', loginCookie);
    const again = await copy.call('GET', '/auth/telegram/status');
    expect(again.json).toEqual({ status: 'expired' });
    expect(again.setCookies.some((c) => c.startsWith('ombor_session='))).toBe(false);
  });

  it("tasdiqlangandan keyin brauzer biroz kech qaytsa ham kiradi, juda kech bo'lsa — yo'q", async () => {
    const env = makeEnv();
    const b1 = browser(env);
    const c1 = (await b1.call('POST', '/auth/telegram/start', {})).json.code;
    const b2 = browser(env);
    const c2 = (await b2.call('POST', '/auth/telegram/start', {})).json.code;
    env.advance(LOGIN_TTL_MS - 1000);
    await botConfirm(env, confirmBody(env, c1));
    await botConfirm(env, confirmBody(env, c2, { telegram_id: 42 }));
    env.advance(PICKUP_GRACE_MS);
    expect((await b1.call('GET', '/auth/telegram/status')).json.status).toBe('ok');
    env.advance(1000);
    expect((await b2.call('GET', '/auth/telegram/status')).json).toEqual({ status: 'expired' });
  });

  it("qayta kirganda o'sha foydalanuvchi (ismi yangilanadi)", async () => {
    const env = makeEnv();
    const first = await login(env, 300, 'Vali');
    const second = await login(env, 300, 'Valijon');
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.displayName).toBe('Valijon Valiyev');
  });

  it("Telegram sozlanmagan bo'lsa — tushunarli xato", async () => {
    const env = makeEnv({ botUsername: null });
    const b = browser(env);
    expect((await b.call('GET', '/auth/options')).json.telegram).toBe(false);
    expect((await b.call('POST', '/auth/telegram/start', {})).status).toBe(503);
  });

  it('lokal botsiz kirish faqat yoqilganda ishlaydi', async () => {
    const off = makeEnv();
    expect((await browser(off).call('POST', '/auth/dev-login', {})).status).toBe(404);

    const on = makeEnv({ devLogin: { telegramId: 123 } });
    const b = browser(on);
    expect((await b.call('GET', '/auth/options')).json.devLogin).toBe(true);
    expect((await b.call('POST', '/auth/dev-login', {})).status).toBe(200);
    expect((await b.call('GET', '/auth/me')).json.user.telegramId).toBe(123);
  });

  it("eski login/parol bilan kirish yo'q", async () => {
    const b = browser(makeEnv());
    const r = await b.call('POST', '/auth/login', { login: 'sotuvchi', password: 'parol' });
    expect(r.status).not.toBe(200);
    expect(b.jar.has('ombor_session')).toBe(false);
  });

  it('chiqish sessiyani yopadi', async () => {
    const env = makeEnv();
    const a = await login(env, 1);
    expect((await a.call('POST', '/auth/logout', {})).status).toBe(200);
    expect((await a.call('GET', '/auth/me')).status).toBe(401);
  });
});

describe('HTTP API', () => {
  it("kirmasdan ma'lumot olib bo'lmaydi", async () => {
    const b = browser(makeEnv());
    expect((await b.call('GET', '/overview')).status).toBe(401);
    expect((await b.call('GET', '/shops')).status).toBe(401);
  });

  it("to'liq oqim: kirish → kartochka → harakatlar → bekor qilish", async () => {
    const { call } = await login(makeEnv(), 1);
    const shops = await call('GET', '/shops');
    expect(shops.json.shops.map((s: { name: string }) => s.name)).toEqual(["Mening do'konim"]);

    const { json: created } = await call('POST', '/products', {
      name: 'Futbolka',
      variants: [{ attributes: [{ name: 'Rang', value: 'Qora' }], code: 'FT-QORA' }],
    });
    const variantId = created.product.variants[0].id;
    await call('POST', '/movements', { variantId, type: 'received', quantity: 100 });
    await call('POST', '/movements', { variantId, type: 'to_uzum', quantity: 30 });
    await call('POST', '/movements', { variantId, type: 'sold', quantity: 5 });
    const last = await call('POST', '/movements', { variantId, type: 'returned', quantity: 2 });
    expect(last.json.after).toEqual({ own: 72, uzum: 23, total: 95 });

    const tooMany = await call('POST', '/movements', { variantId, type: 'to_uzum', quantity: 73 });
    expect(tooMany.status).toBe(409);
    expect(tooMany.json.error.message).toContain('Omboringizda faqat 72 ta bor');

    const voided = await call('POST', `/movements/${last.json.movement.id}/void`, {});
    expect(voided.json.after).toEqual({ own: 70, uzum: 25, total: 95 });

    const history = await call('GET', `/movements?productId=${created.product.id}`);
    expect(history.json.movements).toHaveLength(4);
  });

  it("Uzum ulanmagan bo'lsa, holat buni aytadi va yangilash tushunarli xato beradi", async () => {
    const { call } = await login(makeEnv(), 1);
    const status = await call('GET', '/uzum/status');
    expect(status.json).toMatchObject({ available: true, configured: false, invalid: false });
    const r = await call('POST', '/uzum/sync', {});
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('UZUM_NOT_CONNECTED');
  });

  it("Uzum kalitini ulash: do'kon qo'shiladi, kalit hech qachon qaytarilmaydi", async () => {
    const env = makeEnv();
    const { call, user } = await login(env, 1);
    const key = 'maxfiy-uzum-kalit-12345';
    const rejected = await call('PUT', '/uzum/key', { apiKey: 'yaroqsiz' });
    expect(rejected.status).toBe(400);
    expect(await env.repo.getUzumKey(user.id)).toBeNull();

    const connected = await call('PUT', '/uzum/key', { apiKey: key });
    expect(connected.status).toBe(200);
    expect(connected.json.status).toMatchObject({ configured: true, shopIds: [7] });
    const shops = (await call('GET', '/shops')).json.shops;
    expect(shops.map((s: { uzumShopId: number | null }) => s.uzumShopId)).toContain(7);

    const responses = [connected, await call('GET', '/uzum/status'), await call('POST', '/uzum/sync', {}), await call('GET', '/auth/me')];
    for (const r of responses) expect(JSON.stringify(r.json)).not.toContain(key);
    const stored = await env.repo.getUzumKey(user.id);
    expect(stored!.secret).not.toContain(key);
    expect(testBox().open(stored!.secret, user.id)).toBe(key);

    expect((await call('DELETE', '/uzum/key')).status).toBe(200);
    expect(await env.repo.getUzumKey(user.id)).toBeNull();
  });

  it("JSON bo'lmagan o'zgartiruvchi so'rov rad etiladi", async () => {
    const res = await makeEnv().app.request('/api/auth/telegram/start', {
      method: 'POST',
      body: 'a=b',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(res.status).toBe(400);
  });

  it('baza yiqilsa — ichki manzil va xato matni begonaga chiqmaydi', async () => {
    const env = makeEnv();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    env.repo.getSetting = async () => {
      throw Object.assign(new Error('getaddrinfo ENOTFOUND ep-maxfiy.neon.tech'), { code: 'ENOTFOUND' });
    };
    const res = await env.app.request('/api/health');
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('maxfiy');
    errors.mockRestore();
  });

  it("juda katta so'rov va juda ko'p so'rov rad etiladi", async () => {
    const env = makeEnv({ devLogin: { telegramId: 5 } });
    const b = browser(env);
    const big = await env.app.request('/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '2000000' }, body: `{"x":"${'a'.repeat(2_000_000)}"}` });
    expect(big.status).toBe(413);
    await b.call('POST', '/auth/dev-login', {});
    const statuses: number[] = [];
    for (let i = 0; i < 301; i++) statuses.push((await b.call('GET', '/auth/me')).status);
    expect(statuses.slice(0, 300).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    const start = () => env.app.request('/api/auth/telegram/start', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nf-client-connection-ip': '1.2.3.4' }, body: '{}' });
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await start()).status;
    expect(last).toBe(429);
  });

  it('/health — kirishsiz, bazaga ulanishni tekshiradi', async () => {
    const res = await makeEnv().app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, db: 'ok' });
  });
});

describe('Birinchi ekran bitta so‘rovda', () => {
  it("har bir qism o'z javobi bilan keladi, kirmaganga hech narsa ochilmaydi", async () => {
    const env = makeEnv();
    const out = await browser(env).call('GET', '/boot?p=%2Fauth%2Fme&p=%2Fshops');
    expect(out.json.parts.map((p: unknown[]) => p[1])).toEqual([401, 401]);
    const b = await login(env, 1001);
    const r = await b.call('GET', '/boot?p=%2Fauth%2Fme&p=%2Fshops&p=%2Fproducts%3Fall%3D1&p=%2Fsettings%2Ftax');
    expect(r.status).toBe(200);
    for (const [path, status, body] of r.json.parts) {
      const alone = await b.call('GET', path);
      expect([path, status, body]).toEqual([path, alone.status, alone.json]);
      expect(status).toBe(200);
    }
  });
  it("ro'yxatda yo'q yo'l so'ralmaydi", async () => {
    const b = await login(makeEnv(), 1001);
    for (const q of ['', '?p=%2Fboot', '?p=%2Fbalance', '?p=%2Fshops&p=%2Fshops']) expect((await b.call('GET', `/boot${q}`)).status).toBe(400);
  });
  it("to'lov jadvali saqlanadi, noto'g'risi qabul qilinmaydi", async () => {
    const b = await login(makeEnv(), 1001);
    expect((await b.call('GET', '/reports/payouts')).json.plan).toMatchObject({ schedule: 'half', source: 'default' });
    expect((await b.call('PUT', '/reports/payouts', { schedule: 'week' })).json.plan).toMatchObject({ schedule: 'week', source: 'chosen' });
    expect((await b.call('GET', '/reports/payouts')).json.plan.schedule).toBe('week');
    expect((await b.call('PUT', '/reports/payouts', { schedule: 'yil' })).status).toBe(400);
  });
  it("o'z xarajatlari: saqlanadi, noto'g'risi va begona do'konniki qabul qilinmaydi, boshqaga ko'rinmaydi", async () => {
    const env = makeEnv();
    const a = await login(env, 1001);
    const b = await login(env, 1002);
    const own = { id: 'x1', category: 'rent', amount: 600_000, every: 'month', shopId: null, from: '2026-12-01', until: null };
    const put = (who: typeof a, list: unknown) => who.call('PUT', '/reports/own-expenses', { own: list });
    expect((await put(a, [own])).json.own).toEqual([own]);
    expect((await put(a, [{ ...own, amount: -5 }])).status).toBe(400);
    expect((await put(a, undefined)).status).toBe(400);
    const bShop = (await b.call('GET', '/shops')).json.shops[0].id;
    expect((await put(a, [{ ...own, shopId: bShop }])).status).toBe(404);
    expect((await a.call('GET', '/reports/money?from=2026-12-01&to=2026-12-31')).json.report).toMatchObject({ own: [own], whole: true, skus: [], orders: [] });
    expect((await b.call('GET', '/reports/money?from=2026-12-01&to=2026-12-31')).json.report.own).toEqual([]);
    expect((await a.call('GET', '/reports/money?from=2026-13-01&to=2026-12-31')).status).toBe(400);
    expect((await put(a, [])).json.own).toEqual([]);
  });
});

describe("Foydalanuvchilar bir-birining ma'lumotini ko'rmaydi va o'zgartira olmaydi", () => {
  async function twoUsers() {
    const env = makeEnv();
    const a = await login(env, 1001, 'Aziz');
    const b = await login(env, 1002, 'Bobur');
    const aShop = (await a.call('GET', '/shops')).json.shops[0];
    const bShop = (await b.call('GET', '/shops')).json.shops[0];
    const created = await a.call('POST', '/products', {
      name: 'Azizning ko\'ylagi',
      variants: [{ attributes: [{ name: 'Rang', value: 'Oq' }], code: 'AZ-OQ' }],
    });
    const product = created.json.product;
    const variantId: string = product.variants[0].id;
    const received = await a.call('POST', '/movements', { variantId, type: 'received', quantity: 10 });
    const batch = await a.call('POST', '/movements/batch', { type: 'received', items: [{ variantId, quantity: 5 }] });
    const aState = async () => ({
      shops: (await a.call('GET', '/shops')).json.shops,
      product: (await a.call('GET', `/products/${product.id}`)).json.product,
      movements: (await a.call('GET', `/movements?productId=${product.id}`)).json.movements,
    });
    return {
      env,
      a,
      b,
      aShop,
      bShop,
      product,
      variantId,
      movementId: received.json.movement.id as string,
      batchIds: batch.json.movements.map((m: { id: string }) => m.id) as string[],
      aState,
    };
  }

  it("har kim faqat o'z do'konlarini ko'radi; boshqa do'kon tanlansa — o'ziniki ishlatiladi", async () => {
    const t = await twoUsers();
    expect(t.aShop.id).not.toBe(t.bShop.id);
    expect((await t.b.call('GET', '/shops')).json.shops.map((s: { id: string }) => s.id)).toEqual([t.bShop.id]);
    const asA = { 'x-shop-id': t.aShop.id };
    expect((await t.b.call('GET', '/shops', undefined, asA)).json.current).toBe(t.bShop.id);
    expect((await t.b.call('GET', '/products', undefined, asA)).json.products).toEqual([]);
    expect((await t.b.call('GET', '/products?all=1')).json.products).toEqual([]);
    expect((await t.b.call('GET', '/products?archived=1', undefined, asA)).json.products).toEqual([]);
    const overview = (await t.b.call('GET', '/overview', undefined, asA)).json;
    expect(JSON.stringify(overview)).not.toContain(t.product.id);
    expect(JSON.stringify(overview)).not.toContain("Azizning");
    expect((await t.b.call('GET', '/movements', undefined, asA)).json.movements).toEqual([]);
  });

  it("Uzumdan tashqari sotuv: ombordan ayiriladi, Moliyaga qo'shiladi, Uzum sotuv tezligiga ta'sir qilmaydi", async () => {
    const t = await twoUsers();
    await t.env.repo.updateShop(t.aShop.id, { uzumShopId: 77 });
    const own = async () => (await t.a.call('GET', '/products')).json.products.find((p: { id: string }) => p.id === t.product.id).variants.find((v: { id: string }) => v.id === t.variantId);
    const before = await own();
    const sell = (body: object, who = t.a) => who.call('POST', '/movements/batch', { type: 'sold', channel: 'instagram', items: [{ variantId: t.variantId, quantity: 2, price: 150_000 }], ...body });
    expect((await sell({ channel: 'bozor' })).status).toBe(400);
    expect((await sell({ date: '2999-01-01' })).status).toBe(400);
    for (const price of [undefined, 0, -1, 1.5]) expect((await sell({ items: [{ variantId: t.variantId, quantity: 2, price }] })).status).toBe(400);
    expect((await sell({ items: [{ variantId: t.variantId, quantity: before.stock.own + 1, price: 1 }] })).status).toBe(409);
    expect((await sell({}, t.b)).status).toBe(404);
    expect((await own()).stock).toEqual(before.stock);

    const { movements } = (await sell({})).json;
    expect(movements).toMatchObject([{ type: 'sold', location: 'own', channel: 'instagram', price: 150_000, source: 'manual' }]);
    const after = await own();
    expect(after.stock).toMatchObject({ own: before.stock.own - 2, uzum: before.stock.uzum });
    expect(after.forecast).toEqual(before.forecast);
    const day = movements[0].date;
    const report = async (q: string, who = t.a) => (await who.call('GET', q)).json.report;
    expect((await report(`/reports/sales?from=${day}&to=${day}`)).units).toBe(0);
    for (const q of [`from=${day}&to=${day}`, `to=${day}`]) expect((await report(`/reports/money?${q}`)).outside).toMatchObject([{ units: 2, revenue: 300_000, channel: 'instagram', title: t.product.name }]);
    expect((await report(`/reports/money?from=${day}&to=${day}`, t.b)).outside).toEqual([]);
    expect((await t.a.call('GET', `/movements?variantId=${t.variantId}&limit=200`)).json.movements[0]).toMatchObject({ channel: 'instagram', price: 150_000 });
    await t.a.call('POST', '/movements/void', { ids: [movements[0].id] });
    expect((await own()).stock).toEqual(before.stock);
    expect((await report(`/reports/money?from=${day}&to=${day}`)).outside).toEqual([]);
  });

  it("hisobot: qo'lda kiritilgan sotuv ko'rinadi, boshqaga ko'rinmaydi; noto'g'ri sana — 400", async () => {
    const t = await twoUsers();
    const sold = (await t.a.call('POST', '/movements', { variantId: t.variantId, type: 'sold', quantity: 4, location: 'own' })).json.movement;
    const path = `/reports/sales?from=${sold.date.slice(0, 7)}-01&to=${sold.date}`;
    const mine = (await t.a.call('GET', path)).json.report;
    expect(mine).toMatchObject({ units: 4, pricedUnits: 0, issued: 0, missing: 0 });
    expect(mine.days.reduce((x: number, y: number) => x + y, 0)).toBe(4);
    expect((await t.a.call('GET', `${path}&all=1`)).json.report.units).toBe(4);
    for (const q of [path, `${path}&all=1`]) {
      const other = (await t.b.call('GET', q, undefined, { 'x-shop-id': t.aShop.id })).json.report;
      expect(other).toMatchObject({ units: 0, skus: [] });
    }
    await t.a.call('POST', `/movements/${sold.id}/void`);
    expect((await t.a.call('GET', path)).json.report.units).toBe(0);
    expect((await t.a.call('GET', `/reports/sales?to=${sold.date}`)).status).toBe(200);
    for (const q of ['from=2026-13-01&to=2026-12-31', 'from=2026-05-02&to=2026-05-01', 'from=2999-01-01&to=2999-01-02', 'month=2026-05', 'from=2026-05-01']) {
      expect((await t.a.call('GET', `/reports/sales?${q}`)).status).toBe(400);
    }
  });

  it("yo'qolgan tovarlar: natija va belgilar faqat o'z do'koniniki", async () => {
    const t = await twoUsers();
    const aShop = (await t.env.repo.getShop(t.aShop.id))!;
    await t.env.repo.updateShop(aShop.id, { uzumShopId: 77 });
    await t.env.repo.replaceUzumSkus([77], [{ skuId: 5, productId: 1, shopId: 77, skuTitle: 'AZIZ-5', sellerItemCode: null, article: null, barcode: null, characteristics: null, productTitle: 'Azizniki' } as never]);
    const row = { skuId: 5, accepted: 10, sold: 2, way: 0, returned: 0, defected: 0, active: 3, mixed: 0, scheme: 'fbo', since: [['2026-01-01', 5]], price: null };
    await t.env.repo.setSetting('uzum.lost.77', JSON.stringify({ v: 2, at: '2026-10-01T00:00:00.000Z', skus: [row], short: [] }));
    expect((await t.a.call('GET', '/lost')).json.report).toMatchObject({ linked: true, skus: [{ skuId: 5, lost: 5 }] });
    for (const q of ['/lost', '/lost?all=1']) expect(JSON.stringify((await t.b.call('GET', q, undefined, { 'x-shop-id': t.aShop.id })).json)).not.toContain('Aziz');
    const items = [{ skuId: 5, sent: 9, done: 1 }];
    expect((await t.b.call('PUT', '/lost/claims?all=1', { items }, { 'x-shop-id': t.aShop.id })).status).toBe(404);
    expect((await t.a.call('PUT', '/lost/claims', { items: 'x' })).status).toBe(400);
    expect((await t.a.call('PUT', '/lost/claims', { items })).json.report.skus[0].claim).toEqual({ sent: 4, done: 1 });
    for (const [path, item] of [['/lost/file', { skuId: 5, units: 2 }], ['/lost/prices', { skuId: 5, price: 100 }]] as const) {
      expect((await t.b.call('PUT', `${path}?all=1`, { items: [item] }, { 'x-shop-id': t.aShop.id })).status).toBe(404);
      expect((await t.a.call('PUT', path, { items: [item] })).status).toBe(200);
    }
    expect((await t.b.call('POST', '/lost/scan')).status).toBe(409);
  });

  it("ariza ma'lumotlari: faqat egasiga ko'rinadi, bazada ochiq yotmaydi, xatosi saqlanmaydi", async () => {
    const t = await twoUsers();
    const requisites = { fullName: ' Test  Sotuvchi ', company: 'YaTT Test', tin: '123 456 789', account: '20208000 0000 0000 0001', mfo: '00001' };
    expect((await t.a.call('GET', '/settings/requisites')).json).toEqual({ requisites: null });
    expect((await t.a.call('PUT', '/settings/requisites', { requisites: { ...requisites, mfo: '12' } })).status).toBe(400);
    const saved = { ...requisites, fullName: 'Test Sotuvchi', tin: '123456789', account: '20208000000000000001' };
    expect((await t.a.call('PUT', '/settings/requisites', { requisites })).json).toEqual({ requisites: saved });
    expect((await t.a.call('GET', '/settings/requisites')).json).toEqual({ requisites: saved });
    expect((await t.b.call('GET', '/settings/requisites')).json).toEqual({ requisites: null });
    const { id } = (await t.a.call('GET', '/auth/me')).json.user;
    expect(await t.env.repo.getSetting(`user.requisites.${id}`)).not.toContain('123456789');
    expect((await t.a.call('PUT', '/settings/requisites', { requisites: null })).json).toEqual({ requisites: null });
  });

  it("boshqaning do'koni, kartochkasi, varianti va yozuvlari — 404, hech narsa o'zgarmaydi", async () => {
    const t = await twoUsers();
    const before = await t.aState();
    const asA = { 'x-shop-id': t.aShop.id };
    const expect404 = async (method: string, path: string, body?: unknown) => {
      const r = await t.b.call(method, path, body, asA);
      expect(r.status, `${method} ${path}`).toBe(404);
      expect(JSON.stringify(r.json)).not.toContain("Azizning");
    };

    await expect404('PATCH', `/shops/${t.aShop.id}`, { name: 'Buzildi' });
    await expect404('GET', `/products/${t.product.id}`);
    await expect404('PATCH', `/products/${t.product.id}`, { name: 'Buzildi' });
    await expect404('POST', `/products/${t.product.id}/variants`, { attributes: [{ name: 'Rang', value: 'Qora' }], code: 'X' });
    await expect404('PATCH', `/variants/${t.variantId}`, { code: 'BUZILDI' });
    await expect404('GET', `/movements?productId=${t.product.id}`);
    await expect404('GET', `/movements?variantId=${t.variantId}`);
    await expect404('POST', '/movements', { variantId: t.variantId, type: 'sold', quantity: 1 });
    await expect404('POST', '/movements/batch', { type: 'received', items: [{ variantId: t.variantId, quantity: 1 }] });
    await expect404('POST', `/movements/${t.movementId}/void`, {});
    await expect404('POST', '/movements/void', { ids: t.batchIds });

    // B o'z do'koniga yozsa ham A'ning yozuvi aralashtirilmaydi.
    const own = await t.b.call('POST', '/products', { name: 'Boburniki', variants: [{ attributes: [], code: 'B-1' }] }, asA);
    expect(own.status).toBe(201);
    expect(own.json.product.shopId).toBe(t.bShop.id);
    const bVariant = own.json.product.variants[0].id;
    expect(
      (await t.b.call('POST', '/movements/batch', { type: 'received', items: [{ variantId: bVariant, quantity: 1 }, { variantId: t.variantId, quantity: 1 }] }))
        .status,
    ).toBe(404);

    expect(await t.aState()).toEqual(before);
    expect((await t.b.call('GET', `/movements?variantId=${bVariant}`)).json.movements).toEqual([]);
  });

  it("A'ning Uzum kaliti, holati va hodisalari B'ga ko'rinmaydi", async () => {
    const t = await twoUsers();
    const key = 'azizning-maxfiy-kaliti';
    expect((await t.a.call('PUT', '/uzum/key', { apiKey: key })).status).toBe(200);
    const uzumShop = (await t.a.call('GET', '/shops')).json.shops.find((s: { uzumShopId: number | null }) => s.uzumShopId === 7);
    const asUzum = { 'x-shop-id': uzumShop.id };

    expect((await t.b.call('GET', '/uzum/status', undefined, asUzum)).json).toMatchObject({ configured: false, shopIds: [], shopLinked: false });
    expect((await t.b.call('GET', '/uzum/events', undefined, asUzum)).json.events).toEqual([]);
    expect((await t.b.call('POST', '/uzum/sync', {}, asUzum)).json.error.code).toBe('UZUM_NOT_CONNECTED');
    expect((await t.b.call('PUT', '/uzum/sync-from', { date: '2026-01-01' }, asUzum)).status).toBe(409);
    expect((await t.b.call('DELETE', '/uzum/key', undefined, asUzum)).status).toBe(200);
    expect(await t.env.repo.getUzumKey(t.a.user.id)).not.toBeNull();
    expect((await t.b.call('GET', '/shops')).json.shops.map((s: { id: string }) => s.id)).toEqual([t.bShop.id]);
    expect((await t.a.call('GET', '/uzum/status', undefined, asUzum)).json).toMatchObject({ configured: true, shopLinked: true });

    // B'ning kaliti ham o'sha Uzum do'konini ochsa — ikkalasi a'zo.
    expect((await t.b.call('PUT', '/uzum/key', { apiKey: 'boburning-kaliti' })).status).toBe(200);
    expect((await t.b.call('GET', '/shops')).json.shops.map((s: { id: string }) => s.id)).toContain(uzumShop.id);
    expect((await t.a.call('GET', '/shops')).json.shops.map((s: { id: string }) => s.id)).toContain(uzumShop.id);
    // Lekin A'ning o'z (Uzumsiz) do'koni B'ga ochilmaydi.
    expect((await t.b.call('GET', '/shops')).json.shops.map((s: { id: string }) => s.id)).not.toContain(t.aShop.id);
  });
});
