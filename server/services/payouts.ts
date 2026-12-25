// To'lovlar kalendari: bazadagi sotuv va xarajatlardan. Uzumga alohida so'rov yubormaydi.
import { addDays, isPayoutSchedule, payoutPlan, todayIso, type PayoutPlan, type PayoutSchedule } from '../../domain/index.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';

const scheduleKey = (ownerId: string) => `user.${ownerId}.payoutSchedule`;
/** Buyurtma shuncha kungacha o'qiladi: eng uzoq oraliq (oylik) va oldingi to'lovlar sig'adi. */
const SPAN_DAYS = 90;
/** Yangilash oxirgi 45 kunlik buyurtmalarni qayta o'qiydi; undan eskisining sanasi endi to'lmaydi. */
const FRESH_DAYS = 40;

/** `whole` — egasining hamma do'koni ko'rinyapti: yechish haqi hisobning hammasiga tegishli. */
export async function readPayouts(repo: Repository, ownerId: string, uzumShopIds: number[], whole: boolean, now: Date = new Date()): Promise<PayoutPlan> {
  const today = todayIso(now);
  const from = addDays(today, -SPAN_DAYS);
  const [rows, expenses, stored] = await Promise.all([
    repo.payoutDays(uzumShopIds, from, addDays(today, -FRESH_DAYS)),
    repo.listUzumExpenses({ uzumShopIds, from, to: today }),
    repo.getSetting(scheduleKey(ownerId)),
  ]);
  const waiting = { sum: 0, units: 0 };
  let taken = 0;
  let undated = 0;
  for (const r of rows) {
    if (r.taken) {
      taken += r.units;
      if (r.day === null) undated += r.units;
    } else {
      waiting.sum += r.sum;
      waiting.units += r.units;
    }
  }
  return payoutPlan({
    today,
    chosen: isPayoutSchedule(stored) ? stored : null,
    days: rows.flatMap((r) => (r.taken && r.day ? [{ day: r.day, sum: r.sum, units: r.units }] : [])),
    charges: whole ? expenses : expenses.filter((e) => e.uzumShopId !== null),
    waiting,
    // Bir-ikkita sanasiz qator hisobni o'zgartirmaydi.
    ready: undated <= taken * 0.02,
  });
}

export async function savePayoutSchedule(repo: Repository, ownerId: string, value: unknown): Promise<PayoutSchedule> {
  if (!isPayoutSchedule(value)) throw new AppError(400, 'INVALID_SCHEDULE', "To'lov jadvalini ro'yxatdan tanlang.");
  await repo.setSetting(scheduleKey(ownerId), value);
  return value;
}
