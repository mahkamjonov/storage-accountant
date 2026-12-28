// Telegram bildirishnomalari: har kuni belgilangan soatda — kecha qancha sotildi va foyda, nima zararga sotilyapti, nima yo'qoldi, nima tugadi, nima tez orada tugaydi, nimani Uzumga jo'natish kerak.
// Sozlamalar mavjud "sozlamalar" (kalit → qiymat) jadvalida saqlanadi — bazaga yangi jadval qo'shilmaydi:
//   notify:<userId>  — foydalanuvchi sozlamasi va oxirgi yuborish holati (JSON)
// Uzumi ulangan har bir egaga o'zi boradi, yoqib-o'chirilmaydi. Kerak bo'lmasa, Telegram'da bot bildirishnomasi o'chiriladi.
import { setLang, tr } from '../../domain/i18n.ts';
import { RU } from '../../domain/ru.ts';
import { addDays, daysFor, DEFAULT_PLAN, isCover, isLead, LANGS, needsRestock, onSale, periodProfit, SOON_DAYS, unitMoney, variantLabel, withLang, type Lang, type PeriodProfit, type PlanSettings, type ProductWithStock, type VariantWithStock } from '../../domain/index.ts';
import { openShopsOf, readLimits } from './tariff.ts';
import { TelegramError, type TelegramSender } from '../integrations/telegram/bot.ts';
import { eachLimit } from '../concurrent.ts';
import { lockOf, type Repository } from '../storage/repository.ts';
import { AppError, type InventoryService } from './inventory.ts';
import { lostReport } from './lost.ts';
import { readPayouts } from './payouts.ts';

// Server o'zbekcha javob beradi; ruscha lug'at faqat hisobotni egasining tilida yozish uchun (withLang).
setLang('uz', RU);

/** O'zbekiston vaqti (UTC+5, yozgi vaqt yo'q). */
const TZ_OFFSET_MS = 5 * 3_600_000;
const userKey = (userId: string) => `notify:${userId}`;

export const NOTIFY_HOURS = { min: 6, max: 22 } as const;
export const NOTIFY_DAYS = [7, 14, 21, 30] as const;
/** Bir bo'limda shuncha qatordan keyin "va yana N ta". Telegram xabari 4096 belgidan oshmasin. */
const MAX_LINES = 12;
const MAX_TEXT = 3900;

export interface NotifySettings {
  /** Hisobot tili — saytda tanlangani. */
  lang: Lang;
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
  /** Ta'minlashlarda tanlangan muddat: "tugayapti" xabaridagi son ham shu bilan hisoblanadi. */
  cover?: number;
  lead?: number;
  /** Oxirgi hisobotda aytilgan yo'qolgan donalar: ko'paysagina yana aytiladi. */
  lostSeen?: number;
  /** Hisobot hozir tayyorlanyapti (ms): shu vaqtgacha boshqa ishchi olmaydi. */
  claimUntil?: number;
  /** Bugungi muvaffaqiyatsiz urinishlar. */
  tries?: { date: string; n: number };
}

/** Telegram yoki baza vaqtincha ishlamasa, shu kuni yana urinamiz (har soatda). */
const MAX_TRIES = 4;
const CLAIM_MS = 10 * 60_000;

const DEFAULTS: Stored = { lang: 'uz', hour: 9, days: SOON_DAYS, lastRunDate: null, lastSentAt: null, lastError: null };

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
  /** Shundan summasi ma'lum dona: `revenue` shularniki. */
  pricedUnits: number;
  revenue: number;
  profit: PeriodProfit;
  /** Soliq foizi tanlangan. */
  taxed: boolean;
}

export interface DigestExtras {
  day?: DayResult | null;
  /** Uzumda topilmagan donalar (jami) va oxirgi hisobotdan beri qo'shilgani. */
  /** `closed` — ro'yxat obunada yo'q: soni aytiladi, ariza va'da qilinmaydi. */
  lost?: { total: number; added: number; closed?: boolean } | null;
  /** Ertaga Uzumdan tushadigan taxminiy summa; ertaga to'lov bo'lmasa yoki ma'lumot chala bo'lsa — null. */
  payout?: number | null;
}

