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
  const perDay = sold / days;
  const left = (n: number) => (perDay > 0 ? Math.floor(Math.max(0, n) / perDay) : null);
  return {
    sold,
    days,
    perDay,
    daysLeft: left(stock.total),
    uzumDaysLeft: left(stock.uzum - transit),
  };
}

/**
 * Kartochka prognozi: kunlik sotuv — SKU'lar yig'indisi; "qachon tugaydi" — qoldig'i bor SKU'lardan eng tez tugaydigani
 * (kartochkaning hammasi emas, birinchi tugaydigan SKU muhim). Hamma SKU tugagan bo'lsa — 0.
 */
export function combineForecasts(items: readonly { stock: Stock; forecast: Forecast }[]): Forecast {
  let sold = 0;
  let perDay = 0;
  let days = FORECAST_MIN_DAYS;
  let daysLeft: number | null = null;
  let uzumDaysLeft: number | null = null;
  const min = (a: number | null, b: number | null) => (b === null ? a : a === null ? b : Math.min(a, b));
  for (const { stock, forecast: f } of items) {
    sold += f.sold;
    perDay += f.perDay;
    days = Math.max(days, f.days);
    if (stock.total > 0) daysLeft = min(daysLeft, f.daysLeft);
    if (stock.uzum > 0) uzumDaysLeft = min(uzumDaysLeft, f.uzumDaysLeft);
  }
  if (daysLeft === null && perDay > 0 && items.every((i) => i.stock.total <= 0)) daysLeft = 0;
  return { sold, days, perDay, daysLeft, uzumDaysLeft };
}

/** Uzum javonida tez tugaydi, lekin omborimda bor — Uzumga jo'natish vaqti. */
export function needsRestock(stock: Stock, transit: number, f: Forecast): boolean {
  return stock.own > 0 && f.uzumDaysLeft !== null && f.uzumDaysLeft <= URGENT_DAYS && transit === 0;
}
