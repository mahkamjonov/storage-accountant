// Uzumga nechta jo'natish kerak — sof hisob. Ta'minlashlar sahifasi ham, "tovar tugayapti" Telegram xabari ham shundan oladi:
// xabardagi "tayyor son" sahifada ham o'sha son bo'lib ochiladi.
import { daysFor, onSale, SOON_DAYS, URGENT_DAYS } from './forecast.ts';
import type { VariantWithStock } from './types.ts';

export interface PlanSettings {
  /** Jo'natilgandan keyin Uzumdagi qoldiq necha kunga yetsin. */
  cover: number;
  /** Tovar Uzum omboriga yetib borib, sotuvga chiqguncha necha kun. */
  lead: number;
}

export const DEFAULT_PLAN: PlanSettings = { cover: 30, lead: 5 };
export const COVER_DAYS = [14, 30, 45, 60] as const;
export const MAX_LEAD = 30;

export const isCover = (n: unknown): n is number => (COVER_DAYS as readonly unknown[]).includes(n);
export const isLead = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_LEAD;

export interface PlanNeed {
  onSale: number;
  transit: number;
  own: number;
  /** Uzumdagi (sotuvda + yo'lda) qoldiq hozir necha kunga yetadi; sotuv bo'lmasa — null. */
  daysNow: number | null;
  goal: number;
  need: number;
  suggested: number;
}

export function planNeed(v: Pick<VariantWithStock, 'forecast' | 'incoming' | 'uzumReported' | 'stock' | 'transit'>, s: PlanSettings): PlanNeed {
  const { sold, days } = v.forecast;
  const transit = Math.max(0, v.incoming);
  const shelf = onSale(v);
  const own = Math.max(0, v.stock.own);
  const goal = Math.ceil((sold * (s.lead + s.cover)) / days);
  const need = Math.max(0, goal - shelf - transit);
  return { onSale: shelf, transit, own, daysNow: daysFor(shelf + transit, v.forecast), goal, need, suggested: own > 0 ? Math.min(need, own) : need };
}

/** Tugayapti: yo'ldagisi bilan ham shoshilinch muddatga (yoki Uzumga yetib borish vaqtiga) yetmaydi. */
export function runningOut(n: PlanNeed, s: PlanSettings): boolean {
  return n.daysNow !== null && n.suggested > 0 && n.daysNow <= Math.max(URGENT_DAYS, s.lead);
}

/** Yana ko'paydi (yoki sotilmay qoldi): keyingi safar tugaganda qaytadan aytiladi. Chegarada tebranib, qayta-qayta yozilmasin. */
export function refilled(n: PlanNeed, s: PlanSettings): boolean {
  return n.daysNow === null || n.daysNow > Math.max(SOON_DAYS, s.lead + URGENT_DAYS);
}

/** Bitta xabarda (va havolada) shuncha SKU: bitta nakladnoyga ham shuncha sig'adi. */
export const MAX_ALERT_SKUS = 100;
const SHORT = 8;

/** Xabardagi tugma: o'sha tovarlar va o'sha muddat bilan Ta'minlashlar. SKU identifikatorining boshi yetarli — havola qisqa qoladi. */
export function supplyLink(ids: readonly string[], s: PlanSettings): string {
  return `/taminot?tovar=${ids.slice(0, MAX_ALERT_SKUS).map((id) => id.slice(0, SHORT)).join('.')}&kun=${s.cover}&yol=${s.lead}`;
}

export interface SupplyPick {
  has: (id: string) => boolean;
  settings: PlanSettings | null;
}

export function readSupplyLink(query: URLSearchParams): SupplyPick | null {
  const ids = new Set((query.get('tovar') ?? '').split('.').filter((x) => x.length === SHORT));
  if (!ids.size) return null;
  const cover = Number(query.get('kun') ?? NaN);
  const lead = Number(query.get('yol') ?? NaN);
  return { has: (id) => ids.has(id.slice(0, SHORT)), settings: isCover(cover) && isLead(lead) ? { cover, lead } : null };
}
