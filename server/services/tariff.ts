// Obuna: egasida nima ochiq. Obuna va balans botda (timeslot_bot/plans.py); sayt oxirgi javobni eslab qoladi va
// do'kon, xodim chegarasini shunga qarab qo'yadi. Bot javob bermasa, oxirgi ma'lum holat qoladi; hech qachon so'ralmagan bo'lsa, cheklov yo'q.
import {
  DEFAULT_PACKAGES, MAX_VIP_NOTE, TERM_MONTHS, openShops, packageErrors, readPackages, TARIFF_IDS,
  type Months, type Packages, type Shop, type Tariff, type TariffId, type TariffPage, type TariffView, type VipsView,
} from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';
import { topUpUrl, type Actor } from './supply.ts';

/** Botdan oxirgi olingan paketlar: narxlar sahifasi kirmagan odamga ham botni kutmay ochiladi. */
const PACKAGES_KEY = 'tariff.packages';

export async function savedPackages(repo: Pick<Repository, 'getSetting'>): Promise<Packages> {
  const raw = await repo.getSetting(PACKAGES_KEY);
  return (raw && readPackages(JSON.parse(raw))) || DEFAULT_PACKAGES;
}

const keyOf = (userId: string) => `user.tariff.${userId}`;

/** Eslab qolingan chegaralar. `open` — Uzumdagi do'kon raqamlari. */
export interface Limits {
  shops: number | null;
  staff: number | null;
  open: number[];
  /** "Yo'qolgan tovarlar" sahifasi; yozilmagan bo'lsa — ochiq. */
  lost?: boolean;
  /** Obunada yopiq sahifalar. */
  closed?: TariffPage[];
}

const NONE: Limits = { shops: null, staff: null, open: [] };

export async function readLimits(repo: Pick<Repository, 'getSetting'>, ownerId: string): Promise<Limits> {
  const raw = await repo.getSetting(keyOf(ownerId));
  return raw ? (JSON.parse(raw) as Limits) : NONE;
}

/** So'rov qaysi sahifaga tegishli (yopiq sahifaning ma'lumotini server ham bermaydi). Nakladnoyni ko'rish va vaqt tanlash — Taymslotlarniki, doim ochiq. */
export function pageOf(method: string, path: string): TariffPage | null {
  if (path.startsWith('/promos')) return 'aksiyalar';
  if (path.startsWith('/reviews')) return 'sharhlar';
  if (path.startsWith('/reports/payouts')) return 'tolovlar';
  if (path.startsWith('/reports/')) return 'hisobotlar';
  if (method === 'PUT' && path === '/uzum/prices') return 'narx';
  if (method === 'POST' && /^\/supply\/[^/]+$/.test(path)) return 'taminot';
  return null;
}

/** Uzum do'konlaridan ochiqlari. Uzumga ulanmagan (qo'lda ochilgan) do'kon obunaga kirmaydi va yopilmaydi. */
export function unlocked<T extends Pick<Shop, 'uzumShopId'>>(shops: T[], limits: Limits): T[] {
  const ids = shops.flatMap((s) => (s.uzumShopId === null ? [] : [s.uzumShopId]));
  const open = new Set(openShops(ids, limits.open, limits.shops));
  return shops.filter((s) => s.uzumShopId === null || open.has(s.uzumShopId));
}

/** Do'konlar ro'yxati, obunaga sig'maganlarisiz (hisobot va ogohlantirishlar uchun). */
export async function openShopsOf(repo: Pick<Repository, 'getSetting' | 'listShops'>, userId: string): Promise<Shop[]> {
  const shops = await repo.listShops({ userId });
  return shops.length > 1 ? unlocked(shops, await readLimits(repo, userId)) : shops;
}

interface BotPlan {
  plan: TariffId;
  none: boolean;
  trial: boolean;
  until: number | null;
  slots: number;
  next: { plan: TariffId; from: number; until: number } | null;
  exempt: boolean;
  admin?: boolean;
  vip?: { until: number | null } | null;
  packages?: unknown;
  everything: boolean;
  everything_until: number | null;
  shops: number | null;
  staff: number | null;
  promos: boolean;
  lost: boolean;
  closed: TariffPage[];
  open: number[];
  trial_ok: boolean;
  refund: { amount: number; until: number } | null;
  credit: number;
  booking: number;
  balance: number;
}

