// Telegram bildirishnomalari: har kuni belgilangan soatda — kecha qancha sotildi va foyda, nima zararga sotilyapti, nima yo'qoldi, nima tugadi, nima tez orada tugaydi, nimani Uzumga jo'natish kerak.
// Sozlamalar mavjud "sozlamalar" (kalit → qiymat) jadvalida saqlanadi — bazaga yangi jadval qo'shilmaydi:
//   notify:<userId>  — foydalanuvchi sozlamasi va oxirgi yuborish holati (JSON)
//   notify:users     — bildirishnomani yoqqanlar ro'yxati (rejali ishga tushirish shu bo'yicha yuradi)
import { addDays, needsRestock, periodProfit, SOON_DAYS, unitMoney, variantLabel, type PeriodProfit, type ProductWithStock, type VariantWithStock } from '../../domain/index.ts';
import { TelegramError, type TelegramSender } from '../integrations/telegram/bot.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError, type InventoryService } from './inventory.ts';
import { lostReport } from './lost.ts';

/** O'zbekiston vaqti (UTC+5, yozgi vaqt yo'q). */
const TZ_OFFSET_MS = 5 * 3_600_000;
const INDEX_KEY = 'notify:users';
const userKey = (userId: string) => `notify:${userId}`;

export const NOTIFY_HOURS = { min: 6, max: 22 } as const;
export const NOTIFY_DAYS = [7, 14, 21, 30] as const;
/** Bir bo'limda shuncha qatordan keyin "va yana N ta". Telegram xabari 4096 belgidan oshmasin. */
const MAX_LINES = 12;
const MAX_TEXT = 3900;

export interface NotifySettings {
  enabled: boolean;
  /** Toshkent vaqti bo'yicha soat (6–22). */
  hour: number;
  /** Shuncha kun ichida tugaydiganlar haqida ogohlantirish. */
  days: number;
}

export interface NotifyStatus extends NotifySettings {
  /** Serverda bot tokeni bormi. */
  available: boolean;
  lastSentAt: string | null;
  lastError: string | null;
}

interface Stored extends NotifySettings {
  /** Oxirgi tekshirilgan kun (Toshkent vaqti, YYYY-MM-DD) — kuniga bir marta. */
  lastRunDate: string | null;
  lastSentAt: string | null;
  lastError: string | null;
  /** Oxirgi hisobotda aytilgan yo'qolgan donalar: ko'paysagina yana aytiladi. */
  lostSeen?: number;
}

const DEFAULTS: Stored = { enabled: false, hour: 9, days: SOON_DAYS, lastRunDate: null, lastSentAt: null, lastError: null };

export interface DigestLine {
  shop: string;
  name: string;
  detail: string;
}

export interface Digest {
  out: DigestLine[];
  soon: DigestLine[];
  restock: DigestLine[];
  /** Har sotuvda pul yo'qotilayotgan, hozir sotuvdagi SKU'lar. */
  loss: DigestLine[];
}

/** Kechagi natija. */
export interface DayResult {
  units: number;
  revenue: number;
  profit: PeriodProfit;
}

export interface DigestExtras {
  day?: DayResult | null;
  /** Uzumda topilmagan donalar (jami) va oxirgi hisobotdan beri qo'shilgani. */
  lost?: { total: number; added: number } | null;
}

