// Xodim egasining hisobida faqat ochilgan do'kon va bo'limlarda ishlaydi; sharhlar bot orqali.
import { beforeEach, describe, expect, it } from 'vitest';
import { RepositoryAuthProvider } from '../auth/authProvider.ts';
import { SessionSigner } from '../auth/session.ts';
import { TelegramLogin } from '../auth/telegramLogin.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { UzumSyncService } from '../integrations/uzum/sync.ts';
import { InventoryService } from '../services/inventory.ts';
import { DeskService } from '../services/desk.ts';
import { PromosService } from '../services/promos.ts';
import { ReviewsService } from '../services/reviews.ts';
import { StaffService } from '../services/staff.ts';
import { MemoryRepository } from '../storage/memory/memoryRepository.ts';
import { testBox } from '../testing.ts';
import { createApp } from './app.ts';
import { staffMay } from './staffRules.ts';

const OWNER = 5001;
const WORKER = 5002;
const STRANGER = 5003;

class FakeBot implements SlotboxBot {
  calls: { action: string; telegramId: number; body: any }[] = [];
  fail: SlotboxBotError | null = null;
  async call<T>(action: string, telegramId: number, body: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ action, telegramId, body });
    if (this.fail) throw this.fail;
    if (action === 'reviews') return { shops: { 7: { connected: true, enabled: true, forbidden: false, paid_until: 1, replied: 3, ratings: {} } }, phone: '+998', price: 25_000, balance: 5_000, every: 60 } as T;
    if (action === 'reviews_waiting') return { reviews: [{ id: 1, rating: 2, text: 'yomon', created: null, product_id: 70, product: 'Parda' }], more: false } as T;
    if (action === 'reviews_recent') return { reviews: [{ id: 1, rating: 2, text: 'kichik', cons: '', created: 5, product_id: 70, product: 'Parda', answered: true }], more: false } as T;
    if (action === 'promos') return { phone: '+998', shops: { 7: { connected: true, problem: null, enabled: true, forbidden: false, checked: 9, sales: [{ id: 2, title: 'B', start: 20, finish: 30, involved: 0, suitable: 4 }, { id: 1, title: 'A', start: 1, finish: 10, involved: 1, suitable: 0 }], products: [{ id: 70, title: 'Parda', auto: true, state: 'in', reason: null, detail: null, sale: 'A', finish: 10 }], log: [{ id: 'm3', kind: 'joined', product_id: 70, title: 'Parda', sale: 'A', price: 90, at: 4 }] }, 8: { connected: false } } } as T;
    if (action === 'promo_sale') return { sale: { id: 1, title: 'A', start: 1, finish: 10, involved: 1, suitable: 0, min_price: 10, max_products: 50, editable: true }, products: [{ id: 70, title: 'Parda', skus: [{ id: 701, price: 100, sale_price: 90, max: 95 }] }], more: false } as T;
    if (action === 'promo_skus') return { skus: [{ id: 701, price: 100, max: 95, kept: null }] } as T;
    if (action.startsWith('contacts')) return { contacts: { telegram: 'slotbox', phone: 'javascript:x' }, admin: telegramId === OWNER } as T;
    return {} as T;
  }
}

