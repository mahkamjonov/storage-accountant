// Ulanishdan oldingi sotuvlar qayergacha yig'ilgani (Uzum do'koni bo'yicha). Yig'ishning o'zi — integrations/uzum/past.ts.
import type { Repository } from '../storage/repository.ts';

/** Uzum Market bundan keyin ochilgan — hamma sotuv va xarajat shu oraliqda. */
export const PAST_START = '2020-01-01';

export interface PastMark {
  /** Shu kundan oldingi hamma sotuv yig'ilgan. */
  until: string;
  at: string;
  /** Qaysi ma'lumotlar bilan yig'ilgani (PAST_VERSION). Eskisi — sotuvlar bor, lekin qaytish sabablari yo'q: bir marta qayta o'qiladi. */
  v?: number;
}

/** 2 — qaytish sabablari qo'shilgan. */
export const PAST_VERSION = 2;

export const pastSalesKey = (uzumShopId: number) => `uzum.pastSales.${uzumShopId}`;

export async function readPastMark(repo: Pick<Repository, 'getSetting'>, uzumShopId: number): Promise<PastMark | null> {
  const raw = await repo.getSetting(pastSalesKey(uzumShopId));
  return raw ? (JSON.parse(raw) as PastMark) : null;
}