function tashkent(now: Date): { date: string; hour: number } {
  const t = new Date(now.getTime() + TZ_OFFSET_MS);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const nf = new Intl.NumberFormat('ru-RU');
const sum = (n: number) => `${nf.format(Math.abs(Math.round(n))).replace(/\s/g, ' ')} so'm`;

function perDayText(n: number): string {
  if (n > 0 && n < 0.1) return "kuniga 0,1 tadan kam";
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${String(v).replace('.', ',')} ta/kun`;
}

function daysText(n: number): string {
  if (n <= 0) return 'bugun';
  return `~${n} kun`;
}

function short(s: string, max: number): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Xabarda qisqa: kartochka nomi 40 belgigacha, SKU xususiyatlari 40 belgigacha. */
function label(p: ProductWithStock, v: VariantWithStock): string {
  const attrs = variantLabel(v.attributes);
  return p.variants.length > 1 && attrs ? `${short(p.name, 40)} — ${short(attrs, 40)}` : short(p.name, 60);
}

/** Bir do'kon mahsulotlaridan hisobot qatorlari. */
export function digestFor(shop: string, products: ProductWithStock[], days: number, taxRate: number | null = null): Digest {
  const d: Digest = { out: [], soon: [], restock: [], loss: [] };
  const loss: Ranked[] = [];
  type Ranked = DigestLine & { rank: number };
  const out: Ranked[] = [];
  const soon: Ranked[] = [];
  const restock: Ranked[] = [];
  for (const p of products) {
    for (const v of p.variants) {
      if (v.archived) continue;
      const f = v.forecast;
      const name = label(p, v);
      const money = unitMoney(v.pricing, taxRate);
      if (money && money.profit < 0 && v.stock.uzum - v.transit > 0) {
        loss.push({ shop, name, detail: `${sum(money.price)}ga sotilyapti, har sotuvda ${sum(money.profit)} yo'qotasiz`, rank: money.profit });
      }
      if (v.stock.total <= 0) {
        // Faqat sotilayotgan edi — bu yo'qotilayotgan savdo. Sotilmaydigan nol SKU'lar shovqin.
        if (f.sold > 0) out.push({ shop, name, detail: `${perDayText(f.perDay)} sotilardi`, rank: -f.perDay });
      } else if (needsRestock(v.stock, v.transit, f)) {
        restock.push({
          shop,
          name,
          detail: `Uzumda ${Math.max(0, v.stock.uzum - v.transit)} ta (${daysText(f.uzumDaysLeft ?? 0)}), omborimda ${v.stock.own} ta`,
          rank: f.uzumDaysLeft ?? 0,
        });
      } else if (f.daysLeft !== null && f.daysLeft <= days) {
        soon.push({ shop, name, detail: `${v.stock.total} ta qoldi, ${daysText(f.daysLeft)}`, rank: f.daysLeft });
      }
    }
  }
  const strip = (list: Ranked[]) => list.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...line }) => line);
  d.out = strip(out);
  d.soon = strip(soon);
  d.restock = strip(restock);
  d.loss = strip(loss);
  return d;
}

export function digestSize(d: Digest): number {
  return d.out.length + d.soon.length + d.restock.length + d.loss.length;
}