async function setup() {
  const repo = new MemoryRepository();
  const inventory = new InventoryService(repo);
  const uzum = new UzumSyncService(repo, inventory, { apiFor: () => ({ shops: async () => [{ id: 7, name: 'Mira' }, { id: 8, name: 'Lola' }] }) as never, box: testBox() });
  const bot = new FakeBot();
  const make = (telegramId: number) =>
    createApp({
      repo,
      inventory,
      uzum,
      auth: new RepositoryAuthProvider(repo),
      sessions: new SessionSigner('test-session-secret'),
      telegram: new TelegramLogin(repo, { botUsername: 'bot', linkSecret: 'test-secret-not-real' }),
      reviews: new ReviewsService(repo, uzum, bot, 'bot'),
      promos: new PromosService(repo, uzum, bot, inventory),
      desk: new DeskService(bot, 'bot'),
      devLogin: { telegramId },
    });
  const enter = async (telegramId: number) => {
    const app = make(telegramId);
    const res = await app.request('/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await app.request(`/api${path}`, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, json: (await r.json()) as any };
    };
  };
  const [owner, worker, stranger] = [await enter(OWNER), await enter(WORKER), await enter(STRANGER)];
  const ownerId = (await owner('GET', '/auth/me')).json.user.id as string;
  const { shops } = await uzum.connect(ownerId, 'kalit');
  const mira = shops.find((s) => s.uzumShopId === 7)!;
  const lola = shops.find((s) => s.uzumShopId === 8)!;
  const product = (shopId: string, name: string) => inventory.createProduct(shopId, { name, lowStockThreshold: 0, variants: [{ code: name, attributes: [], initialOwn: 5 }] });
  const a = await product(mira.id, 'Parda');
  const b = await product(lola.id, 'Gilam');
  await owner('POST', '/variants/prices', { items: [{ variantId: a.variants[0]!.id, costPrice: 30_000 }] });
  const hire = async (sections: string[], shopIds = [mira.id]) => {
    const made = await owner('POST', '/staff', { name: ' Aziz  aka ', sections, shopIds });
    expect(made.status).toBe(201);
    const joined = await worker('POST', `/invites/${made.json.token}`);
    expect(joined).toEqual({ status: 200, json: { account: ownerId } });
    return made.json.member.id as string;
  };
  return { repo, bot, owner, worker, stranger, ownerId, mira, lola, a, b, hire };
}

let t: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  t = await setup();
});

describe('Taklif', () => {
  it("havola bir marta ishlaydi, xesh bazada, token ro'yxatda ko'rinmaydi", async () => {
    const made = await t.owner('POST', '/staff', { name: ' Aziz  aka ', sections: ['ombor', 'yoq'], shopIds: [t.mira.id, 'begona'] });
    expect(made.json.member).toMatchObject({ name: 'Aziz aka', sections: ['ombor'], shopIds: [t.mira.id], person: null });
    const { token } = made.json;
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(JSON.stringify(await t.repo.listStaff(t.ownerId))).not.toContain(token);
    expect(JSON.stringify((await t.owner('GET', '/staff')).json)).not.toContain(token);

    expect((await t.worker('GET', `/invites/${token}`)).json.invite).toMatchObject({ shops: ['Mira'], sections: ['ombor'], own: false });
    expect((await t.owner('POST', `/invites/${token}`)).json.error.code).toBe('OWN_INVITE');
    expect((await t.worker('POST', `/invites/${token}`)).status).toBe(200);
    expect((await t.stranger('POST', `/invites/${token}`)).status).toBe(404);
    expect((await t.stranger('GET', `/invites/${token}`)).status).toBe(404);
    const [member] = (await t.owner('GET', '/staff')).json.staff;
    expect(member).toMatchObject({ inviteUntil: null, person: { username: null } });
    // Ikkinchi marta o'sha do'konga qo'shib bo'lmaydi.
    const again = await t.owner('POST', '/staff', { name: 'B', sections: ['ombor'], shopIds: [t.mira.id] });
    expect((await t.worker('POST', `/invites/${again.json.token}`)).json.error.code).toBe('ALREADY_STAFF');
  });

  it("yangi havola eskisini o'chiradi, muddati o'tgani ishlamaydi", async () => {
    const made = await t.owner('POST', '/staff', { name: 'A', sections: ['ombor'], shopIds: [t.mira.id] });
    const next = await t.owner('POST', `/staff/${made.json.member.id}/invite`);
    expect((await t.worker('GET', `/invites/${made.json.token}`)).status).toBe(404);
    expect((await t.worker('GET', `/invites/${next.json.token}`)).status).toBe(200);
    const late = new StaffService(t.repo, () => new Date(Date.now() + 8 * 86_400_000));
    await expect(late.accept('x', next.json.token)).rejects.toMatchObject({ code: 'INVITE_GONE' });
    expect((await t.worker('GET', '/invites/yomon')).status).toBe(404);
  });

  it("ism, bo'lim va do'kon shart; begona xodimni o'zgartirib bo'lmaydi", async () => {
    const good = { name: 'A', sections: ['ombor'], shopIds: [t.mira.id] };
    for (const bad of [{ name: ' ' }, { sections: [] }, { sections: ['uzum'] }, { shopIds: [] }, { shopIds: ['x'] }]) {
      expect((await t.owner('POST', '/staff', { ...good, ...bad })).status).toBe(400);
    }
    const { member } = (await t.owner('POST', '/staff', good)).json;
    for (const [m, p] of [['PUT', ''], ['POST', '/invite'], ['DELETE', '']] as const) {
      expect((await t.stranger(m, `/staff/${member.id}${p}`, m === 'PUT' ? { ...good } : undefined)).status).toBeGreaterThanOrEqual(400);
    }
    expect((await t.owner('GET', '/staff')).json.staff).toHaveLength(1);
  });
});

