// Obuna chegaralari: do'kon, xodim, bot javobsiz qolgan holat. Yopilgan do'konning ma'lumoti o'chmaydi.
import { describe, expect, it } from 'vitest';
import { RepositoryAuthProvider } from '../auth/authProvider.ts';
import { SessionSigner } from '../auth/session.ts';
import { TelegramLogin } from '../auth/telegramLogin.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { UzumSyncService } from '../integrations/uzum/sync.ts';
import { InventoryService } from '../services/inventory.ts';
import { StaffService } from '../services/staff.ts';
import { openShopsOf, pageOf, TariffService } from '../services/tariff.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { testBox } from '../testing.ts';
import { DEFAULT_PACKAGES } from '../../domain/index.ts';
import { createApp } from './app.ts';
import { staffMay } from './staffRules.ts';

const START = { plan: 'start', none: false, closed: [], trial: false, until: null, slots: 0, next: null, exempt: false, everything: false, everything_until: null, shops: 1, staff: 0, promos: false, lost: false, trial_ok: true, refund: null, credit: 0, booking: 25_000, balance: 5_000 };
const PRO = { ...START, plan: 'pro', until: 9_000, slots: 4, shops: 3, staff: 1, promos: true, trial_ok: false, booking: 20_000 };

class FakeBot implements SlotboxBot {
  calls: { action: string; telegramId: number; body: any }[] = [];
  fail: SlotboxBotError | null = null;
  plan: any = START;
  chosen: number[] = [];
  async call<T>(action: string, telegramId: number, body: any = {}): Promise<T> {
    this.calls.push({ action, telegramId, body });
    if (action === 'balance') return { balance: 700 } as T;
    if (this.fail) throw this.fail;
    if (action === 'packages_save') return { packages: body.packages } as T;
    if (action === 'vips' || action === 'vip_save') return { vips: [], found: [], ortiqcha: 1 } as T;
    if (action === 'plan_shops') this.chosen = body.shops;
    if (action === 'plan_buy') this.plan = PRO;
    return { ...this.plan, open: this.chosen.length ? this.chosen : body.owned.slice(0, this.plan.shops ?? 99) } as T;
  }
}

async function setup(uzumShops: { id: number; name: string }[] = []) {
  const repo = new MemoryRepository();
  const inventory = new InventoryService(repo);
  const uzum = new UzumSyncService(repo, inventory, { apiFor: () => ({ shops: async () => uzumShops }) as never, box: testBox() });
  const bot = new FakeBot();
  const appFor = (telegramId: number) => createApp({ repo, inventory, uzum, auth: new RepositoryAuthProvider(repo), sessions: new SessionSigner('test-session-secret'), telegram: new TelegramLogin(repo, { botUsername: 'bot', linkSecret: 'test-secret-not-real' }), tariffs: new TariffService(repo, bot, 'bot'), devLogin: { telegramId } });
  const guest = appFor(5001);
  const enter = async (telegramId: number) => {
    const app = appFor(telegramId);
    const res = await app.request('/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await app.request(`/api${path}`, { method, headers: { cookie, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, json: (await r.json()) as any };
    };
  };
  const owner = await enter(5001);
  const me = (await repo.findUserByTelegramId(5001))!;
  const shops = [];
  for (const [uzumShopId, name] of [[7, 'Mira'], [8, 'Lola'], [9, 'Nur']] as const) {
    const shop = await repo.createShop({ name, uzumShopId });
    await repo.addShopMember({ shopId: shop.id, userId: me.id, source: 'owner' });
    shops.push(shop);
  }
  const names = async () => (await owner('GET', '/shops')).json.shops.map((s: any) => `${s.name}${s.locked ? ' (yopiq)' : ''}`);
  return { repo, inventory, bot, owner, enter, guest, me, shops, names };
}

