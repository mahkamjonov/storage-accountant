// Tezkor Telegram xabarlari: tovar tugayapti, zararga sotilyapti, nakladnoy holati o'zgardi. Uzumdan yangilangan zahoti tekshiriladi.
// Har bir hodisa bir marta aytiladi: aytilgan SKU'lar eslab qolinadi va holati tuzalgach unutiladi (yana takrorlansa, yana aytiladi).
// Holat "sozlamalar" jadvalida: "alerts:<userId>". Yoqib-o'chirilmaydi, kechasi kelmaydi — ertalabki birinchi yangilashda keladi.
import { tr } from '../../domain/i18n.ts';
import {
  breakEvenPrice,
  MAX_ALERT_SKUS,
  onSale,
  planNeed,
  refilled,
  runningOut,
  supplyLink,
  unitMoney,
  withLang,
  type PlanNeed,
  type PlanSettings,
  type ProductWithStock,
  type Shop,
  type VariantWithStock,
} from '../../domain/index.ts';
import { eachLimit } from '../concurrent.ts';
import { TelegramError, type LinkButton, type TelegramSender } from '../integrations/telegram/bot.ts';
import { openShopsOf } from './tariff.ts';
import { readInvoiceNews, type InvoiceNews } from '../integrations/uzum/invoiceNews.ts';
import { lockOf, type Repository } from '../storage/repository.ts';
import type { InventoryService } from './inventory.ts';
import { escapeHtml, label, readNotify, short, sum, tashkent } from './notifications.ts';

const stateKey = (userId: string) => `alerts:${userId}`;

/** Toshkent vaqti bilan 8:00–21:59. */
const HOURS = { from: 8, to: 21 } as const;
const CLAIM_MS = 10 * 60_000;
/** Bot to'xtatilgan bo'lsa, har 20 daqiqada urinilmaydi. */
const BLOCKED_MS = 6 * 3_600_000;
/** Tovarlar soatiga bir marta: hamma SKU o'qiladi, bepul bazaning oylik hajmi tugamasin. Nakladnoylar — har yangilashda. */
const GOODS_MS = 55 * 60_000;
const MAX_LINES = 10;
const MAX_TEXT = 3900;

interface State {
  /** Aytilgan SKU'lar (variant id). */
  low: string[];
  loss: string[];
  /** Uzum do'koni → o'qilgan oxirgi o'zgarish (InvoiceNews.at). */
  invoices: Record<string, number>;
  /** Tovarlar oxirgi marta to'liq tekshirilgan payt (ms). */
  goodsAt?: number;
  claimUntil?: number;
  skipUntil?: number;
}

export interface Item {
  product: ProductWithStock;
  variant: VariantWithStock;
  shop: string;
}
export type LowItem = Item & { need: PlanNeed };

export interface Message {
  html: string;
  button: LinkButton | null;
}

type Context = { appUrl: string | null; multiShop: boolean };

function parse(raw: string | null | undefined): State {
  try {
    return { low: [], loss: [], invoices: {}, ...(raw ? (JSON.parse(raw) as Partial<State>) : {}) };
  } catch {
    return { low: [], loss: [], invoices: {} };
  }
}

/** Matn sig'maguncha qator kamaytiriladi: o'rtasidan kesilsa, ochiq qolgan teg tufayli Telegram xabarni rad etadi. */
function listText(title: string, lines: string[], foot: string): string {
  let text = '';
  for (let n = Math.min(MAX_LINES, lines.length); n >= 1; n--) {
    const more = lines.length > n ? `\n${tr`…va yana ${lines.length - n} ta`}` : '';
    text = [`<b>${title}</b>`, `${lines.slice(0, n).join('\n')}${more}`, foot].filter(Boolean).join('\n\n');
    if (text.length <= MAX_TEXT) break;
  }
  return text;
}

const line = (i: Item, multiShop: boolean, detail: string) =>
  `• ${escapeHtml(label(i.product, i.variant))}${multiShop ? ` <i>(${escapeHtml(short(i.shop, 40))})</i>` : ''}\n   ${detail}`;

function stockText({ onSale: shelf, transit, daysNow }: PlanNeed): string {
  if (shelf + transit === 0) return tr`Uzumda tugagan`;
  const left = [shelf > 0 ? tr`${shelf} ta qoldi` : tr`Uzumda tugagan`, transit > 0 && tr`${transit} ta yo'lda`].filter(Boolean).join(', ');
  return `${left}, ${daysNow! < 1 ? tr`bugun tugaydi` : tr`${daysNow!} kunga yetadi`}`;
}