describe('Xodim ruxsati', () => {
  it("faqat ochilgan do'kon va bo'lim, tannarx yashirin", async () => {
    await t.hire(['ombor']);
    const shops = await t.worker('GET', '/shops');
    expect(shops.json.shops.map((s: any) => s.name)).toEqual(['Mira']);
    expect(shops.json.account).toEqual({ id: t.ownerId, sections: ['ombor'] });

    const list = await t.worker('GET', '/products?all=1');
    expect(list.json.products.map((p: any) => p.name)).toEqual(['Parda']);
    expect(JSON.stringify(list.json)).not.toContain('30000');
    expect(JSON.stringify((await t.worker('GET', `/products/${t.a.id}`)).json)).not.toContain('30000');
    expect(JSON.stringify((await t.worker('GET', '/overview')).json)).not.toContain('30000');
    expect(JSON.stringify((await t.owner('GET', '/products')).json)).toContain('30000');

    // Boshqa do'kon: sarlavha bilan ham, id bilan ham yopiq.
    expect(JSON.stringify((await t.worker('GET', '/products', undefined, { 'x-shop-id': t.lola.id })).json)).not.toContain('Gilam');
    expect((await t.worker('GET', `/products/${t.b.id}`)).status).toBe(404);
    const count = (id: string, extra = {}) => t.worker('POST', '/movements/batch', { type: 'adjustment', location: 'own', items: [{ variantId: id, counted: 9, ...extra }] });
    expect((await count(t.b.variants[0]!.id)).status).toBe(404);
    expect((await count(t.a.variants[0]!.id, { cost: 1 })).status).toBe(403);
    expect((await count(t.a.variants[0]!.id)).status).toBe(201);

    for (const [m, p] of [['GET', '/staff'], ['POST', '/staff'], ['PUT', '/uzum/key'], ['DELETE', '/uzum/key'], ['PUT', '/uzum/sync-from'], ['PATCH', `/shops/${t.mira.id}`], ['POST', '/variants/prices'], ['PUT', '/uzum/prices'], ['GET', '/reports/sales'], ['GET', '/reports/money'], ['PUT', '/reports/own-expenses'], ['GET', '/lost'], ['GET', '/supply'], ['GET', '/reviews'], ['GET', '/promos'], ['PUT', `/promos/${t.mira.id}`], ['PUT', '/settings/tax'], ['PATCH', `/products/${t.a.id}`], ['POST', '/products']] as const) {
      expect([p, (await t.worker(m, p, m === 'GET' ? undefined : {})).status]).toEqual([p, 403]);
    }
  });

  it("begona odam sarlavha bilan kira olmaydi, o'chirilgan xodim darrov chiqadi", async () => {
    expect((await t.stranger('GET', '/shops', undefined, { 'x-account': t.ownerId })).json.error.code).toBe('ACCOUNT_LOST');
    const id = await t.hire(['narx']);
    expect(JSON.stringify((await t.worker('GET', '/products')).json)).toContain('30000');
    const edited = await t.owner('PUT', `/staff/${id}`, { name: 'Aziz', sections: ['ombor'], shopIds: [t.lola.id] });
    expect(edited.json.member).toMatchObject({ sections: ['ombor'], shopIds: [t.lola.id] });
    expect((await t.worker('GET', '/products')).json.products.map((p: any) => p.name)).toEqual(['Gilam']);
    expect((await t.owner('DELETE', `/staff/${id}`)).status).toBe(200);
    expect((await t.worker('GET', '/products', undefined, { 'x-account': t.ownerId })).status).toBe(403);
    // Sarlavhasiz — o'zining bo'sh hisobi.
    expect((await t.worker('GET', '/products?all=1')).json.products).toEqual([]);
  });

  it("o'z do'koni borligi hisobni tanlaydi, ikkalasi orasida almashadi", async () => {
    await t.hire(['ombor']);
    const { json } = await t.worker('GET', '/accounts');
    expect(json.accounts.map((a: any) => a.mine)).toEqual([true, false]);
    const own = json.accounts[0].id;
    expect((await t.worker('GET', '/shops', undefined, { 'x-account': own })).json.account).toEqual({ id: own, sections: null });
    expect((await t.owner('GET', '/accounts')).json.accounts).toEqual([]);
  });

  it("ro'yxatda yo'q yo'l xodimga yopiq", () => {
    const all = ['ombor', 'narx', 'taminot', 'yoqolgan', 'sharhlar', 'hisobotlar'] as const;
    expect(staffMay(all, 'GET', '/balance')).toBe(false);
    for (const p of ['/yangi', '/staff', '/uzum/key', '/uzum/events', '/reviews/switch', '/settings/taxes']) expect(staffMay(all, 'PUT', p)).toBe(false);
    expect(staffMay(all, 'GET', '/supply/a/1')).toBe(true);
    expect(staffMay(['ombor'], 'GET', '/supply')).toBe(false);
  });
});

