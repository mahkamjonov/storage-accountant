// Ta'minlash sahifalarida sana va soat yozuvlari.
import { todayIso } from '../../../../domain/index.ts';
export const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
export const WEEK = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const FULL = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];
const at = (iso: string) => new Date(`${iso}T12:00:00`);
export const weekday = (iso: string) => (at(iso).getDay() + 6) % 7;
export const dayNum = (iso: string) => at(iso).getDate();
export const monthOf = (iso: string) => MONTHS[at(iso).getMonth()]!;
export const dayText = (iso: string) => `${dayNum(iso)}-${monthOf(iso)}`;
export const weekName = (iso: string) => FULL[weekday(iso)]!;
/** "ertaga", "3 kundan keyin". */
export function until(iso: string): string {
  const n = Math.round((at(iso).getTime() - at(todayIso()).getTime()) / 86400000);
  return n <= 0 ? 'bugun' : n === 1 ? 'ertaga' : `${n} kundan keyin`;
}
export const dayFull = (iso: string) => `${dayText(iso)}, ${FULL[weekday(iso)]}`;
/** Ketma-ket uch va undan ko'p kun oraliqqa yig'iladi: [25, 26, 27, 30] → ["25–27", "30"]. */
function runs(n: number[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < n.length; ) {
    let j = i;
    while (n[j + 1] === n[j]! + 1) j++;
    if (j - i >= 2) out.push(`${n[i]}–${n[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(n[k]));
    i = j + 1;
  }
  return out;
}
/** "26 va 28-dekabr", "25–31-dekabr, 1 va 2-yanvar". */
export function daysText(list: string[]): string {
  const g: [string, number[]][] = [];
  for (const d of [...list].sort()) {
    const m = monthOf(d);
    if (g.at(-1)?.[0] === m) g.at(-1)![1].push(dayNum(d));
    else g.push([m, [dayNum(d)]]);
  }
  return g.map(([m, d]) => [m, runs(d)] as const).map(([m, n]) => `${n.length > 1 ? `${n.slice(0, -1).join(', ')} va ${n.at(-1)}` : n[0]}-${m}`).join(', ');
}

/** Uzum vaqtlari ms'da keladi; sana va soat doim O'zbekiston vaqti bilan (UTC+5, yozgi vaqt yo'q). */
const local = (ms: number) => new Date(ms + 5 * 3_600_000).toISOString();
export const dateOf = (ms: number) => local(ms).slice(0, 10);
export const clock = (ms: number) => local(ms).slice(11, 16);
export const hours = ([from, to]: readonly [number, number]) => `${clock(from)}–${clock(to)}`;
/** Olib borishga 48 soatdan kam qolgan: Uzum o'zgartirgani uchun jarima olishi mumkin. */
export const isLate = (from: number) => from - Date.now() < 48 * 3_600_000;