describe('obuna', () => {
  it("bot hali so'ralmagan bo'lsa, hech narsa yopilmaydi", async () => {
    const t = await setup();
    expect(await t.names()).toEqual(['Mira', 'Lola', 'Nur']);
  });

  it("sig'magan do'kon yopiladi, ma'lumoti turadi, odam o'zi almashtira olmaydi", async () => {
    const t = await setup();
    const nur = await t.inventory.createProduct(t.shops[2]!.id, { name: 'Gilam', lowStockThreshold: 0, variants: [{ code: 'G-1', attributes: [], initialOwn: 3 }] });
    const view = await t.owner('GET', '/tariff');
    expect(view.json).toMatchObject({ changed: true, balance: 5_000, topUpUrl: 'https://t.me/bot?start=balans', tariff: { id: 'start', shops: 1, trialOk: true, slotPrice: 25_000 } });
    expect(t.bot.calls[0]).toMatchObject({ action: 'plan', telegramId: 5001, body: { owned: [7, 8, 9] } });
    expect((await t.owner('GET', '/tariff')).json.changed).toBe(false);
    expect(await t.names()).toEqual(['Mira', 'Lola (yopiq)', 'Nur (yopiq)']);
    expect((await t.owner('GET', `/products/${nur.id}`)).status).toBe(404);
    expect((await t.owner('GET', '/products?all=1')).json.products).toEqual([]);
    expect((await openShopsOf(t.repo, t.me.id)).map((s) => s.name)).toEqual(['Mira']);

    // Qaysi do'kon ochiq qolishini tanlab bo'lmaydi; obuna kattalashsa, yopig'i o'zi ochiladi.
    expect((await t.owner('PUT', '/tariff/shops', { shopIds: [t.shops[2]!.id] })).status).toBe(404);
    expect(await t.names()).toEqual(['Mira', 'Lola (yopiq)', 'Nur (yopiq)']);
    t.bot.plan = PRO;
    await t.owner('GET', '/tariff');
    expect((await t.owner('GET', `/products/${nur.id}`)).status).toBe(200);
  });

  it("Uzum kaliti ulanishi bilan chegara qo'yiladi, bot javob bermasa ham ulanadi", async () => {
    const t = await setup([{ id: 7, name: 'Mira' }, { id: 8, name: 'Lola' }, { id: 9, name: 'Nur' }]);
    const r = await t.owner('PUT', '/uzum/key', { apiKey: 'sinov-kalit' });
    expect(r.status).toBe(200);
    expect(r.json.shops.map((s: any) => s.name)).toEqual(['Mira']);
    expect(await t.names()).toEqual(['Mira', 'Lola (yopiq)', 'Nur (yopiq)']);
    t.bot.fail = new SlotboxBotError('offline');
    const again = await t.owner('PUT', '/uzum/key', { apiKey: 'yangi-kalit' });
    expect(again.status).toBe(200);
    expect(again.json.shops).toHaveLength(1);
  });

  it("sotib olish: summa va so'rov raqami botga boradi, hamma do'kon ochiladi", async () => {
    const t = await setup();
    await t.owner('GET', '/tariff');
    const good = { id: 'pro', months: 1, price: 149_000, requestId: 'request-12345' };
    for (const wrong of [{ id: 'x' }, { months: 2 }, { price: '149000' }, { requestId: 5 }]) expect((await t.owner('POST', '/tariff/buy', { ...good, ...wrong })).status).toBe(400);
    expect(t.bot.calls).toHaveLength(1);
    expect((await t.owner('POST', '/tariff/buy', good)).json.tariff).toMatchObject({ id: 'pro', slots: 4, slotPrice: 20_000 });
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'plan_buy', body: { plan: 'pro', months: 1, price: 149_000, request_id: 'request-12345' } });
    expect(await t.names()).toEqual(['Mira', 'Lola', 'Nur']);
  });

  it("aloqa uzilsa, oxirgi holat qoladi; eski bot obunani bilmasa, balans ko'rinadi", async () => {
    const t = await setup();
    await t.owner('GET', '/tariff');
    t.bot.fail = new SlotboxBotError('offline');
    expect((await t.owner('GET', '/tariff')).status).toBe(503);
    expect(await t.names()).toHaveLength(3);
    expect((await t.names())[0]).toBe('Mira');
    t.bot.fail = new SlotboxBotError('bad_request');
    expect((await t.owner('GET', '/tariff')).json).toMatchObject({ tariff: null, balance: 700 });
    for (const [code, status] of [['short', 409], ['trial_used', 409], ['too_late', 409], ['timeout', 503]] as const) {
      t.bot.fail = new SlotboxBotError(code);
      expect((await t.owner('POST', '/tariff/trial', { id: 'pro' })).status).toBe(status);
    }
    expect((await t.owner('POST', '/tariff/trial', { id: 'x' })).status).toBe(400);
  });

  it("xodimlar soni obunaga qarab; ortig'i kira olmaydi, lekin ro'yxatda qoladi", async () => {
    const t = await setup();
    const staff = new StaffService(t.repo);
    const input = { name: 'Aziz', sections: ['ombor'], shopIds: t.shops.map((s) => s.id) };
    const made = await t.owner('POST', '/staff', input);
    const worker = await t.enter(5002);
    expect((await worker('POST', `/invites/${made.json.token}`)).status).toBe(200);
    expect((await worker('GET', '/shops')).json.account.id).toBe(t.me.id);

    await t.owner('GET', '/tariff');
    expect((await t.owner('POST', '/staff', input)).json.error.code).toBe('TARIFF_STAFF');
    expect((await worker('GET', '/shops', undefined, { 'x-account': t.me.id })).json.error.code).toBe('STAFF_PAUSED');
    expect((await worker('GET', '/shops')).json.account.id).not.toBe(t.me.id);
    expect(await staff.list(t.me.id)).toHaveLength(1);

    t.bot.plan = PRO;
    await t.owner('GET', '/tariff');
    expect((await worker('GET', '/shops', undefined, { 'x-account': t.me.id })).status).toBe(200);
    expect((await t.owner('POST', '/staff', input)).json.error.code).toBe('TARIFF_STAFF');
    // Xodim yopiq do'konni ham, obunani ham ko'rmaydi.
    t.bot.plan = { ...PRO, shops: 1 };
    await t.owner('GET', '/tariff');
    expect((await worker('GET', '/shops', undefined, { 'x-account': t.me.id })).json.shops.map((s: any) => s.name)).toEqual(['Mira']);
    expect((await worker('GET', '/tariff', undefined, { 'x-account': t.me.id })).status).toBe(403);
    // Ruxsatni tahrirlash yopiq do'konlarni ro'yxatdan tushirmaydi.
    const edited = await t.owner('PUT', `/staff/${made.json.member.id}`, { ...input, shopIds: [t.shops[0]!.id] });
    expect(edited.json.member.shopIds).toHaveLength(3);
  });

  it("yo'qolgan tovarlar faqat Biznesda: boshqasida soni ko'rinadi, ro'yxat va ariza yopiq, ma'lumot turadi", async () => {
    const t = await setup();
    const row = { skuId: 5, accepted: 10, sold: 2, way: 0, returned: 0, defected: 0, active: 3, mixed: 0, scheme: 'fbo', since: [['2026-01-01', 5]], price: null };
    await t.repo.replaceUzumSkus([7], [{ skuId: 5, productId: 1, shopId: 7, skuTitle: 'G-1', sellerItemCode: null, article: null, barcode: null, characteristics: null, productTitle: 'Gilam' } as never]);
    await t.repo.setSetting('uzum.lost.7', JSON.stringify({ v: 2, at: '2026-10-01T00:00:00.000Z', skus: [row], short: [] }));
    const put = { items: [{ skuId: 5, sent: 1, done: 0 }] };
    expect((await t.owner('GET', '/lost')).json.report.skus).toHaveLength(1); // bot hali so'ralmagan
    for (const plan of [START, PRO]) {
      t.bot.plan = plan;
      expect((await t.owner('GET', '/tariff')).json.tariff.lost).toBe(false);
      const shut = await t.owner('GET', '/lost');
      expect(shut.json).toEqual({ report: null, closed: { linked: true, at: '2026-10-01T00:00:00.000Z', units: 5 } });
      expect((await t.owner('PUT', '/lost/claims', put)).json.error.code).toBe('TARIFF_NEEDED');
    }
    for (const plan of [{ ...PRO, plan: 'biznes', shops: 10, staff: null, lost: true }, { ...START, everything: true, lost: true }, { ...START, exempt: true, vip: { until: null }, lost: true }]) {
      t.bot.plan = plan;
      expect((await t.owner('GET', '/tariff')).json.tariff.lost).toBe(true);
      expect((await t.owner('GET', '/lost')).json.report.skus).toHaveLength(1);
      expect((await t.owner('PUT', '/lost/claims', put)).status).toBe(200);
    }
  });

  it("paketda yopiq sahifa: ma'lumotini server ham bermaydi, taymslot va ombor ochiq qoladi, ochilsa hammasi joyida", async () => {
    const t = await setup();
    const code = async (m: string, p: string, b?: unknown) => (await t.owner(m, p, b)).json.error?.code;
    expect(await code('GET', '/reports/payouts')).toBeUndefined(); // bot hali so'ralmagan
    t.bot.plan = { ...START, shops: 3, closed: ['taminot', 'narx', 'hisobotlar', 'tolovlar', 'sharhlar', 'aksiyalar'] };
    expect((await t.owner('GET', '/tariff')).json.changed).toBe(true);
    expect((await t.owner('GET', '/tariff')).json.changed).toBe(false);
    expect((await t.owner('GET', '/shops')).json.closed).toHaveLength(6);
    for (const [m, p] of [['GET', '/reports/sales?to=2026-10-01'], ['GET', '/reports/payouts'], ['GET', '/reviews'], ['GET', '/promos'], ['PUT', '/uzum/prices'], ['POST', `/supply/${t.shops[0]!.id}`]] as const) expect(await code(m, p, m === 'GET' ? undefined : {})).toBe('TARIFF_NEEDED');
    expect((await t.owner('GET', '/products')).status).toBe(200);
    for (const [m, p] of [['GET', '/supply'], ['PUT', '/supply/a/5/search'], ['PUT', '/supply/a/5/time'], ['GET', '/supply/searches']] as const) expect(pageOf(m, p)).toBeNull();
    t.bot.plan = PRO;
    expect((await t.owner('GET', '/tariff')).json.changed).toBe(true);
    expect((await t.owner('GET', '/reports/payouts')).status).toBe(200);
  });

  it("paketlar: botdan eslab qolinadi, kirmagan odam ham ko'radi, buzug'i saqlanmaydi", async () => {
    const t = await setup();
    const guest = async () => (await t.guest.request('/api/packages')).json() as Promise<any>;
    expect((await guest()).packages).toEqual(DEFAULT_PACKAGES);
    const next = { ...DEFAULT_PACKAGES, refundDays: 10 };
    t.bot.plan = { ...START, packages: next, admin: true };
    expect((await t.owner('GET', '/tariff')).json.admin).toBe(true);
    expect((await guest()).packages.refundDays).toBe(10);
    t.bot.plan = { ...START, packages: { plans: {} } };
    await t.owner('GET', '/tariff');
    expect((await guest()).packages.refundDays).toBe(10);
  });

  it("admin yo'llari: so'rov kirgan odamning o'z nomidan, rad javobi va xato sonlar", async () => {
    const t = await setup();
    // Xodim egasining hisobida turib ham o'z raqami bilan so'raydi: admin huquqi xodimiga o'tmaydi.
    const other = await t.enter(5002);
    await other('GET', '/admin/vips?q=ali', undefined, { 'x-account': t.me.id });
    expect(t.bot.calls.at(-1)).toEqual({ action: 'vips', telegramId: 5002, body: { q: 'ali' } });
    const saved = await t.owner('PUT', '/admin/packages', { packages: { ...DEFAULT_PACKAGES, repliesPrice: 30_000 } });
    expect(saved.json.packages.repliesPrice).toBe(30_000);
    expect((await t.owner('GET', '/packages')).json.packages.repliesPrice).toBe(30_000);
    const count = t.bot.calls.length;
    for (const packages of [null, { ...DEFAULT_PACKAGES, refundDays: -1 }]) expect((await t.owner('PUT', '/admin/packages', { packages })).status).toBe(400);
    for (const body of [{ id: 7 }, { id: 'x', on: true }, { id: 7, on: true, until: 'ertaga' }, { id: 7, on: true, note: 'a'.repeat(201) }]) expect((await t.owner('PUT', '/admin/vips', body)).status).toBe(400);
    expect(t.bot.calls).toHaveLength(count);
    expect((await t.owner('PUT', '/admin/vips', { id: 7, on: true })).json).toEqual({ vips: [], found: [] });
    expect(t.bot.calls.at(-1)!.body).toEqual({ user_id: 7, on: true, until: null, note: null, q: '' });
    t.bot.fail = new SlotboxBotError('not_admin');
    const no = await t.owner('GET', '/admin/vips');
    expect([no.status, no.json.error.code]).toEqual([403, 'NOT_ADMIN']);
    expect((await t.guest.request('/api/admin/vips')).status).toBe(401);
  });

  it('xodimga hech qaysi obuna yo‘li ochiq emas', () => {
    for (const [m, p] of [['GET', '/tariff'], ['PUT', '/tariff/shops'], ['POST', '/tariff/buy'], ['POST', '/tariff/trial'], ['POST', '/tariff/cancel']] as const) expect(staffMay(['ombor', 'narx', 'taminot', 'yoqolgan', 'sharhlar', 'hisobotlar'], m, p)).toBe(false);
  });
});