describe('Sharhlar', () => {
  it("bot egasining nomidan so'raladi, xodim to'lovni yoqa olmaydi", async () => {
    await t.hire(['sharhlar']);
    const { json } = await t.worker('GET', '/reviews');
    expect(json).toMatchObject({ price: 25_000, balance: 5_000, topUpUrl: 'https://t.me/bot?start=balans', shops: [{ shopId: t.mira.id, connected: true, enabled: true, replied: 3 }] });
    expect(t.bot.calls.at(-1)).toMatchObject({ telegramId: OWNER, body: { owned: [7] } });
    expect((await t.worker('PUT', '/reviews/switch', { shopIds: [t.mira.id], on: true, price: 25_000 })).status).toBe(403);
    expect((await t.owner('PUT', '/reviews/switch', { shopIds: [t.mira.id, t.lola.id], on: true, price: 50_000 })).status).toBe(200);
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'reviews_switch', body: { shop_ids: [7, 8], on: true, price: 50_000 } });

    expect((await t.worker('GET', `/reviews/${t.mira.id}/waiting`)).json.reviews).toEqual([{ id: 1, rating: 2, text: 'yomon', created: null, image: null, product: 'Parda' }]);
    expect((await t.worker('GET', `/reviews/${t.lola.id}/waiting`)).status).toBe(404);
    expect((await t.worker('POST', `/reviews/${t.mira.id}/reply`, { reviewId: 1, text: ' Uzr ' })).status).toBe(200);
    expect(t.bot.calls.at(-1)!.body).toEqual({ shop_id: 7, review_id: 1, text: 'Uzr' });
  });

  it("matn tekshiriladi, begona do'kon rad etiladi, bot xatosi tushunarli", async () => {
    const save = (x: object) => t.owner('PUT', '/reviews', { shopIds: [t.mira.id], rating: 5, ...x });
    const before = t.bot.calls.length;
    for (const bad of [{ rating: 6 }, { uz: '' }, { uz: 'a'.repeat(501) }, { uz: 5 }]) expect((await save(bad)).status).toBe(400);
    expect((await save({ shopIds: ['x'] })).status).toBe(404);
    expect((await save({ shopIds: [] })).status).toBe(404);
    expect(t.bot.calls).toHaveLength(before);
    expect((await save({ uz: ' Rahmat ', ru: null, enabled: false })).status).toBe(200);
    expect(t.bot.calls.at(-1)!.body).toEqual({ shop_ids: [7], rating: 5, uz: 'Rahmat', ru: null, enabled: false });
    for (const [code, status] of [['short', 409], ['forbidden', 409], ['wrong_language', 400], ['timeout', 503], ['stale', 409]] as const) {
      t.bot.fail = new SlotboxBotError(code);
      expect([code, (await save({ enabled: true })).status]).toEqual([code, status]);
    }
  });
});

