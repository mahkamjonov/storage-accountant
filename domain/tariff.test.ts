import { describe, expect, it } from 'vitest';
import { DEFAULT_PACKAGES as P, openShops, packageErrors, readPackages, tariffPrice, TERM_MONTHS, type Packages } from './tariff.ts';

describe('obunalar', () => {
  it("narxlar bot hisobidagi bilan bir xil (timeslot_bot/plans.py price_of)", () => {
    expect(TERM_MONTHS.map((m) => tariffPrice(P, 'pro', m))).toEqual([149_000, 402_300, 1_430_400]);
    expect(TERM_MONTHS.map((m) => tariffPrice(P, 'biznes', m))).toEqual([299_000, 807_300, 2_870_400]);
  });

  it("ochiq do'konlar: tanlangani oldin, chegaradan oshmaydi, begonasi kirmaydi", () => {
    expect(openShops([7, 8, 9], [9, 55], 2)).toEqual([9, 7]);
    expect(openShops([7, 8, 9], [], 1)).toEqual([7]);
    expect(openShops([7, 8], [8], null)).toEqual([7, 8]);
  });

  it("admin yozgan paketlar bot qoidalari bilan tekshiriladi", () => {
    const pro = (part: Partial<Packages['plans']['pro']>): Packages => ({ ...P, plans: { ...P.plans, pro: { ...P.plans.pro, ...part } } });
    expect(packageErrors(P)).toEqual({});
    expect(Object.keys(packageErrors(pro({ price: 299_000 })))).toEqual(['biznes.price']);
    expect(Object.keys(packageErrors(pro({ price: 0 })))).toEqual(['pro.price']);
    expect(Object.keys(packageErrors(pro({ shops: NaN })))).toEqual(['pro.shops']);
    expect(Object.keys(packageErrors(pro({ slotPrice: 26_000 })))).toEqual(['pro.slotPrice']);
    expect(Object.keys(packageErrors({ ...P, off: { 3: 91, 12: 0 }, refundDays: 91 }))).toEqual(['off.3', 'refundDays']);
    // Start bepul yoki pullik bo'ladi, lekin Pro'dan arzon; sinovni har paketda alohida o'chirsa bo'ladi.
    const start = (part: Partial<Packages['plans']['start']>): Packages => ({ ...P, plans: { ...P.plans, start: { ...P.plans.start, ...part } } });
    expect(packageErrors(start({ price: 49_000, slots: 2, trialDays: 3, replies: true, closed: ['narx'] }))).toEqual({});
    expect(Object.keys(packageErrors(start({ price: 500 })))).toEqual(['start.price']);
    expect(Object.keys(packageErrors(start({ price: 149_000 })))).toEqual(['pro.price']);
    expect(Object.keys(packageErrors(pro({ trialDays: 91 })))).toEqual(['pro.trialDays']);
    expect(packageErrors(pro({ trialDays: 0 }))).toEqual({});
    expect(tariffPrice({ ...P, off: { 3: 0, 12: 0 } }, 'pro', 3)).toBe(447_000);
  });

  it("shakli buzuq paket o'qilmaydi, ortiqcha maydon tashlanadi", () => {
    expect(readPackages({ ...P, boshqa: 1 })).toEqual(P);
    for (const bad of [null, {}, 'x', { ...P, plans: { start: P.plans.start } }, { ...P, off: null }, { ...P, plans: { ...P.plans, pro: { ...P.plans.pro, lost: 'ha' } } }, { ...P, plans: { ...P.plans, pro: { ...P.plans.pro, closed: ['ombor'] } } }]) expect(readPackages(bad)).toBeNull();
  });
});
