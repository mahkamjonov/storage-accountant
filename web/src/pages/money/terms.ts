// Mablag'lar atamalari: nomi, qatorning qisqa izohi va oynada ochiladigan to'liq ma'nosi. Hamma joyda shu nomlar.
import { tr } from '../../../../domain/i18n.ts';
import type { ChargeKind, OrderPlace, OrderState, OwnCategory, OwnEvery } from '../../../../domain/index.ts';
import type { IconName } from '../../components/Icon.tsx';

export type Part = 'cost' | 'commission' | 'logistics' | 'services' | 'own' | 'tax' | 'noCost' | 'net';
export type Term = Part | 'balance' | 'revenue' | 'ops' | 'yatt';

export const TERMS: Record<Term, { name: string; about: string; icon: IconName; hint?: string }> = {
  revenue: { name: tr`Tushum`, icon: 'sold', about: tr`Xaridorlar tanlangan davrda tovaringiz uchun to'lagan pul. Komissiya va boshqa xarajatlar hali ayrilmagan. Bekor qilingan va qaytgan buyurtmalar kirmaydi.` },
  cost: { name: tr`Tannarx`, icon: 'tag', hint: tr`Tovarni olgan narxingiz`, about: tr`Sotilgan tovarni o'zingizga necha pulga tushirganingiz. "Haqiqiy tannarx" sahifasida yozgan narxingizdan olinadi.` },
  commission: { name: tr`Uzum komissiyasi`, icon: 'percent', hint: tr`Uzum har sotuvdan oladi`, about: tr`Uzum har sotuvdan oladigan foiz.` },
  logistics: { name: tr`Logistika`, icon: 'truck', hint: tr`Xaridorga yetkazish`, about: tr`Tovarni xaridorga yetkazish haqi.` },
  services: { name: tr`Uzum xizmatlari`, icon: 'store', hint: tr`Saqlash, reklama, pul yechish`, about: tr`Saqlash, reklama va pul yechish haqi. Komissiya va logistika bunga kirmaydi.` },
  own: { name: tr`Mening xarajatlarim`, icon: 'coins', hint: tr`Ijara, qadoq, ish haqi`, about: tr`Uzum bilmaydigan xarajatlar: ijara, qadoq, ish haqi. Ularni o'zingiz yozasiz, sof foydadan ayriladi.` },
  tax: { name: tr`Soliq`, icon: 'sheet', about: tr`Tushumdan olinadigan soliq. Foizini "Haqiqiy tannarx" sahifasida tanlaysiz.` },
  noCost: { name: tr`Tannarxi yozilmagan`, icon: 'written_off', hint: tr`Foydaga qo'shilmagan`, about: tr`Bu tovarlarning tannarxi yozilmagan, shuning uchun ulardan qolgan pul foydaga qo'shilmagan. Tannarxini yozsangiz, foyda to'liq chiqadi.` },
  net: { name: tr`Sof foyda`, icon: 'chart', hint: tr`Hammasidan keyin qolgani`, about: tr`Tushumdan tannarx, Uzum haqlari, o'z xarajatlaringiz va soliq ayrilgandan keyin sizga qolgani.` },
  balance: { name: tr`Umumiy balans`, icon: 'wallet', about: tr`Uzumda turgan, hali hisob raqamingizga o'tmagan pulingiz. Uzum komissiyasi ayrilgan. Bugungi holat, tanlangan davrga bog'liq emas.` },
  ops: { name: tr`Operatsiyalar`, icon: 'sync', about: '' },
  yatt: { name: tr`YATT limiti`, icon: 'sheet', about: '' },
};

export const CHARGES: Record<ChargeKind, { name: string; about?: string }> = {
  returns: { name: tr`Qaytarishni saqlash`, about: tr`Olib ketilmagan qaytarish uchun, har kuni` },
  goods: { name: tr`Tovarni saqlash`, about: tr`Uzum omborida turgan tovar uchun` },
  stored: { name: tr`Pullik saqlash` },
  ads: { name: tr`Reklama`, about: tr`Uzumda buyurtmalarni ko'paytirish` },
  withdrawal: { name: tr`Pul yechish haqi`, about: tr`Har to'lovdan, hamma do'konga bitta` },
  other: { name: tr`Boshqa Uzum xizmatlari` },
};

export const PLACES: Record<OrderPlace, string> = { FBO: tr`Uzum omboridan`, FBS: tr`Omboringizdan, Uzum yetkazadi`, DBS: tr`O'zingiz yetkazasiz` };
export const STATES: Record<Exclude<OrderState, 'unknown'>, string> = { bought: tr`Sotib olindi`, way: tr`Yo'lda`, cancelled: tr`Bekor qilingan`, returned: tr`Qaytarishlar` };

export const CATEGORY: Record<OwnCategory, string> = { rent: tr`Ijara`, packing: tr`Qadoq`, salary: tr`Ish haqi`, ads: tr`Tashqi reklama`, other: tr`Boshqa` };
export const EVERY: Record<OwnEvery, string> = { month: tr`Har oy`, once: tr`Bir marta`, unit: tr`Har sotilgan donaga` };