/** Tugayotgan tovarlar: tugma o'sha tovar va o'sha son bilan Ta'minlashlarni ochadi. */
export function lowMessage(items: LowItem[], plan: PlanSettings, c: Context): Message {
  const units = items.reduce((n, i) => n + i.need.suggested, 0);
  const lines = items.map((i) => line(i, c.multiShop, `${stockText(i.need)}. <b>${tr`${i.need.suggested} ta jo'nating`}</b>`));
  return {
    html: listText(tr`${items.length} ta tovar tugayapti`, lines, tr`Jami ${units} dona tayyorlab qo'ydik. Tugmani bosing, sonini tekshiring va olib borish vaqtini tanlang.`),
    button: c.appUrl ? { text: tr`Nakladnoy yaratish: ${units} dona`, url: c.appUrl + supplyLink(items.map((i) => i.variant.id), plan) } : null,
  };
}

export function lossMessage(items: Item[], taxRate: number | null, c: Context): Message {
  const lines = items.map((i) => {
    const m = unitMoney(i.variant.pricing, taxRate)!;
    const min = breakEvenPrice(i.variant.pricing, taxRate);
    const detail = [tr`${sum(m.price)}ga sotilyapti, har sotuvda ${sum(m.profit)} yo'qotasiz.`];
    if (min !== null) detail.push(tr`Zarar bo'lmasligi uchun kamida ${sum(min)} kerak.`);
    return line(i, c.multiShop, detail.join(' '));
  });
  const guessed = items.filter((i) => i.variant.pricing.costSource === 'uzum').length;
  return {
    html: listText(tr`Sotuvdagi ${items.length} ta tovar zararga sotilyapti`, lines, guessed ? tr`${guessed} tasining tannarxi Uzumdan olingan. O'zingiznikini yozsangiz, hisob aniq chiqadi.` : ''),
    button: c.appUrl ? { text: tr`Narxni to'g'rilash`, url: `${c.appUrl}/narx?guruh=zarar` } : null,
  };
}

export type NewsItem = InvoiceNews & { shop: Pick<Shop, 'id' | 'name'> };

function newsText(n: NewsItem): string {
  const units = n.units === null ? '' : `, ${tr`${n.units} dona`}`;
  switch (n.stage) {
    case 'accepted':
      if (n.accepted !== null && n.units !== null && n.accepted < n.units) return tr`Uzum ${n.units} donadan ${n.accepted} tasini qabul qildi`;
      return tr`Uzum qabul qildi` + units;
    case 'rejected':
      return tr`Uzum qabul qilmadi` + units;
    case 'cancelled':
      return tr`Bekor qilindi` + units;
    case 'open':
      return escapeHtml(short(n.text ?? '', 80)) + units;
  }
}

export function invoiceMessage(news: NewsItem[], c: Context): Message {
  const [first] = news;
  const shopOf = (n: NewsItem) => (c.multiShop ? ` <i>(${escapeHtml(short(n.shop.name, 40))})</i>` : '');
  const open = news.filter((n) => n.stage === 'open');
  const path = news.length === 1 && open.length === 1 ? `/taminot/${first!.shop.id}/${first!.id}` : '/taminot';
  return {
    html:
      news.length === 1
        ? `<b>${tr`Nakladnoy № ${escapeHtml(first!.number)}`}</b>${shopOf(first!)}\n${newsText(first!)}`
        : listText(tr`${news.length} ta nakladnoy holati o'zgardi`, news.map((n) => `• № ${escapeHtml(n.number)}${shopOf(n)}\n   ${newsText(n)}`), ''),
    button: c.appUrl && open.length ? { text: tr`Nakladnoyni ochish`, url: c.appUrl + path } : null,
  };
}

export class AlertService {
  constructor(
    private readonly repo: Repository,
    private readonly inventory: InventoryService,
    private readonly sender: TelegramSender | null,
    private readonly opts: { appUrl?: string | null; now?: () => Date; goodsMs?: number } = {},
  ) {}

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  private async patch(userId: string, change: (s: State) => Partial<State> | null): Promise<State | null> {
    return this.repo.transaction(async (tx) => {
      const s = parse(await tx.getSetting(stateKey(userId)));
      const next = change(s);
      if (!next) return null;
      const merged = { ...s, ...next };
      await tx.setSetting(stateKey(userId), JSON.stringify(merged));
      return merged;
    }, lockOf.user(userId));
  }

  /** Uzumdan hozirgina yangilangan sotuvchilar tekshiriladi. Birining xatosi boshqasinikini to'xtatmaydi. */
  async run(userIds: string[], opts: { budgetMs?: number; concurrency?: number } = {}): Promise<{ sent: number }> {
    let sent = 0;
    const { hour } = tashkent(this.now());
    if (!this.sender || hour < HOURS.from || hour > HOURS.to) return { sent };
    const started = Date.now();
    await eachLimit([...new Set(userIds)], opts.concurrency ?? 1, async (userId) => {
      try {
        sent += await this.check(userId);
      } catch (err) {
        console.error(`Tezkor xabar (${userId.slice(0, 8)}):`, err);
      }
    }, () => opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs);
    return { sent };
  }

  private async check(userId: string): Promise<number> {
    const now = this.now().getTime();
    const s = await this.patch(userId, (x) => ((x.claimUntil ?? 0) > now || (x.skipUntil ?? 0) > now ? null : { claimUntil: now + CLAIM_MS }));
    if (!s) return 0;
    let skipUntil: number | undefined;
    try {
      return await this.send(userId, s);
    } catch (err) {
      if (!(err instanceof TelegramError)) throw err;
      // Aytilmagani yozilmagan: keyingi yangilashda yana uriniladi.
      if (err.blocked) skipUntil = now + BLOCKED_MS;
      return 0;
    } finally {
      await this.patch(userId, () => ({ claimUntil: undefined, skipUntil }));
    }
  }

  private async send(userId: string, s: State): Promise<number> {
    const [user, all, taxRate, { lang, plan }] = await Promise.all([this.repo.getUser(userId), openShopsOf(this.repo, userId), this.inventory.getTaxRate(userId), readNotify(this.repo, userId)]);
    const shops = all.filter((x) => x.uzumShopId !== null);
    if (!user || !shops.length) return 0;
    const c: Context = { appUrl: this.opts.appUrl ?? null, multiShop: shops.length > 1 };
    let sent = 0;
    const tell = async (make: () => Message, done: Partial<State>) => {
      const m = withLang(lang, make);
      await this.sender!.sendMessage(user.telegramId, m.html, m.button);
      sent += 1;
      await this.patch(userId, () => done);
    };

    // Nakladnoy: birinchi marta faqat qayerdan boshlanishi eslab qolinadi.
    const news = await readInvoiceNews(this.repo, shops.map((x) => x.uzumShopId!));
    const seen: State['invoices'] = {};
    const fresh = new Map<number, NewsItem>();
    for (const shop of shops) {
      const list = news.get(shop.uzumShopId!) ?? [];
      const from = s.invoices[shop.uzumShopId!];
      seen[shop.uzumShopId!] = list.at(-1)?.at ?? 0;
      // Bir nechta o'zgargan bo'lsa, oxirgisi aytiladi.
      if (from !== undefined) for (const n of list) if (n.at > from) fresh.set(n.id, { ...n, shop });
    }
    if (fresh.size) await tell(() => invoiceMessage([...fresh.values()], c), { invoices: seen });
    else if (JSON.stringify(seen) !== JSON.stringify(s.invoices)) await this.patch(userId, () => ({ invoices: seen }));

    const now = this.now().getTime();
    if (now - (s.goodsAt ?? 0) < (this.opts.goodsMs ?? GOODS_MS)) return sent;
    const items: Item[] = [];
    for (const shop of shops) {
      for (const product of await this.inventory.listProducts(shop.id)) {
        for (const variant of product.variants) if (!variant.archived) items.push({ product, variant, shop: shop.name });
      }
    }

    // Zarar: sotuvda turgan, har sotuvda pul yo'qotilayotgan SKU.
    const profit = (i: Item) => unitMoney(i.variant.pricing, taxRate)?.profit ?? null;
    const losing = items.filter((i) => (profit(i) ?? 0) < 0);
    await this.once('loss', s.loss, losing.map((i) => i.variant.id), losing.filter((i) => onSale(i.variant) > 0).sort((a, b) => profit(a)! - profit(b)!), userId, (list, done) => tell(() => lossMessage(list, taxRate, c), done));

    // Tugayotganlar: eng tez tugaydigani tepada.
    const stock = items.map((i): LowItem => ({ ...i, need: planNeed(i.variant, plan) }));
    const low = stock.filter((i) => runningOut(i.need, plan)).sort((a, b) => a.need.daysNow! - b.need.daysNow! || b.variant.forecast.perDay - a.variant.forecast.perDay);
    await this.once('low', s.low, stock.filter((i) => !refilled(i.need, plan)).map((i) => i.variant.id), low, userId, (list, done) => tell(() => lowMessage(list, plan, c), done));
    await this.patch(userId, () => ({ goodsAt: now }));
    return sent;
  }

  /** Hali aytilmagani aytiladi. `still` — holati tuzalmaganlar: faqat shular eslab qolinadi. */
  private async once<T extends Item>(key: 'low' | 'loss', told: string[], still: string[], now: T[], userId: string, send: (list: T[], done: Partial<State>) => Promise<void>): Promise<void> {
    const open = new Set(still);
    const keep = told.filter((id) => open.has(id));
    const known = new Set(keep);
    const list = now.filter((i) => !known.has(i.variant.id)).slice(0, MAX_ALERT_SKUS);
    if (list.length) await send(list, { [key]: [...keep, ...list.map((i) => i.variant.id)] });
    else if (keep.length !== told.length) await this.patch(userId, () => ({ [key]: keep }));
  }
}
