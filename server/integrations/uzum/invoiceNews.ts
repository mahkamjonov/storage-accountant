// Nakladnoy holati o'zgardi: yangilash paytida yoziladi, Telegram xabari shu yerdan oladi (services/alerts.ts).
// Sozlamalar jadvalida, har bir Uzum do'koni uchun alohida: "uzum.invoiceNews.<do'kon>" — oxirgi o'zgarishlar.
import { lockOf, type Repository } from '../../storage/repository.ts';
import type { RawInvoice } from './client.ts';
import { invoiceInTransit, invoiceStatus } from './mapping.ts';

export type InvoiceStage = 'open' | 'accepted' | 'rejected' | 'cancelled';

export interface InvoiceNews {
  id: number;
  number: string;
  stage: InvoiceStage;
  /** Uzumning o'z yozuvi: hali qabul qilinmagan nakladnoy uchun (masalan, "Yo'lda"). */
  text: string | null;
  units: number | null;
  accepted: number | null;
  /** Do'kon ichida faqat o'sadi: kim qayergacha o'qiganini shu bildiradi. */
  at: number;
}

const KEPT = 50;
const newsKey = (uzumShopId: number) => `uzum.invoiceNews.${uzumShopId}`;

function parse(raw: string | null | undefined): InvoiceNews[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as InvoiceNews[]) : [];
  } catch {
    return [];
  }
}

export function invoiceStage(inv: Pick<RawInvoice, 'status' | 'invoiceStatus' | 'dateAccepted'>): InvoiceStage {
  const status = invoiceStatus(inv as RawInvoice);
  if (/CANCEL/i.test(status)) return 'cancelled';
  if (/REJECT/i.test(status)) return 'rejected';
  return invoiceInTransit(inv as RawInvoice) ? 'open' : 'accepted';
}

/** `before` — oldin saqlangan holat ("v2|HOLAT|qabul sanasi|…"). Sotuvchiga aytadigan o'zgarish bo'lmasa — null. */
export function invoiceChange(before: string | undefined, inv: RawInvoice): Omit<InvoiceNews, 'at'> | null {
  const [version, oldStatus = '', oldAccepted] = before?.split('|') ?? [];
  if (version !== 'v2') return null;
  const stage = invoiceStage(inv);
  const text = inv.invoiceStatus?.text?.trim() || null;
  if (stage === invoiceStage({ status: oldStatus, dateAccepted: oldAccepted || null }) && (stage !== 'open' || !text || oldStatus === invoiceStatus(inv))) return null;
  const count = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? n : null);
  return { id: inv.id, number: String(inv.invoiceNumber ?? inv.id), stage, text: stage === 'open' ? text : null, units: count(inv.totalToStock), accepted: count(inv.totalAccepted) };
}

export async function noteInvoice(repo: Repository, uzumShopId: number, news: Omit<InvoiceNews, 'at'>, now: number): Promise<void> {
  await repo.transaction(async (tx) => {
    const list = parse(await tx.getSetting(newsKey(uzumShopId)));
    const last = list.findLast((x) => x.id === news.id);
    // Ikki kalit bitta do'konni birga yangilasa ham, bitta o'zgarish bir marta yoziladi.
    if (last?.stage === news.stage && last.text === news.text) return;
    const at = Math.max(now, (list.at(-1)?.at ?? 0) + 1);
    await tx.setSetting(newsKey(uzumShopId), JSON.stringify([...list, { ...news, at }].slice(-KEPT)));
  }, lockOf.uzumShop(uzumShopId));
}

export async function readInvoiceNews(repo: Pick<Repository, 'getSettings'>, uzumShopIds: number[]): Promise<Map<number, InvoiceNews[]>> {
  const stored = await repo.getSettings(uzumShopIds.map(newsKey));
  return new Map(uzumShopIds.map((id) => [id, parse(stored.get(newsKey(id)))]));
}
