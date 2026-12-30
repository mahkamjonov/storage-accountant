// HTTP API. Servis va avtorizatsiya qatlamlariga tayanadi, bazani bilmaydi.
// Kirgandan keyingi har bir yo'l faqat UserInventory orqali ishlaydi: foydalanuvchi faqat o'z do'konlarini ko'radi va o'zgartiradi.
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { AUTH_TEXT, isIsoDate, MOVEMENT_TYPES, PERIOD_STEPS, seesCost, todayIso, type MovementType, type Period, type Shop, type UzumEventStatus } from '../../domain/index.ts';
import type { UzumSyncService } from '../integrations/uzum/sync.ts';
import { toPublicUser, type AuthProvider, type User } from '../auth/authProvider.ts';
import type { SessionSigner } from '../auth/session.ts';
import { LOGIN_TTL_MS, PICKUP_GRACE_MS, type TelegramLogin } from '../auth/telegramLogin.ts';
import { AppError, type InventoryService } from '../services/inventory.ts';
import type { NotificationService } from '../services/notifications.ts';
import type { Actor, SupplyService } from '../services/supply.ts';
import type { DeskService } from '../services/desk.ts';
import type { PromosService } from '../services/promos.ts';
import type { ReviewsService } from '../services/reviews.ts';
import type { RequisitesService } from '../services/requisites.ts';
import { StaffService, type Account } from '../services/staff.ts';
import { pageOf, readLimits, savedPackages, type TariffService } from '../services/tariff.ts';
import { UserInventory } from '../services/userInventory.ts';
import type { Repository } from '../storage/repository.ts';
import { RateLimiter } from './rateLimit.ts';
import { hideCost, staffMay } from './staffRules.ts';

const COOKIE = 'ombor_session';
/** Telegram orqali kirishni faqat shu brauzer yakunlay oladi: maxfiy qator shu cookie'da. */
const LOGIN_COOKIE = 'ombor_login';
const LOGIN_COOKIE_PATH = '/api/auth/telegram';

export interface AppDeps {
  repo: Repository;
  inventory: InventoryService;
  uzum: UzumSyncService;
  auth: AuthProvider;
  sessions: SessionSigner;
  telegram: TelegramLogin;
  /** Telegram bildirishnomalari (berilmasa — o'chiq). */
  notifications?: NotificationService;
  /** Ariza rekvizitlari (berilmasa — saqlanmaydi). */
  requisites?: RequisitesService;
  /** Saytdan nakladnoy, nakleyka va narx (berilmasa — faqat Excel). */
  supply?: SupplyService;
  /** Sharhlarga avtojavob (berilmasa — o'chiq). */
  reviews?: ReviewsService;
  /** Aksiyalarni avtomatik o'tkazish (berilmasa — o'chiq). */
  promos?: PromosService;
  /** Takliflar va kontaktlar (berilmasa — o'chiq). */
  desk?: DeskService;
  /** Obuna va obunalar (berilmasa — cheklov yo'q). */
  tariffs?: TariffService;
  /** Faqat lokal ishlab chiqish: botsiz kirish. Netlify'da har doim null. */
  devLogin?: { telegramId: number } | null;
  /** Bazadagi bir martalik tayyorgarlik (ko'p foydalanuvchiga o'tish) — har so'rovdan oldin kutiladi. */
  ready?: () => Promise<void>;
  secureCookies?: boolean;
  /** Bitta "Hozir yangilash" so'rovi uchun vaqt (ms). Serverless'da cheklangan — qolgani keyingi so'rovda. */
  syncBudgetMs?: number;
}

type Env = { Variables: { user: User; account: Account; shop: Shop; inv: UserInventory } };

async function readJson(c: Context): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await c.req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    throw new AppError(400, 'INVALID_JSON', "So'rov noto'g'ri yuborildi. Sahifani yangilab, qaytadan urinib ko'ring.");
  }
}

/** Eng katta so'rov (2000 qatorli ro'yxat) ham bundan ancha kichik. */
const MAX_BODY = 1024 * 1024;

