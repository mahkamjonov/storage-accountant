import { describe, expect, it } from 'vitest';
import { choiceLabel, MODES, periodOf, rangeLabel, readChoice, writeChoice, type Mode } from './period.ts';

const today = '2026-12-23';
const pick = (mode: Mode, back = 0) => periodOf({ mode, back, from: '2026-01-05', to: '2026-02-01' }, today);

describe('Hisobot muddati', () => {
  it('tayyor oraliqlar va orqaga yurish', () => {
    expect(pick('d7')).toEqual({ from: '2026-12-17', to: today, by: 'days' });
    expect(pick('d7', 1)).toEqual({ from: '2026-12-10', to: '2026-12-16', by: 'days' });
    expect(pick('d30')).toEqual({ from: '2026-11-24', to: today, by: 'days' });
    expect(pick('month')).toEqual({ from: '2026-12-01', to: today });
    expect(pick('month', 10)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(pick('m3')).toEqual({ from: '2026-10-01', to: today });
    expect(pick('m3', 1)).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(pick('year')).toEqual({ from: '2026-01-01', to: today, by: 'year' });
    expect(pick('year', 1)).toEqual({ from: '2025-01-01', to: '2025-12-31', by: 'year' });
    expect(pick('all')).toEqual({ from: null, to: today });
    expect(pick('custom')).toEqual({ from: '2026-01-05', to: '2026-02-01' });
  });

  it("nomlar: qisqa, boshqa yil bo'lsa yili bilan", () => {
    const l = (a: string, b: string) => rangeLabel(a, b, today);
    expect(l('2026-12-01', '2026-12-23')).toBe('1–23-dekabr');
    expect(l('2026-11-01', '2026-11-30')).toBe('noyabr');
    expect(l('2025-11-01', '2025-11-30')).toBe('noyabr 2025');
    expect(l('2026-10-01', '2026-12-23')).toBe('1-oktabr – 23-dekabr');
    expect(l('2025-10-01', '2026-01-02')).toBe('1-oktabr, 2025 – 2-yanvar, 2026');
    expect(l('2025-01-01', '2025-12-31')).toBe('2025-yil');
    expect(l('2026-12-05', '2026-12-05')).toBe('5-dekabr');
    expect(choiceLabel({ mode: 'month', back: 0, from: '', to: '' }, pick('month'), today)).toBe('Dekabr 2026');
  });

  it("manzil: yozilgani qaytib o'qiladi, buzuq manzil — joriy oy", () => {
    for (const { id } of MODES) {
      const c = { mode: id, back: id === 'custom' || id === 'all' ? 0 : 2, from: '2026-01-05', to: '2026-02-01' };
      const r = readChoice(new URLSearchParams(writeChoice(c)), today);
      expect(periodOf(r, today)).toEqual(periodOf(c, today));
    }
    expect(readChoice(new URLSearchParams('muddat=xx&orqaga=-3'), today)).toMatchObject({ mode: 'month', back: 0 });
    expect(readChoice(new URLSearchParams('muddat=custom&dan=2026-13-40&gacha=2999-01-01'), today)).toMatchObject({ from: '2026-12-01', to: today });
    expect(readChoice(new URLSearchParams('muddat=custom&dan=2026-06-01&gacha=2026-05-01'), today)).toMatchObject({ from: '2026-05-01', to: '2026-05-01' });
  });
});