const bad = () => new AppError(400, 'INVALID', "So'rov noto'g'ri yuborildi. Sahifani yangilang.");

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'short':
      return new AppError(409, 'SHORT', "Balansingiz yetmaydi. Telegram botimizda to'ldiring.");
    case 'price_changed':
      return new AppError(409, 'TARIFF_PRICE', "Summa o'zgargan. Sahifani yangilab, yangi summani ko'ring.");
    case 'trial_used':
      return new AppError(409, 'TRIAL_USED', "Bepul sinov bir marta beriladi. Siz yoki do'koningiz uni ishlatgan.");
    case 'plan_waiting':
      return new AppError(409, 'TARIFF_WAITING', "Keyingi obunangiz allaqachon olingan. U boshlangach, yana uzaytira olasiz.");
    case 'plan_open':
      return new AppError(409, 'TARIFF_OPEN', "Sizda hammasi ochiq, hozir obuna kerak emas.");
    case 'too_late':
      return new AppError(409, 'REFUND_LATE', "Bu obunani bekor qilib bo'lmaydi, puli qaytarilmaydi.");
    case 'not_admin':
      return new AppError(403, 'NOT_ADMIN', "Bu sahifa faqat adminlarga ochiq.");
    case 'bad_packages':
      return new AppError(400, 'INVALID', "Paketlardagi sonlarni tekshiring.");
    case 'bad_request':
      return bad();
    case 'timeout':
      return new AppError(503, 'TARIFF_WAIT', "Javob kechikyapti. Sahifani yangilab, obunangizni tekshiring.");
    default:
      return new AppError(503, 'TARIFF_DOWN', "Obuna xizmati bilan aloqa yo'q. Birozdan keyin urinib ko'ring.");
  }
}

function packageErrorsOf(input: unknown): Record<string, string> {
  try {
    return packageErrors(input as Packages);
  } catch {
    return {};
  }
}

export class TariffService {
  constructor(
    private readonly repo: Repository,
    private readonly bot: SlotboxBot | null,
    private readonly botUsername: string | null = null,
  ) {}

  async view(actor: Actor): Promise<TariffView & { changed: boolean }> {
    if (!this.bot) return { tariff: null, balance: 0, topUpUrl: null, admin: false, changed: false };
    try {
      return await this.ask(actor, 'plan', {});
    } catch (err) {
      if (!(err instanceof AppError) || err.code !== 'INVALID') throw err;
      // Bot hali yangilanmagan: obunalarni bilmaydi, balansning o'zi ko'rinadi.
      const { balance } = await this.call<{ balance: number }>(actor, 'balance', {});
      return { tariff: null, balance, topUpUrl: topUpUrl(this.botUsername), admin: false, changed: false };
    }
  }

  /**
   * Kalit ulangach chegara shu zahoti qo'yiladi: ochiq do'konlar qaytadi. Qaysilari ochiq qolishini odam tanlamaydi,
   * birinchi ulanganlari qoladi (almashtirib, bitta obunada ko'p do'kon yuritib bo'lmasin).
   * Bot javob bermasa, oxirgi ma'lum chegara ishlaydi.
   */
  async limitShops(actor: Actor, shops: Shop[]): Promise<Shop[]> {
    try {
      await this.view(actor);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
    }
    const open = new Set((await openShopsOf(this.repo, actor.id)).map((s) => s.id));
    return shops.filter((s) => open.has(s.id));
  }

  start(actor: Actor, id: unknown) {
    if (!TARIFF_IDS.includes(id as TariffId)) throw bad();
    return this.ask(actor, 'plan_try', { plan: id });
  }

  /** `price` — odam ko'rgan summa, `requestId` — takror yuborilsa ikkinchi marta yechilmasligi uchun. */
  buy(actor: Actor, input: Record<string, unknown>) {
    const { id, months, price, requestId } = input;
    if (!TARIFF_IDS.includes(id as TariffId) || !TERM_MONTHS.includes(months as Months) || !Number.isSafeInteger(price) || typeof requestId !== 'string') throw bad();
    return this.ask(actor, 'plan_buy', { plan: id, months, price, request_id: requestId });
  }

  cancel(actor: Actor, amount: unknown) {
    if (!Number.isSafeInteger(amount)) throw bad();
    return this.ask(actor, 'plan_cancel', { amount });
  }

  // ---------- Admin. Kim adminligini bot tekshiradi: so'rov doim kirgan odamning o'z nomidan ketadi ----------