describe('Aksiyalar', () => {
  it("do'konlar bo'yicha, boshlanishi tartibida; ulanmagan do'kon ham ko'rinadi", async () => {
    const { json } = await t.owner('GET', '/promos');
    expect(json.shops[0]).toMatchObject({ shopId: t.mira.id, enabled: true, sales: [{ id: 1 }, { id: 2 }], products: [{ id: 70, image: null }], log: [{ productId: 70, price: 90 }] });
    expect(json.shops[1]).toMatchObject({ shopId: t.lola.id, connected: false, enabled: false, products: [] });
  });

  it("yoqish: faqat on ketadi, narx chegarasi yo'q", async () => {
    expect((await t.owner('PUT', `/promos/${t.mira.id}`, { on: true })).status).toBe(200);
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'promo_save', body: { shop_id: 7, on: true } });
  });

  it("noto'g'ri so'rov va begona do'kon botga yetmaydi", async () => {
    const before = t.bot.calls.length;
    for (const bad of [{}, { on: 1 }, { on: 'ha' }]) expect((await t.owner('PUT', `/promos/${t.mira.id}`, bad)).status).toBe(400);
    expect((await t.stranger('PUT', `/promos/${t.mira.id}`, { on: true })).status).not.toBe(200);
    expect((await t.owner('PUT', `/promos/${t.mira.id}/products/x`, { on: true })).status).toBe(404);
    expect((await t.owner('PUT', `/promos/${t.mira.id}/products/70`, {})).status).toBe(400);
    expect(t.bot.calls).toHaveLength(before);
    expect((await t.owner('PUT', `/promos/${t.mira.id}/products/70`, { on: false })).status).toBe(200);
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'promo_product', body: { shop_id: 7, product_id: 70, on: false } });
  });
});

describe('Aksiya ichidagi tovarlar', () => {
  const at = (rest = '') => `/promos/${t.mira.id}/sales/1${rest}`;
  const prices = [{ skuId: 701, price: 80 }];

  it("ro'yxat, qidiruv va SKU'lar", async () => {
    expect((await t.owner('GET', at())).json).toMatchObject({ minPrice: 10, maxProducts: 50, editable: true, products: [{ id: 70, image: null, skus: [{ id: 701, salePrice: 90, max: 95, kept: null }] }] });
    await t.owner('GET', at('?suitable=1&page=2&q=%20oq%20'));
    expect(t.bot.calls.at(-1)!.body).toEqual({ shop_id: 7, sale_id: 1, suitable: true, page: 2, search: 'oq' });
    expect((await t.owner('GET', at('/products/70'))).json).toEqual({ skus: [{ id: 701, name: '', image: null, price: 100, salePrice: null, max: 95, min: null, kept: null }] });
  });

  it("qo'shish, narx va olib tashlash aynan so'ralgani bilan ketadi", async () => {
    expect((await t.owner('PUT', at('/products/70'), { prices, title: 'Parda', change: true })).status).toBe(200);
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'promo_put', body: { shop_id: 7, sale_id: 1, product_id: 70, prices: [{ sku: 701, price: 80 }], title: 'Parda', change: true } });
    expect((await t.owner('DELETE', at('/products/70'))).status).toBe(200);
    expect(t.bot.calls.at(-1)).toMatchObject({ action: 'promo_out', body: { shop_id: 7, sale_id: 1, product_id: 70 } });
  });

  it("noto'g'ri narx, begona do'kon va xodim botga yetmaydi", async () => {
    await t.hire(['narx', 'ombor']);
    const before = t.bot.calls.length;
    for (const bad of [{}, { prices: [] }, { prices: [{ skuId: 701, price: 0 }] }, { prices: [{ skuId: 701, price: 80.5 }] }, { prices: [null] }]) expect((await t.owner('PUT', at('/products/70'), bad)).status).toBe(400);
    expect((await t.owner('DELETE', at('/products/0'))).status).toBe(404);
    for (const who of [t.stranger, t.worker]) {
      expect((await who('PUT', at('/products/70'), { prices })).status).not.toBe(200);
      expect((await who('DELETE', at('/products/70'))).status).not.toBe(200);
      expect((await who('GET', at())).status).not.toBe(200);
    }
    expect(t.bot.calls).toHaveLength(before);
  });

  it("javob kelmasa, saqlangan bo'lishi mumkinligi aytiladi", async () => {
    for (const [code, status, text] of [['timeout', 503, "bo'lishi mumkin"], ['bad_price', 409, 'chegaradan'], ['sale_closed', 409, 'ruxsat'], ['sale_full', 409, 'joy'], ['skus_changed', 409, 'yangilang']] as const) {
      t.bot.fail = new SlotboxBotError(code);
      const r = await t.owner('PUT', at('/products/70'), { prices });
      expect([code, r.status]).toEqual([code, status]);
      expect(r.json.error.message).toContain(text);
    }
    t.bot.fail = new SlotboxBotError('refused', 'Скидка мала');
    expect((await t.owner('DELETE', at('/products/70'))).json.error.message).toBe('Uzum qabul qilmadi: Скидка мала');
  });
});

