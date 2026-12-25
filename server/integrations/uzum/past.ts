// Slotbox ulanishidan oldingi sotuvlar: Uzumdan butun tarix o'qiladi va faqat hisobot, komissiya va prognoz uchun saqlanadi.
// Qoldiq va harakatlarga tegmaydi: bu sotuvlar ulangan kundagi songa allaqachon kirgan (status 'ignored', PAST_SALE_REASON).
// Uzun ish, Netlify vaqti esa cheklangan — sahifalab o'qiladi, keyingi chaqiruv to'xtagan joyidan davom etadi.
import { addDays, PAST_SALE_REASON, type UzumEventDraft } from '../../../domain/index.ts';
import { PAST_START, PAST_VERSION, pastSalesKey, readPastMark, type PastMark } from '../../services/past.ts';
import { lockOf, type Repository, type UzumEventInput } from '../../storage/repository.ts';
import type { RawOrderItem, UzumApi } from './client.ts';
import { financeOrderEvents } from './mapping.ts';

const PAGE = 100;
/** Ulanishdan sal oldingi buyurtmalar hali o'zgarishi mumkin (qaytarish, bekor qilish): shuncha kun ichida qayta o'qiladi. */
const SETTLE_DAYS = 45;
const REFRESH_MS = 20 * 3_600_000;

interface PastState {
  v?: number;
  shops: string;
  /** Shu kundan oldingi sotuvlar o'qiladi (hisob boshlangan sana). */
  until: string;
  from: string;
  page: number;
  total: number | null;
  /** Sahifa chetida qolgan buyurtma qatorlari: davomi keyingi sahifada bo'lishi mumkin. */
  tail: RawOrderItem[];
}

export interface PastProgress {
  done: boolean;
  percent: number;
  /** Shu chaqiruvda o'qiladigan narsa yo'q edi. */
  idle?: boolean;
}

const startMs = (day: string) => new Date(`${day}T00:00:00`).getTime();

/** Nima o'qilishi kerak: birinchi marta — hammasi, keyin (ulanganiga 45 kun bo'lguncha) kuniga bir marta oxirgi qismi. */
function planOf(marks: (PastMark | null)[], until: string, now: Date, today: string): string | null {
  if (marks.some((m) => m && m.v !== PAST_VERSION)) return PAST_START;
  if (marks.some((m) => !m || m.until < until)) {
    // Oldin yig'ilgan bo'lsa (kalit uzilib qayta ulangan) — faqat oradagi qismi.
    return marks.every((m) => m) ? addDays(marks.map((m) => m!.until).sort()[0]!, -SETTLE_DAYS) : PAST_START;
  }
  const recent = addDays(today, -SETTLE_DAYS);
  if (until <= recent) return null;
  return marks.some((m) => now.getTime() - Date.parse(m!.at) > REFRESH_MS) ? recent : null;
}

export async function collectPast(
  repo: Repository,
  api: UzumApi,
  opts: { stateKey: string; shopIds: number[]; until: string; now: Date; today: string; deadline: number; resolve: (d: UzumEventDraft) => Promise<string | null> },
): Promise<PastProgress> {
  const { stateKey, shopIds, until } = opts;
  const from = planOf(await Promise.all(shopIds.map((id) => readPastMark(repo, id))), until, opts.now, opts.today);
  if (from === null || shopIds.length === 0) return { done: true, percent: 100, idle: true };
  const shops = shopIds.join(',');
  const raw = await repo.getSetting(stateKey);
  const saved = raw ? (JSON.parse(raw) as PastState) : null;
  const state: PastState = saved?.v === PAST_VERSION && saved.shops === shops && saved.until === until ? saved : { v: PAST_VERSION, shops, until, from, page: 0, total: null, tail: [] };
  const mine = new Set(shopIds);

  for (;;) {
    // Oraliq oxiri o'tmishda — yangi buyurtma qo'shilib sahifalar siljimaydi.
    const { orderItems, totalElements } = await api.ordersPage({ shopIds, dateFrom: startMs(state.from), dateTo: startMs(addDays(until, 1)), page: state.page, size: PAGE });
    const last = orderItems.length < PAGE;
    const items = [...state.tail, ...orderItems];
    const edge = items.at(-1);
    const orderOf = (o: RawOrderItem) => o.orderId ?? o.id;
    state.tail = last || !edge ? [] : items.filter((o) => orderOf(o) === orderOf(edge));
    const ready = last || !edge ? items : items.filter((o) => orderOf(o) !== orderOf(edge));
    const list: UzumEventInput[] = [];
    for (const d of financeOrderEvents(ready)) {
      if (d.date >= until || d.uzumShopId === null || !mine.has(d.uzumShopId)) continue;
      const { cancelled, sale, ...rest } = d;
      list.push({ ...rest, sale: sale ?? null, status: cancelled ? 'cancelled' : 'ignored', reason: cancelled ? null : PAST_SALE_REASON, variantId: await opts.resolve(d), movementId: null });
    }
    state.page += 1;
    state.total = totalElements ?? state.total;
    await repo.transaction(async (tx) => {
      if (list.length) await tx.savePastSales(list);
      if (last) for (const id of shopIds) await tx.setSetting(pastSalesKey(id), JSON.stringify({ v: PAST_VERSION, until, at: opts.now.toISOString() } satisfies PastMark));
      await tx.setSetting(stateKey, last ? null : JSON.stringify(state));
    }, shopIds.map(lockOf.uzumShop));
    if (last) return { done: true, percent: 100 };
    if (Date.now() >= opts.deadline) {
      return { done: false, percent: state.total ? Math.min(99, Math.floor((state.page * PAGE * 100) / state.total)) : 0 };
    }
  }
}
