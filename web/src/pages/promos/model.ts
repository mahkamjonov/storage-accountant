// Aksiyalar sahifasi uchun sof hisoblar: muddat matni, tartib va keyingi aksiya.
import { tr } from '../../../../domain/i18n.ts';
import { formatDateLabel, todayIso, type Promo, type PromoSku } from '../../../../domain/index.ts';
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

/** Hozirgilar (avval tovari borlari, keyin tovar qo'shsa bo'ladiganlari, keyin tez tugaydigani) va keyin boshlanadiganlari. */
export function splitSales(sales: Promo[], now = Date.now()): { live: Promo[]; next: Promo[] } {
  const open = sales.filter((s) => s.finish > now);
  return {
    live: open.filter((s) => s.start <= now).sort((a, b) => Number(b.involved > 0) - Number(a.involved > 0) || Number(b.suitable > 0) - Number(a.suitable > 0) || a.finish - b.finish),
    next: open.filter((s) => s.start > now).sort((a, b) => a.start - b.start),
  };
}

/** Aksiya tugagach qaysi biri davom etadi: takrorlanadigani — o'zining keyingi davrasi, qolgani — undan keyin tugaydigan eng birinchi boshlanadigani. */
export function nextSale(sale: Promo | undefined, sales: Promo[]): Promo | null {
  if (!sale) return null;
  return sales.filter((s) => s.id !== sale.id && s.finish > sale.finish && (!sale.series || s.series === sale.series)).sort((a, b) => a.start - b.start || a.finish - b.finish)[0] ?? null;
}

export interface Leaving {
  finish: number;
  count: number;
  /** Shu kuni tugaydigan aksiyalar. */
  sales: number[];
}

/** Eng yaqin kunda aksiyadan chiqadigan tovarlar: qaysi kuni va nechta. */
export function leaving(sales: Promo[], now = Date.now()): Leaving | null {
  const mine = splitSales(sales, now).live.filter((s) => s.involved > 0);
  if (!mine.length) return null;
  const finish = Math.min(...mine.map((s) => s.finish));
  const last = mine.filter((s) => day(s.finish) === day(finish));
  return { finish, count: last.reduce((n, s) => n + s.involved, 0), sales: last.map((s) => s.id) };
}

/** Chegirma nechta SKU'da qancha, kichigidan boshlab: 9 tasida 1%, 2 tasida 72%. */
export function cutGroups(skus: Pick<PromoSku, 'price' | 'salePrice'>[]): { cut: number; count: number }[] {
  const by = new Map<number, number>();
  for (const { price, salePrice } of skus) {
    if (!price || !salePrice) continue;
    const cut = salePrice < price ? Math.max(1, Math.round((1 - salePrice / price) * 100)) : 0;
    by.set(cut, (by.get(cut) ?? 0) + 1);
  }
  return [...by].map(([cut, count]) => ({ cut, count })).sort((a, b) => a.cut - b.cut);
}

/** "Feruza, Parda barxat: 150 sm, 2 dona": hamma SKU'da bir xil qismi alohida, farqi (rangi) o'zi qoladi. */
export function splitNames(names: string[]): { own: string[]; shared: string } {
  const parts = names.map((n) => n.split(/\s*,\s+|\s+·\s+/).map((p) => p.trim()).filter(Boolean));
  const shared = names.length > 1 ? parts[0]!.filter((p) => parts.every((x) => x.includes(p))) : [];
  const own = parts.map((x) => x.filter((p) => !shared.includes(p)).join(', '));
  return shared.length && own.every(Boolean) ? { own, shared: shared.join(', ') } : { own: names, shared: '' };
}

/** Odatdagi narxi va Uzum chegarasi bir xil SKU'lar bitta guruhda, tartibi saqlanadi. */
export function limitGroups<T extends Pick<PromoSku, 'price' | 'max'>>(skus: T[]): T[][] {
  const by = new Map<string, T[]>();
  for (const s of skus) by.set(`${s.price}/${s.max}`, [...(by.get(`${s.price}/${s.max}`) ?? []), s]);
  return [...by.values()];
}