/** Hisobot matni (Telegram HTML). Bo'sh bo'lsa — "hammasi joyida". */
export function formatDigest(d: Digest, opts: { days: number; appUrl: string | null; multiShop: boolean } & DigestExtras): string {
  const parts: string[] = ['<b>Slotbox · ombor hisoboti</b>'];
  const section = (title: string, lines: DigestLine[]) => {
    if (!lines.length) return;
    const shown = lines.slice(0, MAX_LINES).map((l) => {
      const shop = opts.multiShop ? ` <i>(${escapeHtml(l.shop)})</i>` : '';
      return `• ${escapeHtml(l.name)}${shop}\n   ${escapeHtml(l.detail)}`;
    });
    const more = lines.length > MAX_LINES ? `\n…va yana ${lines.length - MAX_LINES} ta` : '';
    parts.push(`<b>${title} — ${lines.length} ta SKU</b>\n${shown.join('\n')}${more}`);
  };
  const { day, lost } = opts;
  if (day && day.units > 0) parts.push(formatDay(day));
  if (lost && lost.added > 0) {
    parts.push(
      `<b>Uzumda ${lost.added < lost.total ? 'yana ' : ''}${lost.added} dona topilmadi</b>${opts.appUrl ? `\n<a href="${escapeHtml(opts.appUrl)}/yoqolgan">Ariza uchun hisobotni olish</a>` : ''}`,
    );
  }
  if (digestSize(d) === 0) {
    parts.push(`Hammasi joyida: ${opts.days} kun ichida tugaydigan mahsulot yo'q.`);
  } else {
    section('Zararga sotilyapti', d.loss);
    section('Tugadi (sotilayotgan edi)', d.out);
    section("Uzumga jo'nating", d.restock);
    section(`${opts.days} kun ichida tugaydi`, d.soon);
  }
  if (opts.appUrl) parts.push(`<a href="${escapeHtml(opts.appUrl)}/mahsulotlar">Slotbox'da ochish</a>`);
  let text = parts.join('\n\n');
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}…`;
  return text;
}

function formatDay({ units, revenue, profit: p }: DayResult): string {
  const lines = [`<b>Kecha ${units} dona sotildi, ${sum(revenue)}</b>`];
  if (p.units > 0) lines.push(p.net < 0 ? `Zarar: ${sum(p.net)}` : `Foyda: ${sum(p.net)}`);
  if (p.noCostUnits > 0) lines.push(p.units > 0 ? `${p.noCostUnits} dona hisobga kirmadi: tannarxi yozilmagan.` : 'Foydani ko\'rish uchun tannarxni yozing.');
  return lines.join('\n');
}

export class NotificationService {
  constructor(
    private readonly repo: Repository,
    private readonly inventory: InventoryService,
    private readonly sender: TelegramSender | null,
    private readonly opts: { appUrl?: string | null; now?: () => Date } = {},
  ) {}

  get available(): boolean {
    return this.sender !== null;
  }

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  private async load(userId: string): Promise<Stored> {
    const raw = await this.repo.getSetting(userKey(userId));
    if (!raw) return { ...DEFAULTS };
    try {
      return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Stored>) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  private async store(userId: string, s: Stored): Promise<void> {
    await this.repo.setSetting(userKey(userId), JSON.stringify(s));
  }

  private async index(): Promise<string[]> {
    const raw = await this.repo.getSetting(INDEX_KEY);
    try {
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private toStatus(s: Stored): NotifyStatus {
    return { enabled: s.enabled, hour: s.hour, days: s.days, available: this.available, lastSentAt: s.lastSentAt, lastError: s.lastError };
  }

  async status(userId: string): Promise<NotifyStatus> {
    return this.toStatus(await this.load(userId));
  }

  async save(userId: string, input: Record<string, unknown>): Promise<NotifyStatus> {
    const s = await this.load(userId);
    if (input.enabled !== undefined) {
      if (typeof input.enabled !== 'boolean') throw new AppError(400, 'INVALID', "Noto'g'ri qiymat.");
      s.enabled = input.enabled;
      if (s.enabled) s.lastError = null;
    }
    if (input.hour !== undefined) {
      const h = input.hour;
      if (typeof h !== 'number' || !Number.isInteger(h) || h < NOTIFY_HOURS.min || h > NOTIFY_HOURS.max) {
        throw new AppError(400, 'INVALID_HOUR', `Soatni ${NOTIFY_HOURS.min}:00 dan ${NOTIFY_HOURS.max}:00 gacha tanlang.`);
      }
      s.hour = h;
    }
    if (input.days !== undefined) {
      if (!NOTIFY_DAYS.includes(input.days as (typeof NOTIFY_DAYS)[number])) {
        throw new AppError(400, 'INVALID_DAYS', `Kunlarni tanlang: ${NOTIFY_DAYS.join(', ')}.`);
      }
      s.days = input.days as number;
    }
    // Bugun belgilangan soat allaqachon o'tgan bo'lsa ham bugun yuborilmaydi — ertadan boshlanadi (sozlagan zahoti xabar kelmasin).
    if (s.enabled && input.enabled === true) {
      const t = tashkent(this.now());
      if (t.hour >= s.hour) s.lastRunDate = t.date;
    }
    await this.store(userId, s);
    const ids = new Set(await this.index());
    if (s.enabled) ids.add(userId);
    else ids.delete(userId);
    await this.repo.setSetting(INDEX_KEY, JSON.stringify([...ids]));
    return this.toStatus(s);
  }

  /** Foydalanuvchining barcha do'konlari bo'yicha hisobot. */
  async digest(userId: string, days: number, lostSeen = 0): Promise<{ digest: Digest; multiShop: boolean; day: DayResult | null; lost: { total: number; added: number } | null }> {
    const [shops, taxRate] = await Promise.all([this.repo.listShops({ userId }), this.inventory.getTaxRate(userId)]);
    const all: Digest = { out: [], soon: [], restock: [], loss: [] };
    for (const shop of shops) {
      const d = digestFor(shop.name, await this.inventory.listProducts(shop.id), days, taxRate);
      all.out.push(...d.out);
      all.soon.push(...d.soon);
      all.restock.push(...d.restock);
      all.loss.push(...d.loss);
    }
    const linked = shops.filter((s) => s.uzumShopId !== null);
    const yesterday = addDays(tashkent(this.now()).date, -1);
    const report = await this.inventory.salesReport((linked.length ? linked : shops).map((s) => s.id), { from: yesterday, to: yesterday }, { wholeAccount: true });
    const lost = await lostReport(this.repo, linked);
    const total = lost.skus.reduce((n, s) => n + s.lost - s.claim.done, 0);
    return {
      digest: all,
      multiShop: shops.length > 1,
      day: { units: report.units, revenue: report.revenue, profit: periodProfit(report, taxRate) },
      lost: lost.at === null ? null : { total, added: Math.max(0, total - lostSeen) },
    };
  }

  private async deliver(userId: string, s: Stored, opts: { force: boolean }): Promise<boolean> {
    if (!this.sender) throw new AppError(503, 'TELEGRAM_NOT_CONFIGURED', 'Telegram bildirishnomalari serverda sozlanmagan.');
    const user = await this.repo.getUser(userId);
    if (!user) return false;
    const { digest, multiShop, day, lost } = await this.digest(userId, s.days, s.lostSeen);
    // Rejali hisobot faqat aytadigan gap bo'lsa yuboriladi; "Sinab ko'rish" — har doim.
    if (!opts.force && digestSize(digest) === 0 && !day?.units && !lost?.added) return false;
    try {
      await this.sender.sendMessage(user.telegramId, formatDigest(digest, { days: s.days, appUrl: this.opts.appUrl ?? null, multiShop, day, lost }));
      if (lost) s.lostSeen = lost.total;
      s.lastSentAt = this.now().toISOString();
      s.lastError = null;
      return true;
    } catch (err) {
      s.lastError =
        err instanceof TelegramError && err.blocked
          ? "Bot xabar yubora olmadi: Telegram'da Slotbox botini oching va «Start»ni bosing."
          : `Xabar yuborilmadi: ${err instanceof Error ? err.message.slice(0, 160) : String(err)}`;
      if (opts.force) {
        await this.store(userId, s);
        throw new AppError(502, 'TELEGRAM_FAILED', s.lastError);
      }
      return false;
    }
  }

  /** "Sinab ko'rish": hozirgi hisobotni darhol yuboradi (bo'sh bo'lsa ham). */
  async sendNow(userId: string): Promise<NotifyStatus> {
    const s = await this.load(userId);
    await this.deliver(userId, s, { force: true });
    await this.store(userId, s);
    return this.toStatus(s);
  }

  /**
   * Rejali ishga tushirish (har soatda): belgilangan soati kelgan va bugun hali tekshirilmagan foydalanuvchilarga.
   * Soat o'tib ketgan bo'lsa ham (masalan, server o'sha paytda ishlamagan) — shu kuni yuboriladi.
   */
  async runDue(opts: { budgetMs?: number } = {}): Promise<{ checked: number; sent: number }> {
    if (!this.sender) return { checked: 0, sent: 0 };
    const started = Date.now();
    const t = tashkent(this.now());
    let checked = 0;
    let sent = 0;
    for (const userId of await this.index()) {
      if (opts.budgetMs && Date.now() - started > opts.budgetMs) break;
      const s = await this.load(userId);
      if (!s.enabled || s.lastRunDate === t.date || t.hour < s.hour) continue;
      checked += 1;
      try {
        if (await this.deliver(userId, s, { force: false })) sent += 1;
      } catch (err) {
        s.lastError = err instanceof Error ? err.message.slice(0, 200) : String(err);
      }
      s.lastRunDate = t.date;
      await this.store(userId, s);
    }
    return { checked, sent };
  }
}
