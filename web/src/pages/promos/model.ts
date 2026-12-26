// Aksiyalar sahifasi uchun sof hisoblar: muddat matni, tartib va keyingi aksiya.
import { tr } from '../../../../domain/i18n.ts';
import { formatDateLabel, todayIso, type Promo } from '../../../../domain/index.ts';
import { num } from '../../format.ts';

const DAY = 86_400_000;

export const day = (ms: number) => formatDateLabel(todayIso(new Date(ms))).split(',')[0]!;

/** Bugundan shu kungacha necha kun (Toshkent kunlari bo'yicha). */
const daysTo = (ms: number, now: number) => Math.round((Date.parse(todayIso(new Date(ms))) - Date.parse(todayIso(new Date(now)))) / DAY);

/** "14-yanvargacha, 20 kun qoldi" yoki "7-yanvarda boshlanadi, 21-yanvargacha". */
export function period(s: Pick<Promo, 'start' | 'finish'>, now = Date.now()): string {
  if (s.start > now) return tr`${day(s.start)}da boshlanadi, ${day(s.finish)}gacha`;
  const left = daysTo(s.finish, now);
  return left <= 0 ? tr`Bugun tugaydi` : tr`${day(s.finish)}gacha, ${num(left)} kun qoldi`;
}

/** Hozirgilar (avval tovari borlari, keyin tez tugaydigani) va keyin boshlanadiganlari. */
export function splitSales(sales: Promo[], now = Date.now()): { live: Promo[]; next: Promo[] } {
  const open = sales.filter((s) => s.finish > now);
  return {
    live: open.filter((s) => s.start <= now).sort((a, b) => Number(b.involved > 0) - Number(a.involved > 0) || a.finish - b.finish),
    next: open.filter((s) => s.start > now).sort((a, b) => a.start - b.start),
  };
}

/** Aksiya tugagach qaysi biri davom etadi: takrorlanadigani — o'zining keyingi davrasi, qolgani — undan keyin tugaydigan eng birinchi boshlanadigani. */
export function nextSale(sale: Promo | undefined, sales: Promo[]): Promo | null {
  if (!sale) return null;
  return sales.filter((s) => s.id !== sale.id && s.finish > sale.finish && (!sale.series || s.series === sale.series)).sort((a, b) => a.start - b.start || a.finish - b.finish)[0] ?? null;
}