  /** Saytda darrov ko'rinadi; olingan obunalar o'z shartida qoladi. */
  async savePackages(actor: Pick<Actor, 'telegramId'>, input: unknown): Promise<Packages> {
    const packages = readPackages(input);
    if (!packages) throw new AppError(400, 'INVALID', Object.values(packageErrorsOf(input))[0] ?? "Paketlardagi sonlarni tekshiring.");
    const r = await this.call<{ packages: unknown }>(actor, 'packages_save', { packages });
    return this.keepPackages(r.packages);
  }

  vips(actor: Pick<Actor, 'telegramId'>, q: string): Promise<VipsView> {
    return this.people(actor, 'vips', { q: q.trim().slice(0, 100) });
  }

  /** `until` — shu vaqtgacha (ms), null — muddatsiz. */
  setVip(actor: Pick<Actor, 'telegramId'>, input: Record<string, unknown>): Promise<VipsView> {
    const { id, on, until = null, note = null, q = '' } = input;
    if (!Number.isSafeInteger(id) || typeof on !== 'boolean' || (until !== null && !Number.isSafeInteger(until)) || (note !== null && (typeof note !== 'string' || note.length > MAX_VIP_NOTE)) || typeof q !== 'string') throw bad();
    return this.people(actor, 'vip_save', { user_id: id, on, until, note, q: q.trim().slice(0, 100) });
  }

  private async people(actor: Pick<Actor, 'telegramId'>, action: string, body: Record<string, unknown>): Promise<VipsView> {
    const { vips, found } = await this.call<VipsView>(actor, action, body);
    return { vips, found };
  }

  private async keepPackages(raw: unknown): Promise<Packages> {
    const before = await savedPackages(this.repo);
    const next = readPackages(raw);
    if (!next) return before;
    if (JSON.stringify(next) !== JSON.stringify(before)) await this.repo.setSetting(PACKAGES_KEY, JSON.stringify(next));
    return next;
  }

  /** Yopiqlari ham: obuna hamma do'konga qarab hisoblanadi. */
  private async linked(actor: Actor): Promise<Shop[]> {
    return (await this.repo.listShops({ userId: actor.id })).filter((s) => s.uzumShopId !== null);
  }

  private async ask(actor: Actor, action: string, body: Record<string, unknown>): Promise<TariffView & { changed: boolean }> {
    const owned = (await this.linked(actor)).map((s) => s.uzumShopId!);
    const r = await this.call<BotPlan>(actor, action, { ...body, owned });
    if (r.packages) await this.keepPackages(r.packages);
    const tariff: Tariff = {
      id: r.plan,
      none: r.none,
      trial: r.trial,
      until: r.until,
      slots: r.slots,
      next: r.next && { id: r.next.plan, from: r.next.from, until: r.next.until },
      exempt: r.exempt,
      vip: r.vip ?? null,
      everything: r.everything,
      everythingUntil: r.everything_until,
      shops: r.shops,
      staff: r.staff,
      promos: r.promos,
      lost: r.lost,
      trialOk: r.trial_ok,
      refund: r.refund,
      credit: r.credit,
      slotPrice: r.booking,
    };
    return { tariff, balance: r.balance, topUpUrl: topUpUrl(this.botUsername), admin: r.admin === true, changed: await this.remember(actor.id, owned, { shops: r.shops, staff: r.staff, open: r.open, lost: r.lost, closed: r.closed }) };
  }

  /** true — ochiq do'konlar yoki sahifalar o'zgardi: sahifa ro'yxatni qayta oladi. */
  private async remember(userId: string, owned: number[], next: Limits): Promise<boolean> {
    const before = await readLimits(this.repo, userId);
    const value = JSON.stringify(next);
    if (JSON.stringify(before) === value) return false;
    await this.repo.setSetting(keyOf(userId), value);
    const open = (l: Limits) => openShops(owned, l.open, l.shops).sort().join();
    return open(before) !== open(next) || String(before.closed ?? []) !== String(next.closed ?? []);
  }

  private async call<T>(actor: Pick<Actor, 'telegramId'>, action: string, body: Record<string, unknown>): Promise<T> {
    if (!this.bot) throw botError(new SlotboxBotError('offline'));
    try {
      return await this.bot.call<T>(action, actor.telegramId, body);
    } catch (err) {
      if (err instanceof SlotboxBotError) throw botError(err);
      throw err;
    }
  }
}