export function tashkent(now: Date): { date: string; hour: number } {
  const t = new Date(now.getTime() + TZ_OFFSET_MS);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const nf = new Intl.NumberFormat('ru-RU');
export const sum = (n: number) => tr`${nf.format(Math.abs(Math.round(n))).replace(/\s/g, ' ')} so'm`;

/** Taxminiy pul, qisqa: "5,7 mln so'm", "850 ming so'm". */
function roughSum(n: number): string {
  if (n < 999_500) return tr`${Math.max(1, Math.round(n / 1e3))} ming so'm`;
  return tr`${nf.format(Math.round(n / 1e5) / 10).replace(/\s/g, ' ')} mln so'm`;
}

function perDayText(n: number): string {
  if (n > 0 && n < 0.1) return tr`kuniga 0,1 tadan kam`;
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return tr`${String(v).replace('.', ',')} ta/kun`;
}

function daysText(n: number): string {
  if (n <= 0) return tr`bugun`;
  return tr`~${n} kun`;
}

export function short(s: string, max: number): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Xabarda qisqa: kartochka nomi 40 belgigacha, SKU xususiyatlari 40 belgigacha. */
export function label(p: ProductWithStock, v: VariantWithStock): string {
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
      const shelf = onSale(v);
      const total = v.stock.own + v.incoming + shelf;
      const left = daysFor(total, f);
      const shelfDays = daysFor(shelf, f) ?? 0;
      const money = unitMoney(v.pricing, taxRate);
      if (money && money.profit < 0 && shelf > 0) {
        loss.push({ shop, name, detail: tr`${sum(money.price)}ga sotilyapti, har sotuvda ${sum(money.profit)} yo'qotasiz`, rank: money.profit });
      }
      if (total <= 0) {
        // Faqat sotilayotgan edi — bu yo'qotilayotgan savdo. Sotilmaydigan nol SKU'lar shovqin.
        if (f.sold > 0) out.push({ shop, name, detail: tr`${perDayText(f.perDay)} sotilardi`, rank: -f.perDay });
      } else if (needsRestock(v)) {
        restock.push({
          shop,
          name,
          detail: tr`Uzumda ${shelf} ta (${daysText(shelfDays)}), omborimda ${v.stock.own} ta`,
          rank: shelfDays,
        });
      } else if (left !== null && left <= days) {
        soon.push({ shop, name, detail: tr`${total} ta qoldi, ${daysText(left)}`, rank: left });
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

type DigestOptions = { days: number; appUrl: string | null; multiShop: boolean } & DigestExtras;

/**
 * Hisobot matni (Telegram HTML). Bo'sh bo'lsa — "hammasi joyida". Uzun bo'lsa, har bo'limda kamroq qator ko'rsatiladi:
 * matnni o'rtasidan kesib bo'lmaydi, ochiq qolgan teg tufayli Telegram butun xabarni rad etadi.
 */
export function formatDigest(d: Digest, opts: DigestOptions): string {
  let text = '';
  for (let lines = MAX_LINES; lines >= 1; lines--) {
    text = digestText(d, opts, lines);
    if (text.length <= MAX_TEXT) break;
  }
  return text;
}

function digestText(d: Digest, opts: DigestOptions, maxLines: number): string {
  const parts: string[] = [tr`<b>Sellerbox · ombor hisoboti</b>`];
  const section = (title: string, lines: DigestLine[]) => {
    if (!lines.length) return;
    const shown = lines.slice(0, maxLines).map((l) => {
      const shop = opts.multiShop ? ` <i>(${escapeHtml(short(l.shop, 40))})</i>` : '';
      return `• ${escapeHtml(l.name)}${shop}\n   ${escapeHtml(l.detail)}`;
    });
    const more = lines.length > maxLines ? tr`
…va yana ${lines.length - maxLines} ta` : '';
    parts.push(tr`<b>${title} — ${lines.length} ta SKU</b>
${shown.join('\n')}${more}`);
  };
  const { day, lost, payout } = opts;
  if (day && day.units > 0) parts.push(formatDay(day));
  if (payout) parts.push(tr`<b>Ertaga Uzumdan taxminan ${roughSum(payout)} tushadi</b>`);
  if (lost && lost.added > 0) {
    parts.push(
      tr`<b>Uzumda ${lost.added < lost.total ? tr`yana ` : ''}${lost.added} dona topilmadi</b>${opts.appUrl ? `\n<a href="${escapeHtml(opts.appUrl)}/yoqolgan">${lost.closed ? tr`Batafsil` : tr`Ariza uchun hisobotni olish`}</a>` : ''}`,
    );
  }
  if (digestSize(d) === 0) {
    parts.push(tr`Hammasi joyida: ${opts.days} kun ichida tugaydigan mahsulot yo'q.`);
  } else {
    section(tr`Zararga sotilyapti`, d.loss);
    section(tr`Tugadi (sotilayotgan edi)`, d.out);
    section(tr`Uzumga jo'nating`, d.restock);
    section(tr`${opts.days} kun ichida tugaydi`, d.soon);
  }
  if (opts.appUrl) parts.push(`<a href="${escapeHtml(opts.appUrl)}/mahsulotlar">${tr`Sellerbox'da ochish`}</a>`);
  return parts.join('\n\n');
}

function formatDay({ units, pricedUnits, revenue, profit: p, taxed }: DayResult): string {
  const lines = [pricedUnits > 0 ? tr`<b>Kecha ${units} dona sotildi, ${sum(revenue)}</b>` : tr`<b>Kecha ${units} dona sotildi</b>`];
  if (pricedUnits < units) lines.push(tr`${units - pricedUnits} dona summasi hali noma'lum, hisobga kirmadi.`);
  if (p.units > 0) {
    lines.push(p.net < 0 ? tr`Zarar: ${sum(p.net)}` : tr`Foyda: ${sum(p.net)}`);
    if (!taxed) lines.push(tr`Soliq hali ayirilmagan.`);
    if (!p.expenses) lines.push(tr`Saqlash haqi va reklama hali ayirilmagan.`);
  }
  if (p.noCostUnits > 0) lines.push(p.units > 0 ? tr`${p.noCostUnits} dona hisobga kirmadi: tannarxi yozilmagan.` : tr`Foydani ko'rish uchun tannarxni yozing.`);
  if (p.uzumCostUnits > 0) lines.push(tr`${p.uzumCostUnits} donaning tannarxi Uzumdan olindi. O'zingiznikini yozsangiz, foyda aniq chiqadi.`);
  return lines.join('\n');
}

function parseStored(raw: string | null | undefined): Stored {
  if (!raw) return { ...DEFAULTS };
  try {
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Stored>) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Tezkor xabarlar uchun: til va Ta'minlashlarda tanlangan muddat. Yo'l kuni saytda sozlanmaydi: hammada bir xil (oldin saqlangani hisobga olinmaydi). */
export async function readNotify(repo: Pick<Repository, 'getSetting'>, userId: string): Promise<{ lang: Lang; plan: PlanSettings }> {
  const s = parseStored(await repo.getSetting(userKey(userId)));
  return { lang: s.lang, plan: isCover(s.cover) ? { ...DEFAULT_PLAN, cover: s.cover } : DEFAULT_PLAN };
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
    return parseStored(await this.repo.getSetting(userKey(userId)));
  }

  /** Faqat berilgan maydonlar o'zgaradi: hisobot ketayotganda sotuvchi soatni o'zgartirsa, tanlovi yo'qolmaydi. `change` null bersa — yozilmaydi. */
  private async patch(userId: string, change: (s: Stored) => Partial<Stored> | null): Promise<Stored | null> {
    return this.repo.transaction(async (tx) => {
      const s = parseStored(await tx.getSetting(userKey(userId)));
      const next = change(s);
      if (!next) return null;
      const merged = { ...s, ...next };
      await tx.setSetting(userKey(userId), JSON.stringify(merged));
      return merged;
    }, lockOf.user(userId));
  }

  /** Uzum kalitini ulaganlar: hisobot faqat ularda ma'noga ega. */
  private async receivers(): Promise<string[]> {
    return [...new Set((await this.repo.listUzumKeys()).map((k) => k.userId))].sort();
  }

  private toStatus(s: Stored): NotifyStatus {
    return { lang: s.lang, hour: s.hour, days: s.days, available: this.available, lastSentAt: s.lastSentAt, lastError: s.lastError };
  }

  async status(userId: string): Promise<NotifyStatus> {
    return this.toStatus(await this.load(userId));
  }

  async save(userId: string, input: Record<string, unknown>): Promise<NotifyStatus> {
    const s: Partial<Stored> = {};
    if (input.lang !== undefined) {
      if (!LANGS.includes(input.lang as Lang)) throw new AppError(400, 'INVALID', tr`Noto'g'ri qiymat.`);
      s.lang = input.lang as Lang;
    }
    if (input.hour !== undefined) {
      const h = input.hour;
      if (typeof h !== 'number' || !Number.isInteger(h) || h < NOTIFY_HOURS.min || h > NOTIFY_HOURS.max) {
        throw new AppError(400, 'INVALID_HOUR', tr`Soatni ${NOTIFY_HOURS.min}:00 dan ${NOTIFY_HOURS.max}:00 gacha tanlang.`);
      }
      s.hour = h;
    }
    if (input.days !== undefined) {
      if (!NOTIFY_DAYS.includes(input.days as (typeof NOTIFY_DAYS)[number])) {
        throw new AppError(400, 'INVALID_DAYS', tr`Kunlarni tanlang: ${NOTIFY_DAYS.join(', ')}.`);
      }
      s.days = input.days as number;
    }
    if (input.cover !== undefined || input.lead !== undefined) {
      if (!isCover(input.cover) || !isLead(input.lead)) throw new AppError(400, 'INVALID', tr`Noto'g'ri qiymat.`);
      s.cover = input.cover;
      s.lead = input.lead;
    }
    return this.toStatus((await this.patch(userId, () => s))!);
  }

  /** Foydalanuvchining barcha do'konlari bo'yicha hisobot. */
  async digest(userId: string, days: number, lostSeen = 0): Promise<{ digest: Digest; multiShop: boolean; day: DayResult | null; lost: { total: number; added: number; closed: boolean } | null; payout: number | null }> {
    const closed = (await readLimits(this.repo, userId)).lost === false;
    const [shops, taxRate] = await Promise.all([openShopsOf(this.repo, userId), this.inventory.getTaxRate(userId)]);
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
    const payout = await this.tomorrowPayout(userId, linked.map((s) => s.uzumShopId!));
    return {
      digest: all,
      payout,
      multiShop: shops.length > 1,
      day: { units: report.units, pricedUnits: report.pricedUnits, revenue: report.revenue, profit: periodProfit(report, taxRate), taxed: taxRate !== null },
      lost: lost.at === null ? null : { total, added: Math.max(0, total - lostSeen), closed },
    };
  }

  /** Jadval taxmin bo'lsa (sotuvchi tanlamagan, yechish haqi ham yo'q), "ertaga" deb va'da qilinmaydi. */
  private async tomorrowPayout(userId: string, uzumShopIds: number[]): Promise<number | null> {
    if (!uzumShopIds.length) return null;
    const plan = await readPayouts(this.repo, userId, uzumShopIds, true, this.now());
    if (!plan.ready || plan.source === 'default') return null;
    const tomorrow = addDays(tashkent(this.now()).date, 1);
    const net = plan.payouts.filter((p) => p.date === tomorrow).reduce((n, p) => n + p.net, 0);
    return net > 0 ? net : null;
  }

  /** Yuboradi va natijani `s`ga yozadi. `retry` — xato vaqtincha, yana urinsa bo'ladi. */
  private async deliver(userId: string, s: Stored, opts: { force: boolean }): Promise<{ sent: boolean; retry: boolean }> {
    if (!this.sender) throw new AppError(503, 'TELEGRAM_NOT_CONFIGURED', tr`Telegram bildirishnomalari serverda sozlanmagan.`);
    const user = await this.repo.getUser(userId);
    if (!user) return { sent: false, retry: false };
    const { digest, multiShop, day, lost, payout } = await this.digest(userId, s.days, s.lostSeen);
    // Uzum bir qismini topgan bo'lsa, keyingi yo'qolganlar ham aytilsin: eslab qolingan son kamayadi.
    if (lost) s.lostSeen = Math.min(s.lostSeen ?? 0, lost.total);
    // Rejali hisobot faqat aytadigan gap bo'lsa yuboriladi; "Sinab ko'rish" — har doim.
    if (!opts.force && digestSize(digest) === 0 && !day?.units && !lost?.added && !payout) return { sent: false, retry: false };
    try {
      const text = withLang(s.lang, () => formatDigest(digest, { days: s.days, appUrl: this.opts.appUrl ?? null, multiShop, day, lost, payout }));
      await this.sender.sendMessage(user.telegramId, text);
      if (lost) s.lostSeen = lost.total;
      s.lastSentAt = this.now().toISOString();
      s.lastError = null;
      return { sent: true, retry: false };
    } catch (err) {
      s.lastError =
        err instanceof TelegramError && err.blocked
          ? tr`Bot xabar yubora olmadi: Telegram'da botimizni oching va «Start»ni bosing.`
          : tr`Xabar yuborilmadi: ${err instanceof Error ? err.message.slice(0, 160) : String(err)}`;
      if (opts.force) {
        const { lastError } = s;
        await this.patch(userId, () => ({ lastError }));
        throw new AppError(502, 'TELEGRAM_FAILED', s.lastError);
      }
      return { sent: false, retry: !(err instanceof TelegramError && err.blocked) };
    }
  }

  /** "Sinab ko'rish": hozirgi hisobotni darhol yuboradi (bo'sh bo'lsa ham). */
  async sendNow(userId: string): Promise<NotifyStatus> {
    const s = await this.load(userId);
    await this.deliver(userId, s, { force: true });
    return this.toStatus((await this.patch(userId, () => ({ lastSentAt: s.lastSentAt, lastError: s.lastError, lostSeen: s.lostSeen })))!);
  }

  /**
   * Rejali ishga tushirish (har soatda): belgilangan soati kelgan va bugun hali tekshirilmagan foydalanuvchilarga.
   * Soat o'tib ketgan bo'lsa ham (masalan, server o'sha paytda ishlamagan) — shu kuni yuboriladi. Vaqtincha xato bo'lsa,
   * keyingi soatda yana uriniladi. Bir vaqtda ikki ishchi ishlasa ham har kim bitta xabar oladi.
   */
  async runDue(opts: { budgetMs?: number; concurrency?: number } = {}): Promise<{ checked: number; sent: number }> {
    if (!this.sender) return { checked: 0, sent: 0 };
    const started = Date.now();
    const t = tashkent(this.now());
    let checked = 0;
    let sent = 0;
    if (t.hour > NOTIFY_HOURS.max) return { checked, sent }; // kechasi bezovta qilinmaydi
    const users = await this.receivers();
    const stored = await this.repo.getSettings(users.map(userKey));
    const waiting = (s: Stored) => s.lastRunDate !== t.date && t.hour >= s.hour && (s.claimUntil ?? 0) <= this.now().getTime();
    const due = users.filter((id) => waiting(parseStored(stored.get(userKey(id)))));
    const late = () => opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs;
    await eachLimit(due, opts.concurrency ?? 1, async (userId) => {
      try {
        // Navbat band qilinadi: shu orada boshqa ishchi olgan bo'lsa — tegilmaydi.
        const s = await this.patch(userId, (x) => (waiting(x) ? { claimUntil: this.now().getTime() + CLAIM_MS } : null));
        if (!s) return;
        checked += 1;
        let retry = false;
        try {
          const r = await this.deliver(userId, s, { force: false });
          if (r.sent) sent += 1;
          retry = r.retry;
        } catch (err) {
          console.error(`Telegram hisoboti (${userId.slice(0, 8)}):`, err);
          s.lastError = tr`Hisobotni tayyorlab bo'lmadi. Keyingi soatda yana urinamiz.`;
          retry = true;
        }
        const n = (s.tries?.date === t.date ? s.tries.n : 0) + 1;
        const done = !retry || n >= MAX_TRIES;
        await this.patch(userId, () => ({
          claimUntil: undefined,
          tries: done ? undefined : { date: t.date, n },
          lastSentAt: s.lastSentAt,
          lastError: s.lastError,
          lostSeen: s.lostSeen,
          ...(done ? { lastRunDate: t.date } : {}),
        }));
      } catch (err) {
        // Bitta odamdagi (masalan, baza) xatosi qolganlarning hisobotini to'xtatmasin.
        console.error(`Telegram hisoboti (${userId.slice(0, 8)}):`, err);
      }
    }, late);
    return { checked, sent };
  }
}
