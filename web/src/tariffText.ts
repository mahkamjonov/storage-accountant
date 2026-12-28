// Obuna holatini bir xil so'z bilan aytish: Obunalar sahifasi va Profil.
import { tr } from '../../domain/i18n.ts';
import { dayMonth, TARIFF_NAME, TASHKENT_MS, type Tariff } from '../../domain/index.ts';
import { num } from './format.ts';

/** "3-yanvar"; boshqa yil bo'lsa "2027-yil 3-yanvar": ketidan "kunigacha" kelsa ham o'qiladi. */
export function dateOf(ms: number, now = Date.now()): string {
  const d = new Date(ms + TASHKENT_MS);
  const label = dayMonth(d.getUTCDate(), d.getUTCMonth());
  return d.getUTCFullYear() === new Date(now + TASHKENT_MS).getUTCFullYear() ? label : tr`${String(d.getUTCFullYear())}-yil ${label}`;
}

export function tariffTitle(t: Tariff): string {
  if (t.vip) return 'VIP';
  if (t.id === 'start' && t.everything) return tr`Hammasi ochiq`;
  if (t.none) return tr`Obunasiz`;
  return t.trial ? tr`${TARIFF_NAME[t.id]}, bepul sinov` : TARIFF_NAME[t.id];
}

export function tariffMeta(t: Tariff): string {
  if (t.vip) return t.vip.until ? tr`${dateOf(t.vip.until)} kunigacha hammasi ochiq va bepul` : tr`Hammasi ochiq va bepul, muddatsiz`;
  if (t.id === 'start' && t.everything) return t.everythingUntil ? tr`${dateOf(t.everythingUntil)} kunigacha obuna kerak emas` : tr`Sizga obuna kerak emas`;
  if (t.none) return tr`Faqat bitta do'kon, Ombor va Taymslotlar ochiq`;
  if (t.until === null) return tr`Bepul, muddatsiz`;
  return t.trial ? tr`${dateOf(t.until)} kunigacha` : tr`${dateOf(t.until)} kunigacha, ${num(t.slots)} ta taymslot qoldi`;
}
