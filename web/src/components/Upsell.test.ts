import { describe, expect, it } from 'vitest';
import { DEFAULT_PACKAGES as P, type Tariff } from '../../../domain/index.ts';
import { offerOf } from './Upsell.tsx';

const now = Date.parse('2026-12-30T07:00:00Z'), day = 86_400_000;
const start: Tariff = { id: 'start', none: false, trial: false, until: null, slots: 0, next: null, exempt: false, vip: null, everything: false, everythingUntil: null, shops: 1, staff: 0, promos: false, lost: false, trialOk: false, refund: null, credit: 0, slotPrice: 25_000 };
const of = (patch: Partial<Tariff>, { lost = 0, admin = false, p = P } = {}) => offerOf({ tariff: { ...start, ...patch }, admin }, p, lost, now);

describe('yon paneldagi taklif', () => {
  it("sinov qolgan bo'lsa bepul sinash; oylik taymslotlar sinovga kirmaydi, shuning uchun aytilmaydi", () => {
    expect(of({ trialOk: true })!.go).toBe('7 kun bepul sinash');
    expect(of({ trialOk: true })!.lines.join()).not.toContain('taymslot');
  });
  it("sinov ishlatilgan bo'lsa kunlik narx: haqiqiy narxdan, kam qilib ko'rsatilmaydi", () => {
    expect(of({})!.title.replace(/\s/g, ' ')).toBe("Kuniga 5 000 so'mga yordamchi");
    expect(of({})!.note.replace(/\s/g, ' ')).toBe("Oyiga 149 000 so'm");
  });
  it('sinovda necha kun qolgani; obuna tugashiga 5 kun qolganda uzaytirish', () => {
    expect(of({ id: 'pro', trial: true, until: now + 4 * day })!.note).toBe('Sinov tugashiga 4 kun qoldi');
    expect(of({ id: 'biznes', until: now + 4 * day })!.go).toBe('Biznesni uzaytirish');
    expect(of({ id: 'biznes', until: now + 9 * day })).toBeNull();
  });
  it("«Pro»da topilmagan tovar soni, bo'lmasa Biznesning farqi", () => {
    expect(of({ id: 'pro', until: now + 20 * day }, { lost: 14 })!.title).toBe('14 dona tovaringiz topilmadi');
    expect(of({ id: 'pro', until: now + 20 * day })!.lines).toEqual(["Yo'qolgan tovarlarga ariza", 'Har oy 10 ta taymslot ichida', "10 tagacha do'kon birga"]);
  });
  it("obuna ololmaydigan yoki keyingisini olgan odamga chiqmaydi, admin yangi sotuvchinikini ko'radi", () => {
    expect(of({ everything: true })).toBeNull();
    expect(of({ exempt: true })).toBeNull();
    expect(of({ next: { id: 'pro', from: now, until: now + day } })).toBeNull();
    expect(of({ exempt: true }, { admin: true })!.go).toBe('7 kun bepul sinash');
    expect(offerOf({ tariff: null, admin: true }, P, 0, now)).toBeNull();
  });
  it("admin paketdan olib tashlagan imkoniyat va'da qilinmaydi", () => {
    const p = structuredClone(P);
    Object.assign(p.plans.pro, { replies: false, promos: false });
    expect(of({ trialOk: true }, { p })!.lines).toEqual(["3 tagacha do'kon birga"]);
  });
});
