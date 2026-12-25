import { describe, expect, it } from 'vitest';
import { payoutPlan, payoutWindows, workday, type PayoutCharge } from './payouts.ts';

const due = (s: Parameters<typeof payoutWindows>[0], day: string) => {
  const list = payoutWindows(s, day, day);
  expect(list).toHaveLength(1);
  return list[0]!;
};
const none = { sum: 0, units: 0 };

describe("To'lov kunlari (Uzum qo'llanmasidagi misollar)", () => {
  it('har kuni: 11 kundan keyin, dam olish kunidan dushanbaga', () => {
    expect(due('day', '2026-04-27').date).toBe('2026-05-08');
    expect(due('day', '2026-12-08')).toMatchObject({ due: '2026-12-19', date: '2026-12-21' });
  });
  it("har kuni: dam olish kunlariniki dushanbaga qo'shiladi, bir sanada bitta to'lov", () => {
    const list = payoutWindows('day', '2026-12-01', '2026-12-20');
    expect(new Set(list.map((w) => w.date)).size).toBe(list.length);
    expect(list.find((w) => w.date === '2026-12-21')).toEqual({ from: '2026-12-08', to: '2026-12-10', due: '2026-12-21', date: '2026-12-21' });
  });
  it('har hafta', () => {
    expect(due('week', '2026-11-27')).toMatchObject({ from: '2026-11-27', to: '2026-12-03', due: '2026-12-14' });
    expect(due('week', '2026-12-03').due).toBe('2026-12-14');
    expect(due('week', '2026-12-04').due).toBe('2026-12-21');
    expect(due('week', '2026-12-17')).toMatchObject({ from: '2026-12-11', due: '2026-12-28', date: '2026-12-28' });
    expect(due('week', '2026-12-26')).toMatchObject({ from: '2026-12-18', due: '2027-01-07' });
  });
  it('2 haftada bir va har oy, yil almashganda ham', () => {
    expect(due('half', '2026-12-27')).toMatchObject({ from: '2026-12-27', to: '2027-01-10', due: '2027-01-21' });
    expect(due('half', '2026-12-11').due).toBe('2027-01-07');
    expect(due('month', '2027-01-05')).toMatchObject({ from: '2026-12-27', to: '2027-01-26', due: '2027-02-07', date: '2027-02-08' });
  });
  it("oraliqlar har kunni bir martadan qamraydi (kabisa yili bilan)", () => {
    for (const s of ['week', 'half', 'month'] as const) {
      const list = payoutWindows(s, '2027-12-01', '2028-04-30');
      for (let i = 1; i < list.length; i++) expect(Date.parse(list[i]!.from) - Date.parse(list[i - 1]!.to)).toBe(86_400_000);
    }
  });
  it('bayram ham dam olish kuni', () => {
    expect(workday('2026-12-08')).toBe('2026-12-09');
    expect(workday('2027-01-01')).toBe('2027-01-04');
  });
});

describe("To'lovlar rejasi", () => {
  const today = '2026-12-25';
  const days = [
    { day: '2026-10-01', sum: 1, units: 1 },
    { day: '2026-12-05', sum: 9_000_000, units: 90 },
    { day: '2026-12-12', sum: 4_000_000, units: 40 },
    { day: '2026-12-20', sum: 2_000_000, units: 20 },
  ];
  const charges: PayoutCharge[] = [
    { date: '2026-12-21', kind: 'withdrawal', amount: 86_000 },
    { date: '2026-12-20', kind: 'storage', amount: 7 },
    { date: '2026-12-21', kind: 'storage', amount: 300_000 },
    { date: '2026-12-24', kind: 'ads', amount: 100_000 },
  ];
  const plan = payoutPlan({ today, chosen: null, days, charges, waiting: none, ready: true });

  it('haftalik jadval yechish haqidan aniqlanadi, tanlangani ustun', () => {
    expect(plan).toMatchObject({ schedule: 'week', source: 'fees' });
    expect(payoutPlan({ today, chosen: null, days, charges: [], waiting: none, ready: true })).toMatchObject({ schedule: 'half', source: 'default' });
    expect(payoutPlan({ today, chosen: 'month', days, charges, waiting: none, ready: true })).toMatchObject({ schedule: 'month', source: 'chosen' });
  });
  it("o'tgan to'lov haqning o'zidan aniq", () => {
    expect(plan.payouts.find((p) => p.due === '2026-12-21')).toMatchObject({ exact: true, fee: 86_000, net: 8_514_000 });
  });
  it("keyingi to'lovdan oxirgi to'lovdan beri yozilgan haqlar ayiriladi, undan keyingisidan emas", () => {
    expect(plan.payouts.find((p) => p.due === '2026-12-28')).toMatchObject({ sales: 4_000_000, units: 40, charges: { storage: 300_000, ads: 100_000, other: 0 }, fee: 36_000, net: 3_564_000, exact: false, open: false });
    expect(plan.payouts.find((p) => p.due === '2027-01-07')).toMatchObject({ sales: 2_000_000, charges: null, fee: 20_000, net: 1_980_000, open: true });
  });
  it("haqlar sotuvdan ko'p bo'lsa, manfiy to'lov chiqmaydi", () => {
    const p = payoutPlan({ today, chosen: 'week', days: [{ day: '2026-12-12', sum: 1000, units: 1 }], charges, waiting: none, ready: true }).payouts.find((x) => x.due === '2026-12-28')!;
    expect(p.net).toBe(0);
  });
  it("sotuv yo'q bo'lsa ham keyingi to'lov sanasi ko'rinadi", () => {
    const p = payoutPlan({ today, chosen: null, days: [], charges: [], waiting: none, ready: true }).payouts;
    expect(p[0]).toMatchObject({ due: '2027-01-07', net: 0 });
  });
});
