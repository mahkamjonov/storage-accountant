import { describe, expect, it } from 'vitest';
import { DEFAULT_PACKAGES as P, type Tariff } from '../../../domain/index.ts';
import { offerOf } from './Upsell.tsx';

const now = Date.parse('2026-12-30T07:00:00Z'), day = 86_400_000;
const start: Tariff = { id: 'start', none: false, trial: false, until: null, slots: 0, next: null, exempt: false, vip: null, everything: false, everythingUntil: null, shops: 1, staff: 0, promos: false, lost: false, trialOk: false, refund: null, credit: 0, slotPrice: 25_000 };
const of = (patch: Partial<Tariff>, { lost = 0, admin = false, p = P } = {}) => offerOf({ tariff: { ...start, ...patch }, admin }, p, lost, now);

describe('yon paneldagi taklif', () => {
  const text = (s: string) => s.replace(/\s/g, ' ');
  it("sinov qolgan bo'lsa bepul sinash, sinov ishlatilgan bo'lsa haqiqiy oylik narx", () => {
    expect(of({ trialOk: true })).toEqual({ plan: 'pro', say: 'Sharhlarga siz emas, biz javob yozamiz', go: '7 kun bepul sinash' });
    expect(text(of({})!.say)).toBe("Sharhlarga biz javob yozamiz. Oyiga 149 000 so'm");
  });
  it('sinovda necha kun qolgani; obuna tugashiga 5 kun qolganda uzaytirish', () => {
    expect(of({ id: 'pro', trial: true, until: now + 4 * day })).toEqual({ plan: 'pro', say: "Avtojavob to'xtab qolmasin. Sinov tugashiga 4 kun qoldi", go: "Pro'ni olib qolish" });
    expect(of({ id: 'biznes', trial: true, until: now + 4 * day })!.go).toBe('Biznesni olib qolish');
    expect(of({ id: 'biznes', until: now + 4 * day })!.go).toBe('Obunani uzaytirish');
    expect(of({ id: 'biznes', until: now + 9 * day })).toBeNull();
  });
  it("«Pro»da topilmagan tovar soni, bo'lmasa Biznesda nechta do'kon sig'ishi", () => {
    expect(of({ id: 'pro', until: now + 20 * day }, { lost: 14 })).toEqual({ plan: 'biznes', say: '14 dona tovaringiz topilmadi. Uzumga arizasini tayyorlaymiz', go: "Biznesga o'tish" });
    expect(of({ id: 'pro', until: now + 20 * day })!.say).toBe("10 tagacha do'koningiz bitta obunada ishlaydi");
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
    Object.assign(p.plans.pro, { replies: false });
    expect(of({ trialOk: true }, { p })!.say).toContain('aksiyaga');
    Object.assign(p.plans.pro, { promos: false });
    expect(of({ trialOk: true }, { p })!.say).toBe("3 tagacha do'koningiz bitta obunada ishlaydi");
    expect(of({}, { p })!.say).not.toContain('Sharhlarga');
  });
});
