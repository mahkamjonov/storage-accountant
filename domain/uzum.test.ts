// Sanab qo'yilgan son va undan oldingi Uzum hodisalari: bitta sotuv yoki jo'natma ikki marta hisoblanmasligi kerak.
import { describe, expect, it } from 'vitest';
import { countBaseline, includedInCount, RECONCILE_LABEL } from './uzum.ts';

const count = (location: 'own' | 'uzum', date: string, sourceLabel: string | null = null) => ({
  type: 'adjustment' as const,
  location,
  countedQuantity: 10,
  date,
  voidedAt: null,
  sourceLabel,
});
const fbo = (date: string) => ({ kind: 'sold' as const, location: null, date });
const fbs = (date: string) => ({ kind: 'sold' as const, location: 'own' as const, date });
const toUzum = (date: string) => ({ kind: 'to_uzum' as const, location: null, date });

describe("sanab qo'yilgan son", () => {
  it("Uzumdan import (boshlang'ich qoldiq) — undan oldingi hamma hodisa shu songa kirgan", () => {
    const b = countBaseline([count('uzum', '2026-11-13', 'Uzumdan import')]);
    expect(includedInCount(fbo('2026-11-12'), b)).toBe(true);
    expect(includedInCount(toUzum('2026-11-06'), b)).toBe(true); // omborimdan ham qayta ayirilmaydi
    expect(includedInCount(fbs('2026-11-01'), b)).toBe(true);
    // Shu kunning o'zi va keyingisi — yoziladi
    expect(includedInCount(fbo('2026-11-13'), b)).toBe(false);
    expect(includedInCount(fbo('2026-11-14'), b)).toBe(false);
  });

  it("Uzumda 0 dona bilan import qilingan SKU: ilovada paydo bo'lgan kun — boshlanish", () => {
    const b = countBaseline([], null, '2026-11-13');
    expect(includedInCount(toUzum('2026-10-26'), b)).toBe(true);
    expect(includedInCount(toUzum('2026-11-20'), b)).toBe(false);
  });

  it("omborimni sanash — undan oldingi jo'natma va FBS sotuv songa kirgan; Uzumdagi FBO sotuvga ta'sir qilmaydi", () => {
    const b = countBaseline([count('own', '2026-10-01'), count('own', '2026-12-01')]);
    expect(includedInCount(toUzum('2026-11-20'), b)).toBe(true);
    expect(includedInCount(fbs('2026-11-30'), b)).toBe(true);
    expect(includedInCount(fbo('2026-11-20'), b)).toBe(false);
    expect(includedInCount(toUzum('2026-12-02'), b)).toBe(false);
  });

  it("Uzum bilan tenglashtirish va tasdiqlangan kun — faqat Uzumdagi sotuv uchun, kuzatuv boshlanishi emas", () => {
    const b = countBaseline([count('uzum', '2026-12-10', RECONCILE_LABEL)], '2026-12-15');
    expect(b).toEqual({ first: null, own: null, uzum: '2026-12-15' });
    expect(includedInCount(fbo('2026-12-14'), b)).toBe(true);
    // Omborimdan jo'natish tenglashtirish sababli yo'qolib ketmaydi
    expect(includedInCount(toUzum('2026-12-01'), b)).toBe(false);
  });

  it('bekor qilingan sanash hisobga olinmaydi', () => {
    const b = countBaseline([{ ...count('uzum', '2026-11-13'), voidedAt: '2026-11-14T00:00:00Z' }]);
    expect(b.first).toBeNull();
  });
});
