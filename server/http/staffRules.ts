// Xodim qaysi so'rovni yubora oladi. Ro'yxatda yo'q so'rov xodimga yopiq: yangi yo'l qo'shilsa, avval shu yerda ochiladi.
import type { ProductWithStock, StaffSection } from '../../domain/index.ts';

type Rule = [methods: string, path: RegExp, sections: StaffSection[] | 'any'];

const RULES: Rule[] = [
  ['GET', /^\/shops$/, 'any'],
  ['GET', /^\/products$/, 'any'],
  ['GET', /^\/settings\/tax$/, 'any'],
  ['GET', /^\/uzum\/status$/, 'any'],
  ['POST', /^\/uzum\/sync$/, 'any'],
  // Taklif va kontaktlar xodimning o'z nomidan; kontaktni kim o'zgartirishini bot hal qiladi.
  ['GET PUT', /^\/contacts$/, 'any'],
  ['POST', /^\/suggestions$/, 'any'],
  ['GET', /^\/products\/[^/]+$/, ['ombor', 'narx']],
  ['GET', /^\/overview$/, ['ombor']],
  ['GET POST', /^\/movements(\/.*)?$/, ['ombor']],
  ['PUT', /^\/settings\/tax$/, ['narx']],
  ['PUT', /^\/uzum\/prices$/, ['narx']],
  ['POST', /^\/variants\/prices$/, ['narx', 'taminot']],
  ['GET POST PUT DELETE', /^\/supply(\/.*)?$/, ['taminot']],
  ['GET POST PUT', /^\/lost(\/.*)?$/, ['yoqolgan']],
  ['GET PUT', /^\/settings\/requisites$/, ['yoqolgan']],
  ['GET POST', /^\/reports\/.+$/, ['hisobotlar']],
  // To'lov jadvalini (PUT /reports/payouts) va o'z xarajatlarini (PUT /reports/own-expenses) faqat egasi o'zgartiradi: yuqoridagi qoidada PUT yo'q.
  // Yoqish va o'chirish (/reviews/switch) faqat egasida: pul yechiladi.
  ['GET', /^\/reviews(\/[^/]+\/(waiting|recent))?$/, ['sharhlar']],
  ['PUT', /^\/reviews$/, ['sharhlar']],
  ['POST', /^\/reviews\/[^/]+\/reply$/, ['sharhlar']],
];

export function staffMay(sections: readonly StaffSection[], method: string, path: string): boolean {
  return RULES.some(([methods, re, need]) => methods.split(' ').includes(method === 'HEAD' ? 'GET' : method) && re.test(path) && (need === 'any' || need.some((s) => sections.includes(s))));
}

/** Tannarx ko'rinmaydigan xodimga beriladigan kartochka. */
export function hideCost(p: ProductWithStock): ProductWithStock {
  return { ...p, variants: p.variants.map((v) => ({ ...v, costPrice: null, pricing: { ...v.pricing, cost: null, costSource: null } })) };
}
