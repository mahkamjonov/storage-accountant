// "Qachon tugaydi" prognozi — sof funksiyalar. Hech narsa saqlanmaydi: har safar harakatlardan hisoblanadi.
//
// Kunlik sotuv = oxirgi davrdagi "Sotildi" yozuvlari (FBO va FBS) / davr uzunligi.
// Davr — 30 kun; SKU tarixi qisqaroq bo'lsa (masalan, yangi qo'shilgan yoki Uzum hisobi yaqinda boshlangan) — tarix uzunligi,
// lekin kamida 7 kun (bir-ikki kunlik sotuvdan haddan tashqari katta prognoz chiqmasin).
import { isVoided } from './stock.ts';
import type { Forecast, Movement, Stock } from './types.ts';

export const FORECAST_WINDOW_DAYS = 30;
export const FORECAST_MIN_DAYS = 7;
/** Shuncha kun ichida tugaydigan SKU — "tez tugaydi". */
export const SOON_DAYS = 14;
/** Shuncha kun ichida tugaydigan — shoshilinch. */
export const URGENT_DAYS = 7;

const DAY_MS = 86_400_000;

function dayNumber(iso: string): number {
  return Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
}

/**
 * `n` dona necha kunga yetadi (butun kun); sotilmayotgan bo'lsa — null. Avval ko'paytirib, keyin bo'linadi: kunlik sotuvga
 * bo'linsa (masalan, 21 / 0,7), kasr xatosi tufayli bir kun kam chiqardi.
 */
export function daysFor(n: number, f: Pick<Forecast, 'sold' | 'days'>): number | null {
  return f.sold > 0 ? Math.floor((Math.max(0, n) * f.days) / f.sold) : null;
}

/** Uzumda sotuvda turgani (yo'ldagisisiz). Uzumning o'z soni bo'lsa — o'sha: hamma sahifada va Telegram hisobotida bir xil. */
export const onSale = (v: { uzumReported: number | null; stock: Stock; transit: number }): number => Math.max(0, v.uzumReported ?? v.stock.uzum - v.transit);

/**
 * Bitta SKU prognozi. `transit` — Uzumga yo'lda (stock.uzum ichida): sotuvdagisi = stock.uzum − transit.
 * `firstDate` — SKU tarixi boshlangan kun, `moves` faqat oxirgi davrniki bo'lsa (eskilari o'qilmagan).
 * Davrda sotuv bo'lmasa — daysLeft va uzumDaysLeft null ("sotilmayapti", prognoz yo'q).
 */
export function salesForecast(moves: readonly Movement[], stock: Stock, transit: number, today: string, firstDate: string | null = null): Forecast {
  const end = dayNumber(today);
  let first: number | null = firstDate === null ? null : dayNumber(firstDate);
  for (const m of moves) {
    if (isVoided(m)) continue;
    const d = dayNumber(m.date);
    if (first === null || d < first) first = d;
  }
  const history = first === null ? 0 : end - first + 1;
  const days = Math.min(FORECAST_WINDOW_DAYS, Math.max(FORECAST_MIN_DAYS, history));
  const from = end - days + 1;
  let sold = 0;
  for (const m of moves) {
    if (m.type !== 'sold' || isVoided(m)) continue;
    const d = dayNumber(m.date);
    if (d >= from && d <= end) sold += m.quantity;
  }
  const left = (n: number) => daysFor(n, { sold, days });
  return {
    sold,
    days,
    perDay: sold / days,
    daysLeft: left(stock.total),
    uzumDaysLeft: left(stock.uzum - transit),
  };
}

/**
 * Kartochka prognozi: kunlik sotuv — SKU'lar yig'indisi; "qachon tugaydi" — qoldig'i bor SKU'lardan eng tez tugaydigani
 * (kartochkaning hammasi emas, birinchi tugaydigan SKU muhim). Hamma SKU tugagan bo'lsa — 0.
 */
export function combineForecasts(items: readonly { stock: Stock; transit?: number; forecast: Forecast }[]): Forecast {
  let sold = 0;
  let perDay = 0;
  let days = FORECAST_MIN_DAYS;
  let daysLeft: number | null = null;
  let uzumDaysLeft: number | null = null;
  const min = (a: number | null, b: number | null) => (b === null ? a : a === null ? b : Math.min(a, b));
  const shelf = (i: { stock: Stock; transit?: number }) => i.stock.uzum - (i.transit ?? 0);
  for (const i of items) {
    const { stock, forecast: f } = i;
    sold += f.sold;
    perDay += f.perDay;
    days = Math.max(days, f.days);
    if (stock.total > 0) daysLeft = min(daysLeft, f.daysLeft);
    if (shelf(i) > 0) uzumDaysLeft = min(uzumDaysLeft, f.uzumDaysLeft);
  }
  if (daysLeft === null && perDay > 0 && items.every((i) => i.stock.total <= 0)) daysLeft = 0;
  if (uzumDaysLeft === null && perDay > 0 && items.every((i) => shelf(i) <= 0)) uzumDaysLeft = 0;
  return { sold, days, perDay, daysLeft, uzumDaysLeft };
}

/** Uzum javonida tez tugaydi, lekin omborimda bor — Uzumga jo'natish vaqti. */
export function needsRestock(v: { uzumReported: number | null; stock: Stock; transit: number; incoming: number; forecast: Forecast }): boolean {
  const days = daysFor(onSale(v), v.forecast);
  return v.stock.own > 0 && days !== null && days <= URGENT_DAYS && v.incoming === 0;
}