/** Bitta foydalanuvchi, bir daqiqada. Odatdagi ishlatishda bunga yaqin ham kelinmaydi. */
const PER_USER = 300;
/** `/boot` orqali so'rasa bo'ladigan o'qishlar: faqat bazadan, tez javob beradiganlari. */
const BOOT = new Set(['/auth/me', '/shops', '/accounts', '/settings/tax', '/products', '/products?all=1', '/reports/payouts']);
/** Uzum yoki botga boradigan og'ir amallar. */
const HEAVY: [RegExp, number][] = [
  [/^\/notifications\/test$/, 5],
  [/^\/suggestions$/, 5],
  [/^\/tariff\//, 20],
  [/^\/admin\//, 60],
  [/^\/uzum\/key$/, 10],
  [/^\/(uzum\/sync|reports\/collect|lost\/scan)$/, 90],
];
/** Kirishsiz, bitta manzildan: yangi kirish so'rovlari. */
const LOGIN_STARTS = 60;

const tooMany = () => new AppError(429, 'TOO_MANY', "Juda ko'p so'rov yuborildi. Bir daqiqadan keyin qaytadan urinib ko'ring.");

/** Baza javob bermayotgan bo'lsa — foydalanuvchiga aytiladigan sabab, aks holda null. Texnik tafsilot faqat jurnalda. */
function databaseProblem(err: unknown): string | null {
  const e = err as { code?: string; message?: string };
  if (/quota|exceeded/i.test(e?.message ?? '')) {
    return "Ma'lumotlar bazasining oylik limiti tugagan. Tez orada tiklaymiz.";
  }
  const codes = ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', '28P01', '28000', '3D000', '08001', '08006', '57P01', '57P03', '53300'];
  if (e?.code === '55P03' || e?.code === '57014') return "Server hozir band. Bir ozdan keyin qaytadan urinib ko'ring.";
  const msg = e?.message ?? '';
  if ((e?.code && codes.includes(e.code)) || /connect|connection|password authentication|SSL|self.signed|certificate|Invalid URL|getaddrinfo|timeout/i.test(msg)) {
    return "Ma'lumotlar bazasi hozir javob bermayapti. Bir ozdan keyin qaytadan urinib ko'ring.";
  }
  return null;
}

function intParam(value: string | undefined, fallback: number, max: number): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
}

export function createApp(deps: AppDeps) {
  const { repo, inventory, uzum, auth, sessions, telegram } = deps;
  const staff = new StaffService(repo);
  const app = new Hono<Env>().basePath('/api');
  const limiter = new RateLimiter();

  const sessionCookie = (c: Context, userId: string) =>
    setCookie(c, COOKIE, sessions.issue(userId), {
      httpOnly: true,
      sameSite: 'Lax',
      secure: deps.secureCookies ?? false,
      path: '/',
      maxAge: Math.floor(sessions.maxAgeMs / 1000),
    });

  app.onError((err, c) => {
    if (err instanceof AppError) return c.json({ error: { code: err.code, message: err.message } }, err.status);
    console.error(err);
    const db = databaseProblem(err);
    if (db) {
      return c.json({ error: { code: 'DB_UNAVAILABLE', message: db } }, 503);
    }
    return c.json({ error: { code: 'INTERNAL', message: "Kutilmagan xatolik yuz berdi. Bir ozdan keyin qaytadan urinib ko'ring." } }, 500);
  });

  // API javoblari keshlanmaydi (kirish holati, qoldiq — doim yangi).
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  app.use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY,
      onError: () => {
        throw new AppError(413, 'TOO_LARGE', "So'rov juda katta. Ro'yxatni bo'lib yuboring.");
      },
    }),
  );

  // Holatni tekshirish (kirishsiz): server ishlayaptimi va bazaga ulanadimi.
  app.get('/health', async (c) => {
    try {
      await repo.getSetting('schema.version');
      return c.json({ ok: true, db: 'ok', reports: deps.notifications?.available ?? false });
    } catch (err) {
      console.error(err);
      return c.json({ ok: false, db: databaseProblem(err) ?? 'xato' }, 503);
    }
  });

  // Bazadagi bir martalik tayyorgarlik tugaguncha hech qaysi so'rov bajarilmaydi.
  app.use('*', async (_c, next) => {
    await deps.ready?.();
    await next();
  });

  // Birinchi ekran: bir nechta o'qish bitta so'rovda. Har biri o'z yo'lidan to'liq o'tadi (kirish, ruxsat, cheklov) — bu yerda huquq yo'q.
  app.get('/boot', async (c) => {
    const paths = c.req.queries('p') ?? [];
    if (paths.length === 0 || paths.length > BOOT.size || new Set(paths).size !== paths.length || paths.some((p) => !BOOT.has(p))) throw new AppError(400, 'INVALID_BOOT', "So'rov noto'g'ri yuborildi.");
    const parts = await Promise.all(
      paths.map(async (path) => {
        const res = await app.fetch(new Request(new URL(`/api${path}`, c.req.url), { headers: c.req.raw.headers }));
        return [path, res.status, await res.json()] as const;
      }),
    );
    return c.json({ parts });
  });

  // Bot tasdig'i (Slotbox boti chaqiradi). Javoblar bot bilan kelishilgan ko'rinishda: {"ok":...}.
  // Imzo xom tana baytlari ustidan tekshiriladi, shuning uchun JSON tekshiruvidan oldin.
  app.post('/auth/telegram/confirm', async (c) => {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    const result = await telegram.confirm(raw, c.req.header('x-slotbox-signature'));
    return c.json(result.body, result.status);
  });

  // O'zgartiruvchi so'rovlar faqat JSON bo'lishi kerak: boshqa saytdan oddiy forma orqali yuborib bo'lmaydi.
  app.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (!(c.req.header('content-type') ?? '').includes('application/json')) {
        throw new AppError(400, 'JSON_REQUIRED', "So'rov noto'g'ri yuborildi.");
      }
    }
    await next();
  });

  // ---------- Kirish ----------

  /** Kirish sahifasi uchun: qaysi usullar yoqilgan. */
  app.get('/auth/options', (c) => c.json({ telegram: telegram.enabled, devLogin: Boolean(deps.devLogin) }));

  app.post('/auth/telegram/start', async (c) => {
    if (!telegram.enabled) throw new AppError(503, 'TELEGRAM_NOT_CONFIGURED', AUTH_TEXT.notConfigured);
    // Manzilni Netlify o'zi yozadi, brauzer soxtalashtira olmaydi. Lokalda yo'q — cheklanmaydi.
    const ip = c.req.header('x-nf-client-connection-ip');
    if (ip && !limiter.allow(`login:${ip}`, LOGIN_STARTS)) throw tooMany();
    const { pollSecret, ...request } = await telegram.start();
    setCookie(c, LOGIN_COOKIE, pollSecret, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: deps.secureCookies ?? false,
      path: LOGIN_COOKIE_PATH,
      maxAge: Math.floor((LOGIN_TTL_MS + PICKUP_GRACE_MS) / 1000),
    });
    return c.json(request);
  });

  app.get('/auth/telegram/status', async (c) => {
    const result = await telegram.poll(getCookie(c, LOGIN_COOKIE));
    if (result.status === 'pending') return c.json(result);
    deleteCookie(c, LOGIN_COOKIE, { path: LOGIN_COOKIE_PATH });
    if (result.status === 'expired') return c.json(result);
    const user = await auth.getUser(result.userId);
    if (!user) return c.json({ status: 'expired' });
    sessionCookie(c, user.id);
    return c.json({ status: 'ok', user });
  });

  // Faqat lokal ishlab chiqish (DEV_LOGIN_TELEGRAM_ID, Netlify'da emas): botsiz kirish.
  app.post('/auth/dev-login', async (c) => {
    if (!deps.devLogin) throw new AppError(404, 'NOT_FOUND', 'Topilmadi.');
    const telegramId = deps.devLogin.telegramId;
    const user =
      (await repo.findUserByTelegramId(telegramId)) ??
      (await repo.saveTelegramUser({ telegramId, firstName: 'Dasturchi', lastName: null, username: null, language: 'uz' }));
    sessionCookie(c, user.id);
    return c.json({ user: toPublicUser(user) });
  });

  app.post('/auth/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // Narxlar hammaga ochiq: bosh sahifa va "Obuna yangilash" kirmagan odamga ham ko'rinadi.
  app.get('/packages', async (c) => c.json({ packages: await savedPackages(repo) }));

  // Quyidagi barcha yo'llar kirishni talab qiladi.
  app.use('*', async (c, next) => {
    const session = sessions.verify(getCookie(c, COOKIE));
    const user = session ? await auth.getUser(session.uid) : null;
    if (!user) throw new AppError(401, 'UNAUTHORIZED', AUTH_TEXT.unauthorized);
    if (!limiter.allow(user.id, PER_USER)) throw tooMany();
    if (c.req.method !== 'GET') {
      const path = c.req.path.replace(/^\/api/, '');
      const heavy = HEAVY.find(([re]) => re.test(path));
      if (heavy && !limiter.allow(`${user.id}${path}`, heavy[1])) throw tooMany();
    }
    c.set('user', user);
    await next();
  });

  app.get('/auth/me', (c) => c.json({ user: c.get('user') }));

  // Taklifni ko'rish va qabul qilish: hisob tanlanishidan oldin, chunki odam hali hech qaysi do'konda bo'lmasligi mumkin.
  app.get('/invites/:token', async (c) => c.json({ invite: await staff.preview(c.get('user').id, c.req.param('token')) }));
  app.post('/invites/:token', async (c) => c.json(await staff.accept(c.get('user').id, c.req.param('token'))));
  app.get('/accounts', async (c) => c.json({ accounts: await staff.accounts(c.get('user').id) }));

  // Admin sahifasi: hisob va do'kondan oldin, chunki so'rov doim kirgan odamning o'z nomidan (birovning xodimi bo'lsa ham). Adminligini bot tekshiradi.
  const admins = (): TariffService => {
    if (!deps.tariffs) throw new AppError(503, 'TARIFF_DOWN', "Obuna xizmati ulanmagan.");
    return deps.tariffs;
  };
  const self = (c: Context<Env>) => ({ telegramId: c.get('user').telegramId });
  app.put('/admin/packages', async (c) => c.json({ packages: await admins().savePackages(self(c), (await readJson(c)).packages) }));
  app.get('/admin/vips', async (c) => c.json(await admins().vips(self(c), c.req.query('q') ?? '')));
  app.put('/admin/vips', async (c) => c.json(await admins().setVip(self(c), await readJson(c))));

  // Kimning hisobi: o'ziniki yoki u xodim bo'lgan egasiniki. Xodimga faqat ochilgan bo'limlar (./staffRules.ts).
  app.use('*', async (c, next) => {
    const account = await staff.account(c.get('user').id, c.req.header('x-account') || undefined);
    if (account.sections && !staffMay(account.sections, c.req.method, c.req.path.replace(/^\/api/, ''))) {
      throw new AppError(403, 'NO_ACCESS', "Bu bo'lim sizga ochilmagan. Do'kon egasidan so'rang.");
    }
    const page = pageOf(c.req.method, c.req.path.replace(/^\/api/, ''));
    if (page && (await readLimits(repo, account.ownerId)).closed?.includes(page)) throw new AppError(403, 'TARIFF_NEEDED', "Bu sahifa hozirgi obunangizda yopiq.");
    c.set('account', account);
    c.set('inv', new UserInventory(repo, inventory, account.ownerId, account.shopIds));
    await next();
  });
  const ownerId = (c: Context<Env>) => c.get('account').ownerId;
  const shown = <T extends Parameters<typeof hideCost>[0]>(c: Context<Env>, list: T[]) => (seesCost(c.get('account').sections) ? list : list.map(hideCost));

  // Joriy do'kon: interfeys har so'rovda "X-Shop-Id" sarlavhasini yuboradi. Bo'lmasa yoki foydalanuvchiniki bo'lmasa —
  // uning birinchi do'koni.
  app.use('*', async (c, next) => {
    c.set('shop', await c.get('inv').resolveShop(c.req.header('x-shop-id')));
    await next();
  });

  // ---------- Do'konlar ----------

  app.get('/shops', async (c) => c.json({ shops: [...(await c.get('inv').listShops()), ...(await c.get('inv').lockedShops())], current: c.get('shop').id, supply: deps.supply?.available ?? false, needsKey: !c.get('account').sections && (await uzum.needsKey(ownerId(c))), closed: (await readLimits(repo, ownerId(c))).closed ?? [], account: { id: ownerId(c), sections: c.get('account').sections } }));

  app.patch('/shops/:id', async (c) => {
    const { name } = await readJson(c);
    return c.json({ shop: await c.get('inv').renameShop(c.req.param('id'), name) });
  });

  // ---------- Bosh sahifa ----------

  app.get('/overview', async (c) => {
    const shop = c.get('shop');
    const inv = c.get('inv');
    const [overview, uzumToday] = await Promise.all([inv.overview(shop.id), inv.uzumToday(shop.id)]);
    const low = seesCost(c.get('account').sections) ? overview.low : overview.low.map((x) => ({ ...x, variant: { ...x.variant, costPrice: null, pricing: { ...x.variant.pricing, cost: null, costSource: null } } }));
    return c.json({ ...overview, low, uzumToday });
  });

  // ---------- Mahsulotlar ----------

  app.get('/products', async (c) => {
    // ?all=1 — barcha do'konlar mahsulotlari bitta ro'yxatda.
    if (c.req.query('all') === '1') return c.json({ products: shown(c, await c.get('inv').listAllProducts()) });
    const products = await c.get('inv').listProducts(c.get('shop').id, { includeArchived: c.req.query('archived') === '1' });
    return c.json({ products: shown(c, products) });
  });

  // Sotuv hisoboti: ?from=YYYY-MM-DD&to=YYYY-MM-DD (`from` berilmasa — birinchi sotuvdan), ?all=1 — barcha do'konlar
  const periodIn = (c: { req: { query: (key: string) => string | undefined } }): Period => {
    const from = c.req.query('from') ?? null;
    const to = c.req.query('to');
    if (!isIsoDate(to) || (from !== null && (!isIsoDate(from) || from > to || from > todayIso()))) {
      throw new AppError(400, 'INVALID_PERIOD', "Sanalar noto'g'ri. Sahifani yangilab, qaytadan tanlang.");
    }
    return { from, to, by: PERIOD_STEPS.find((s) => s === c.req.query('by')) };
  };
  app.get('/reports/sales', async (c) => c.json({ report: await c.get('inv').salesReport(c.req.query('all') === '1' ? null : c.get('shop').id, periodIn(c)) }));

  // Moliya sahifasi: hamma do'kon birga
  app.get('/reports/money', async (c) => c.json({ report: await c.get('inv').money(periodIn(c)) }));
  app.put('/reports/own-expenses', async (c) => c.json({ own: await c.get('inv').setOwnExpenses((await readJson(c)).own) }));

  app.get('/reports/payouts', async (c) => c.json({ plan: await c.get('inv').payouts() }));
  app.put('/reports/payouts', async (c) => {
    await c.get('inv').setPayoutSchedule((await readJson(c)).schedule);
    return c.json({ plan: await c.get('inv').payouts() });
  });

  /** Ulanishdan oldingi sotuvlarni yig'ish. `done: false` — davom ettirish uchun yana chaqiriladi. */
  app.post('/reports/collect', async (c) => c.json(await uzum.scanPast(ownerId(c), { budgetMs: deps.syncBudgetMs })));

  // Uzumda yo'qolgan tovarlar: ?all=1 — barcha do'konlar
  const lost = (c: Context<Env>) => c.get('inv').lost(c.req.query('all') === '1' ? null : c.get('shop').id);
  /** Obunada yo'q bo'lsa, ro'yxat berilmaydi, faqat nechta topilmagani: sahifa nima berishini odam o'z sonida ko'radi. */
  const lostOpen = async (c: Context<Env>) => (await readLimits(repo, ownerId(c))).lost !== false;
  app.use('/lost/*', async (c, next) => {
    if (c.req.method === 'PUT' && !(await lostOpen(c))) throw new AppError(403, 'TARIFF_NEEDED', "«Yo'qolgan tovarlar» hozirgi obunangizda yopiq.");
    await next();
  });
  app.get('/lost', async (c) => {
    const report = await lost(c);
    if (await lostOpen(c)) return c.json({ report });
    return c.json({ report: null, closed: { linked: report.linked, at: report.at, units: report.skus.reduce((n, s) => n + Math.max(0, s.lost - s.claim.done), 0) } });
  });

  /** Uzum hujjatlarini o'qib, hisobni yangilaydi. `done: false` — vaqt tugadi, davom ettirish uchun yana chaqiriladi. */
  app.post('/lost/scan', async (c) => c.json(await uzum.scanLost(ownerId(c), { budgetMs: deps.syncBudgetMs })));

  app.put('/lost/claims', async (c) => {
    const { items } = await readJson(c);
    await c.get('inv').setLostClaims(items);
    return c.json({ report: await lost(c) });
  });

  /** Ariza fayli yuklab olindi: yuborilgani keyin so'raladi. */
  app.put('/lost/file', async (c) => {
    await c.get('inv').noteLostFile((await readJson(c)).items);
    return c.json({ report: await lost(c) });
  });

  /** Uzumda narxi yo'q SKU uchun sotuvchi yozgan narx. */
  app.put('/lost/prices', async (c) => {
    await c.get('inv').setLostPrices((await readJson(c)).items);
    return c.json({ report: await lost(c) });
  });

  // Ariza uchun ism, INN va hisob raqami: faqat o'ziniki, bazada shifrlangan
  app.get('/settings/requisites', async (c) => c.json({ requisites: deps.requisites ? await deps.requisites.get(c.get('user').id) : null }));

  app.put('/settings/requisites', async (c) => {
    if (!deps.requisites) throw new AppError(503, 'UNAVAILABLE', "Ma'lumotlarni saqlash serverda yoqilmagan.");
    const { requisites } = await readJson(c);
    return c.json({ requisites: await deps.requisites.set(c.get('user').id, requisites) });
  });

  app.get('/settings/tax', async (c) => c.json({ rate: await c.get('inv').getTaxRate() }));

  app.put('/settings/tax', async (c) => {
    const { rate } = (await readJson(c)) as { rate?: unknown };
    return c.json({ rate: await c.get('inv').setTaxRate(rate ?? null) });
  });

  app.post('/products', async (c) => {
    const product = await c.get('inv').createProduct(c.get('shop').id, await readJson(c));
    return c.json({ product }, 201);
  });

  app.get('/products/:id', async (c) => c.json({ product: shown(c, [await c.get('inv').getProduct(c.req.param('id'))])[0] }));

  app.patch('/products/:id', async (c) => {
    const product = await c.get('inv').updateProduct(c.req.param('id'), await readJson(c));
    return c.json({ product });
  });

  app.post('/products/:id/variants', async (c) => {
    const product = await c.get('inv').addVariant(c.req.param('id'), await readJson(c));
    return c.json({ product }, 201);
  });

  app.patch('/variants/:id', async (c) => {
    const product = await c.get('inv').updateVariant(c.req.param('id'), await readJson(c));
    return c.json({ product });
  });

  app.post('/variants/prices', async (c) => {
    const body = (await readJson(c)) as { items?: unknown };
    return c.json(await c.get('inv').updatePrices(body.items));
  });

  // ---------- Harakatlar ----------

  app.get('/movements', async (c) => {
    const types = (c.req.query('type') ?? '')
      .split(',')
      .filter((t): t is MovementType => MOVEMENT_TYPES.includes(t as MovementType));
    const limit = intParam(c.req.query('limit'), 50, 200);
    const offset = intParam(c.req.query('offset'), 0, Number.MAX_SAFE_INTEGER);
    // Keyingi sahifa bormi — bittasini ortiq so'rab bilamiz.
    const rows = await c.get('inv').listMovements({
      shopId: c.get('shop').id,
      productId: c.req.query('productId') || undefined,
      variantId: c.req.query('variantId') || undefined,
      types,
      limit: limit + 1,
      offset,
    });
    return c.json({ movements: rows.slice(0, limit), hasMore: rows.length > limit });
  });

  app.post('/movements', async (c) => c.json(await c.get('inv').recordMovement(await readJson(c)), 201));

  app.post('/movements/batch', async (c) => {
    const body = await readJson(c);
    if (!seesCost(c.get('account').sections) && Array.isArray(body.items) && body.items.some((i) => (i as { cost?: unknown } | null)?.cost !== undefined)) {
      throw new AppError(403, 'NO_ACCESS', "Tannarxni o'zgartirish sizga ochilmagan.");
    }
    return c.json(await c.get('inv').recordBatch(body), 201);
  });

  app.post('/movements/void', async (c) => {
    const { ids } = await readJson(c);
    return c.json(await c.get('inv').voidBatch(ids));
  });

  app.post('/movements/:id/void', async (c) => c.json(await c.get('inv').voidMovement(c.req.param('id'))));

  // ---------- Uzum ----------

  app.get('/uzum/status', async (c) => {
    const status = await uzum.status(ownerId(c), c.get('shop'));
    if (!c.get('account').sections) return c.json(status);
    const open = new Set((await c.get('inv').ownShops()).map((s) => s.uzumShopId));
    return c.json({ ...status, shopIds: status.shopIds.filter((id) => open.has(id)) });
  });

  app.post('/uzum/sync', async (c) => {
    const userId = ownerId(c);
    const report = await uzum.sync(userId, { budgetMs: deps.syncBudgetMs });
    return c.json({ report, status: await uzum.status(userId, c.get('shop')) });
  });

  app.put('/uzum/sync-from', async (c) => {
    const { date } = await readJson(c);
    if (!isIsoDate(date)) throw new AppError(400, 'INVALID_DATE', "Sanani to'g'ri tanlang.");
    await uzum.setSyncFrom(ownerId(c), date);
    return c.json(await uzum.status(ownerId(c), c.get('shop')));
  });

  // O'z Uzum API kalitini ulash (yoki almashtirish). Kalit faqat shifrlangan holda saqlanadi va qaytarilmaydi.
  app.put('/uzum/key', async (c) => {
    const { apiKey } = await readJson(c);
    const linked = (await uzum.connect(ownerId(c), apiKey)).shops;
    const shops = deps.tariffs ? await deps.tariffs.limitShops(await actor(c), linked) : linked;
    return c.json({ shops, status: await uzum.status(ownerId(c), c.get('shop')) });
  });

  app.delete('/uzum/key', async (c) => {
    await uzum.disconnect(ownerId(c));
    return c.json({ ok: true });
  });

  app.get('/uzum/events', async (c) => {
    const statuses = (c.req.query('status') ?? '').split(',').filter(Boolean) as UzumEventStatus[];
    const limit = intParam(c.req.query('limit'), 100, 500);
    return c.json({ events: await uzum.listEvents(c.get('shop'), statuses.length ? statuses : undefined, limit) });
  });

  // ---------- Uzumga ta'minlash (nakladnoy, taymslot, nakleyka) va Uzumdagi narx ----------

  const supply = () => {
    if (!deps.supply) throw new AppError(503, 'SUPPLY_DOWN', 'Nakladnoy yaratish serverda sozlanmagan.');
    return deps.supply;
  };
  const actor = async (c: Context<Env>): Promise<Actor> => {
    // Xodim egasining nomidan ishlaydi: bot ruxsati va balansi egasiniki.
    const user = c.get('user');
    const id = ownerId(c);
    const [owner, shops] = await Promise.all([id === user.id ? user : auth.getUser(id), c.get('inv').ownShops()]);
    return { id, telegramId: owner!.telegramId, shops };
  };
  const invoiceId = (c: Context<Env>): number => {
    const n = Number(c.req.param('id'));
    if (!Number.isSafeInteger(n) || n <= 0) throw new AppError(404, 'NOT_FOUND', 'Nakladnoy topilmadi.');
    return n;
  };
  const shopOf = (c: Context<Env>): string => c.req.param('shopId')!;

  // Xodimga yopiq (staffRules): balans egasiniki.
  // ---------- Obunalar (faqat egasi) ----------

  const tariffs = (): TariffService => {
    if (!deps.tariffs) throw new AppError(503, 'TARIFF_DOWN', "Obuna xizmati ulanmagan.");
    return deps.tariffs;
  };
  app.get('/tariff', async (c) => c.json(await tariffs().view(await actor(c))));
  app.post('/tariff/trial', async (c) => c.json(await tariffs().start(await actor(c), (await readJson(c)).id)));
  app.post('/tariff/buy', async (c) => c.json(await tariffs().buy(await actor(c), await readJson(c))));
  app.post('/tariff/cancel', async (c) => c.json(await tariffs().cancel(await actor(c), (await readJson(c)).amount)));

  app.get('/balance', async (c) => c.json(await supply().balance(await actor(c))));
  app.get('/supply', async (c) => c.json({ supplies: await supply().list(await actor(c)) }));
  app.get('/supply/searches', async (c) => c.json(await supply().searches(await actor(c))));
  app.get('/supply/labels/types', async (c) => c.json({ types: await supply().labelTypes(await actor(c)) }));
  app.get('/supply/access', async (c) => c.json(await supply().accessAll(await actor(c), c.req.query('fresh') === '1')));
  app.get('/supply/:shopId/access', async (c) => c.json(await supply().access(await actor(c), shopOf(c), c.req.query('fresh') === '1')));
  app.post('/supply/:shopId/slots', async (c) => c.json(await supply().slots(await actor(c), shopOf(c), await readJson(c))));
  app.post('/supply/:shopId/labels', async (c) => c.json(await supply().labels(await actor(c), shopOf(c), await readJson(c))));
  app.post('/supply/:shopId', async (c) => c.json({ supply: await supply().create(await actor(c), shopOf(c), await readJson(c)) }, 201));
  app.get('/supply/:shopId/:id', async (c) => c.json({ supply: await supply().one(await actor(c), shopOf(c), invoiceId(c)) }));
  app.put('/supply/:shopId/:id/time', async (c) => c.json({ supply: await supply().setTime(await actor(c), shopOf(c), invoiceId(c), (await readJson(c)).timeFrom) }));
  app.put('/supply/:shopId/:id/search', async (c) => c.json({ supply: await supply().search(await actor(c), shopOf(c), invoiceId(c), (await readJson(c)).days) }));
  app.delete('/supply/:shopId/:id/search', async (c) => c.json({ supply: await supply().stopSearch(await actor(c), shopOf(c), invoiceId(c)) }));
  app.put('/supply/:shopId/:id/done', async (c) => c.json(await supply().setDone(await actor(c), invoiceId(c), (await readJson(c)).done)));
  app.get('/supply/:shopId/:id/act', async (c) => c.json(await supply().act(await actor(c), shopOf(c), invoiceId(c))));
  app.delete('/supply/:shopId/:id', async (c) => {
    await supply().cancel(await actor(c), shopOf(c), invoiceId(c));
    return c.json({ ok: true });
  });

  app.put('/uzum/prices', async (c) => c.json(await supply().setPrices(await actor(c), (await readJson(c)).items)));

  // ---------- Sharhlar ----------

  const reviews = () => {
    if (!deps.reviews) throw new AppError(503, 'REVIEWS_OFF', 'Sharhlarga javob yozish serverda sozlanmagan.');
    return deps.reviews;
  };
  app.get('/reviews', async (c) => c.json(await reviews().overview(await actor(c), c.req.query('fresh') === '1')));
  app.put('/reviews', async (c) => {
    await reviews().save(await actor(c), await readJson(c));
    return c.json({ ok: true });
  });
  app.put('/reviews/switch', async (c) => {
    await reviews().toggle(await actor(c), await readJson(c));
    return c.json({ ok: true });
  });
  app.get('/reviews/:shopId/waiting', async (c) => c.json(await reviews().waiting(await actor(c), shopOf(c))));
  app.post('/reviews/:shopId/reply', async (c) => {
    await reviews().reply(await actor(c), shopOf(c), await readJson(c));
    return c.json({ ok: true });
  });

  app.get('/reviews/:shopId/recent', async (c) => c.json(await reviews().recent(await actor(c), shopOf(c))));

  // ---------- Aksiyalar (faqat egasi: narx o'zgaradi) ----------

  const promos = () => {
    if (!deps.promos) throw new AppError(503, 'PROMOS_OFF', 'Aksiyalar serverda sozlanmagan.');
    return deps.promos;
  };
  app.get('/promos', async (c) => c.json(await promos().overview(await actor(c), c.req.query('fresh') === '1')));
  app.put('/promos/:shopId', async (c) => {
    await promos().save(await actor(c), shopOf(c), await readJson(c));
    return c.json({ ok: true });
  });
  app.put('/promos/:shopId/limits', async (c) => {
    await promos().setLimits(await actor(c), shopOf(c), await readJson(c));
    return c.json({ ok: true });
  });
  app.put('/promos/:shopId/products/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id) || id <= 0) throw new AppError(404, 'NOT_FOUND', 'Tovar topilmadi.');
    await promos().setProduct(await actor(c), shopOf(c), id, (await readJson(c)).on);
    return c.json({ ok: true });
  });
  const uzumId = (c: Context<Env>, name: 'sale' | 'product') => {
    const id = Number(c.req.param(name));
    if (!Number.isSafeInteger(id) || id <= 0) throw new AppError(404, 'NOT_FOUND', name === 'sale' ? 'Aksiya topilmadi.' : 'Tovar topilmadi.');
    return id;
  };
  app.get('/promos/:shopId/sales/:sale', async (c) =>
    c.json(await promos().sale(await actor(c), shopOf(c), uzumId(c, 'sale'), { suitable: c.req.query('suitable') === '1', page: Number(c.req.query('page') ?? 0), search: c.req.query('q') })),
  );
  app.get('/promos/:shopId/sales/:sale/products/:product', async (c) => c.json({ skus: await promos().skus(await actor(c), shopOf(c), uzumId(c, 'sale'), uzumId(c, 'product')) }));
  app.put('/promos/:shopId/sales/:sale/products/:product', async (c) => {
    await promos().put(await actor(c), shopOf(c), uzumId(c, 'sale'), uzumId(c, 'product'), await readJson(c));
    return c.json({ ok: true });
  });
  app.delete('/promos/:shopId/sales/:sale/products/:product', async (c) => {
    await promos().remove(await actor(c), shopOf(c), uzumId(c, 'sale'), uzumId(c, 'product'));
    return c.json({ ok: true });
  });

  // ---------- Taklif va bog'lanish (har kim o'z nomidan, xodim ham) ----------

  const desk = () => {
    if (!deps.desk) throw new AppError(503, 'DESK_OFF', 'Bu xizmat serverda sozlanmagan.');
    return deps.desk;
  };
  app.get('/contacts', async (c) => c.json(await desk().contacts(c.get('user').telegramId)));
  app.put('/contacts', async (c) => c.json(await desk().saveContacts(c.get('user').telegramId, await readJson(c))));
  app.post('/suggestions', async (c) => {
    await desk().suggest(c.get('user').telegramId, await readJson(c));
    return c.json({ ok: true }, 201);
  });

  // ---------- Xodimlar (faqat egasi: xodimga ./staffRules.ts yopadi) ----------

  app.get('/staff', async (c) => c.json({ staff: await staff.list(ownerId(c)) }));
  app.post('/staff', async (c) => c.json(await staff.create(ownerId(c), await c.get('inv').ownShops(), await readJson(c)), 201));
  app.put('/staff/:id', async (c) => c.json({ member: await staff.update(ownerId(c), await c.get('inv').ownShops(), c.req.param('id'), await readJson(c)) }));
  app.post('/staff/:id/invite', async (c) => c.json(await staff.renew(ownerId(c), c.req.param('id'))));
  app.delete('/staff/:id', async (c) => {
    await staff.remove(ownerId(c), c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---------- Telegram bildirishnomalari ----------

  const notifications = () => {
    if (!deps.notifications) throw new AppError(503, 'TELEGRAM_NOT_CONFIGURED', 'Telegram bildirishnomalari serverda sozlanmagan.');
    return deps.notifications;
  };

  app.get('/notifications', async (c) => c.json(await notifications().status(c.get('user').id)));

  app.put('/notifications', async (c) => c.json(await notifications().save(c.get('user').id, await readJson(c))));

  app.post('/notifications/test', async (c) => c.json(await notifications().sendNow(c.get('user').id)));

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Topilmadi.' } }, 404));

  return app;
}
