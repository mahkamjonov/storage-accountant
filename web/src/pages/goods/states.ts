// Tovarlar tahlilidagi so'zlar: tovar holatlari, foyda o'zgarishi sabablari va qaytish sabablari. Hamma joyda shu nomlar.
import { tr } from '../../../../domain/i18n.ts';
import { RETURN_CAUSES, type ChangeId, type GoodState, type ReturnCause } from '../../../../domain/index.ts';
import type { IconName } from '../../components/Icon.tsx';

export type Group = 'all' | Exclude<GoodState, 'fine'>;

/** `part` — belgi rangi (tokens.css, --color-part-*). `to` — nima qilsa bo'lishi. */
export const STATES: Record<GoodState | 'all', { name: string; title: string; about: string; icon: IconName; part: string; to?: { label: string; path: string } }> = {
  all: { name: tr`Hamma tovarlar`, title: tr`Qaysi tovar qancha foyda berdi`, about: tr`Oxirgi 30 kun. Pullik saqlash va reklama xarajati ayrilmagan.`, icon: 'chart', part: 'revenue' },
  out: { name: tr`Tugagan va tugayotgan`, title: tr`Uzumda tugagan va tugayotgan tovarlar`, about: tr`Bu tovarlar foyda beryapti, lekin ayrim SKU'lari tugagan yoki qoldig'i 2 haftaga yetmaydi. Uzumga ko'proq olib boring.`, icon: 'truck', part: 'net', to: { label: tr`Nakladnoy yaratish`, path: '/taminot/yangi' } },
  low: { name: tr`Foydasi kam`, title: tr`Foydasi kam tovarlar`, about: tr`Har 100 so'm savdodan sizga 5 so'm ham qolmayapti. Narxini ko'tarishni o'ylab ko'ring.`, icon: 'tag', part: 'commission', to: { label: tr`Narxini o'zgartirish`, path: '/narx' } },
  slow: { name: tr`Sekin sotilayotgan`, title: tr`Sekin sotilayotgan tovarlar`, about: tr`30 kunda sotilmagan yoki qoldig'i 2 oydan ko'pga yetadi. Ularga ketgan pulingiz qaytmay turibdi: aksiyaga qo'shing yoki Uzumdan olib keting.`, icon: 'clock', part: 'logistics', to: { label: tr`Aksiyaga qo'shish`, path: '/aksiyalar' } },
  returns: { name: tr`Ko'p qaytarilgan`, title: tr`Ko'p qaytarilgan tovarlar`, about: tr`Xaridor olgan har 5 donadan bittasidan ko'pi qaytgan. Sababini sharhlardan bilish mumkin.`, icon: 'returned', part: 'services', to: { label: tr`Sharhlarni o'qish`, path: '/sharhlar?bolim=norozi' } },
  cost: { name: tr`Tannarxi aniq emas`, title: tr`Tannarxi aniq bo'lmagan tovarlar`, about: tr`Tannarxi yozilmagan yoki Uzumdan olingan va xatoga o'xshaydi. O'zingiz yozsangiz, foydasi aniq chiqadi.`, icon: 'edit', part: 'own', to: { label: tr`Tannarxini yozish`, path: '/narx' } },
  fine: { name: tr`Yaxshi, qoldig'i yetarli`, title: tr`Yaxshi, qoldig'i yetarli`, about: tr`Foyda beryapti, qoldig'i ham yetarli.`, icon: 'check', part: 'net' },
};

/** Sabab nomi: birinchisi foyda ko'paysa, ikkinchisi kamaysa. */
export const CHANGES: Record<ChangeId, [string, string]> = {
  units: [tr`Ko'proq sotildi`, tr`Kamroq sotildi`],
  price: [tr`O'rtacha sotuv narxi oshdi`, tr`O'rtacha sotuv narxi tushdi`],
  fees: [tr`Komissiya va logistika kamaydi`, tr`Komissiya va logistika oshdi`],
  cost: [tr`Tannarx kamaydi`, tr`Tannarx oshdi`],
  storage: [tr`Pullik saqlash xarajati kamaydi`, tr`Pullik saqlash xarajati oshdi`],
  ads: [tr`Reklama xarajati kamaydi`, tr`Reklama xarajati oshdi`],
  withdrawal: [tr`Pul yechish haqi kamaydi`, tr`Pul yechish haqi oshdi`],
  other: [tr`Boshqa Uzum xizmatlari kamaydi`, tr`Boshqa Uzum xizmatlari oshdi`],
  outside: [tr`Uzumdan tashqari sotuvdan foyda oshdi`, tr`Uzumdan tashqari sotuvdan foyda kamaydi`],
  own: [tr`O'z xarajatlaringiz kamaydi`, tr`O'z xarajatlaringiz oshdi`],
};

export const CAUSE: Record<ReturnCause, { label: string; tip: string }> = {
  size: { label: tr`O'lchami to'g'ri kelmadi`, tip: tr`Kartochkadagi o'lchamlar jadvalini tovarning o'zi bilan solishtiring.` },
  quality: { label: tr`Sifati yoqmadi`, tip: tr`Shu tovarlarning sharhlarini o'qing: aynan nima yoqmagani yozilgan bo'lishi mumkin.` },
  photo: { label: tr`Rasmdagiga o'xshamadi`, tip: tr`Kartochkadagi rasm va tavsifni tovarning o'zi bilan solishtiring.` },
  wrong: { label: tr`Boshqa tovar kelgan`, tip: tr`Yorliqlar to'g'ri SKU'ga yopishtirilganini tekshiring.` },
  defect: { label: tr`Nuqsoni bor`, tip: tr`Jo'natishdan oldin tovarni ko'zdan kechiring.` },
  missing: { label: tr`Buyurtmada tovar chiqmagan`, tip: tr`Xaridor qutida tovarni topmagan. O'zingiz qadoqlagan bo'lsangiz, qadoqlashni tekshiring.` },
  other: { label: tr`Boshqa sabab`, tip: tr`Sababini Uzum kabinetidagi buyurtmada ko'ring.` },
  none: { label: tr`Sababini aytmagan`, tip: tr`Shu tovarlarning sharhlarini o'qing: sababi o'sha yerda yozilgan bo'lishi mumkin.` },
};

/** Ko'p uchragani tepada; sababi aytilmagani doim oxirida: undan xulosa chiqmaydi. */
export function causeRows(causes: Partial<Record<ReturnCause, number>>): { id: ReturnCause; n: number }[] {
  return RETURN_CAUSES.map((id) => ({ id, n: causes[id] ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => Number(a.id === 'none') - Number(b.id === 'none') || b.n - a.n);
}