describe("Taklif va bog'lanish", () => {
  it("xodim ham o'z nomidan yozadi", async () => {
    await t.hire(['ombor']);
    expect((await t.worker('POST', '/suggestions', { kind: 'idea', text: ' Yaxshi ' })).status).toBe(201);
    expect(t.bot.calls.at(-1)).toEqual({ action: 'suggest', telegramId: WORKER, body: { kind: 'idea', text: 'Yaxshi' } });
    for (const bad of [{ kind: 'idea', text: ' ' }, { kind: 'toString', text: 'a' }, { kind: 'bug', text: 'a'.repeat(2001) }]) expect((await t.worker('POST', '/suggestions', bad)).status).toBe(400);
    t.bot.fail = new SlotboxBotError('too_many');
    expect((await t.worker('POST', '/suggestions', { kind: 'bug', text: 'a' })).json.error.message).toContain('5 ta');
  });

  it('kontaktlar tozalanadi, begona havola chiqmaydi', async () => {
    const { json } = await t.worker('GET', '/contacts');
    expect(json).toEqual({ contacts: { telegram: 'slotbox', phone: null, email: null, instagram: null, hours: null, address: null }, admin: false, botUrl: 'https://t.me/bot' });
    await t.owner('PUT', '/contacts', { telegram: 'https://t.me/slot_box', phone: '90 123-45-67', instagram: '@slotbox.uz', hours: ' 9:00  –  18:00 ' });
    expect(t.bot.calls.at(-1)!.body.contacts).toEqual({ telegram: 'slot_box', phone: '+998901234567', email: null, instagram: 'slotbox.uz', hours: '9:00 – 18:00', address: null });
    const before = t.bot.calls.length;
    for (const bad of [{ telegram: 'a b' }, { phone: '12' }, { email: 'x' }, { hours: '<b>' }]) expect((await t.owner('PUT', '/contacts', bad)).status).toBe(400);
    expect(t.bot.calls).toHaveLength(before);
    t.bot.fail = new SlotboxBotError('not_admin');
    expect((await t.worker('PUT', '/contacts', {})).status).toBe(403);
  });

  it("oxirgi sharhlar xulosa uchun", async () => {
    await t.hire(['sharhlar']);
    expect((await t.worker('GET', `/reviews/${t.mira.id}/recent`)).json).toEqual({ reviews: [{ id: 1, rating: 2, text: 'kichik', cons: '', created: 5, productId: 70, image: null, product: 'Parda', answered: true }], more: false });
  });
});
