import { describe, expect, it } from 'vitest';
import { addDays, dayStartMs, todayIso } from './index.ts';

describe("Kunlar O'zbekiston vaqti bilan", () => {
  it('qurilma vaqt mintaqasiga bog\'liq emas; yarim tunda almashadi', () => {
    const was = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Asia/Tashkent', 'America/New_York', 'Asia/Tokyo']) {
        process.env.TZ = tz;
        expect(todayIso(new Date('2026-12-31T18:59:59Z')), tz).toBe('2026-12-31');
        expect(todayIso(new Date('2026-12-31T19:00:00Z')), tz).toBe('2027-01-01');
        expect(dayStartMs('2027-01-01'), tz).toBe(Date.parse('2026-12-31T19:00:00Z'));
      }
    } finally {
      if (was === undefined) delete process.env.TZ;
      else process.env.TZ = was;
    }
  });

  it('kun boshi va undan bir ms oldin — ikki xil kun', () => {
    for (let d = '2026-01-01'; d < '2028-03-02'; d = addDays(d, 1)) {
      if (todayIso(new Date(dayStartMs(d))) !== d || todayIso(new Date(dayStartMs(d) - 1)) !== addDays(d, -1)) throw new Error(d);
    }
  });
});
