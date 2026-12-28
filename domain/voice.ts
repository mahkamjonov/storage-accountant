// Xaridorlar nima deyapti: oxirgi sharhlardan xulosa. Faqat sharhlarda bor so'zlar sanaladi, taxmin yo'q.
import { tr } from './i18n.ts';
import type { Rating } from './reviews.ts';

export interface RecentReview {
  id: number;
  rating: Rating;
  text: string;
  /** Xaridor "Kamchiliklari" deb alohida yozgani. */
  cons: string;
  /** ms */
  created: number | null;
  productId: number | null;
  product: string | null;
  image: string | null;
  answered: boolean;
}

export type TopicId = 'size' | 'broken' | 'photo' | 'quality' | 'color' | 'smell' | 'pack' | 'missing' | 'delivery' | 'price';

interface TopicRule {
  id: TopicId;
  /** "Xaridorlar ko'proq … norozi" */
  from: string;
  label: string;
  advice: string;
  re: RegExp;
}

// So'z boshi: \b kirill va o'zbek harflarida ishlamaydi.
const at = (words: string) => new RegExp(`(?<![\\p{L}'])(?:${words})`, 'u');

const TOPICS: TopicRule[] = [
  { id: 'size', from: tr`o'lchamidan`, label: tr`O'lchami`, advice: tr`Tovar sahifasiga aniq o'lchamlarni santimetrda yozing va o'lcham ko'rsatilgan rasm qo'ying.`, re: at("o'lcham|razmer|размер|ўлчам|kichkina|kichik|kichig|кичик|маленьк|мал[ао]? ?(?=$|[ .,!])|больш(?:ой|ая|ое|ие|еват)|узк|коротк|широк|qisqa|кичкина|tor(?=$|[ .,!])|kalta|uzun|длинн") },
  { id: 'broken', from: tr`siniq yoki nosoz kelganidan`, label: tr`Siniq yoki nosoz`, advice: tr`Shu tovar partiyasini tekshiring va qadog'ini mustahkamlang.`, re: at("sin(?:gan|iq|di|ib)|slom|слом|разбит|битый|битая|брак|brak|buzil|buzuq|ishlamay|ishlamad|не работает|не работают|nosoz|yaroqsiz|дефект|трещин|yoril|синган|синик|бузил|ишлама|порван|yirtil|yirtiq|дыр") },
  { id: 'photo', from: tr`rasmdagiga mos emasligidan`, label: tr`Rasmdagidek emas`, advice: tr`Rasm va tavsifni haqiqiy tovar bilan solishtirib, farqini to'g'rilang.`, re: at("rasmda(?:gi)?(?:dek|day)? (?:emas|boshqa)|rasmga (?:mos|o'xsha)|rasmdan boshqa|не как на (?:фото|картин)|не соответств|на фото друг|на картинке друг|расмдаги(?:дек)? эмас|mos emas|mos kelma|boshqa (?:tovar|narsa|mahsulot)|друго[йе] товар|не тот") },
  { id: 'color', from: tr`rangidan`, label: tr`Rangi`, advice: tr`Rangni kunduzgi yorug'likda suratga oling, tavsifda aniq nomini yozing.`, re: at("rang|цвет|ранг") },
  { id: 'smell', from: tr`hididan`, label: tr`Hidi`, advice: tr`Tovarni qadoqlashdan oldin shamollating va hidi ketishini tavsifda yozing.`, re: at("hid(?:i|li|lan)?(?=$|[^\\p{L}])|sassiq|запах|воня|вонь|ҳид|хид(?=и|л|$|[ .,!])") },
  { id: 'missing', from: tr`to'liq kelmaganidan`, label: tr`To'liq emas`, advice: tr`Qutidagi narsalar ro'yxatini tavsifga yozing va jo'natishdan oldin sanang.`, re: at("kam kel|yetishma|yetmay|to'liq emas|bittasi yo'q|не хват|недоста[её]т|не полож|не полн|неполн|кам кел|етишма") },
  { id: 'pack', from: tr`qadog'idan`, label: tr`Qadog'i`, advice: tr`Qadog'ini mustahkamlang: tovar g'ijimlanmay va ezilmay yetib borsin.`, re: at("qado[qg]|o'ram|упаков|мят|g'ijim|ezil|кадок|қадоқ|gijim") },
  { id: 'delivery', from: tr`yetkazishdan`, label: tr`Yetkazish`, advice: tr`Yetkazish Uzumning ishi. Tovar Uzum omborida bo'lsa, xaridorga tezroq boradi.`, re: at("yetkaz|kech kel|kechik|uzoq kut|доставк|опозд|задерж|долго|етказ|кеч кел") },
  { id: 'quality', from: tr`sifatidan`, label: tr`Sifati`, advice: tr`Bu sharhlarni ishlab chiqaruvchiga ko'rsating yoki tavsifda materialini aniq yozing.`, re: at("sifat|качеств|сифат|yupqa|тонк|юпка|одноразов|yomon(?=$|[^\\p{L}])|ёмон|плох|ужас|chidamsiz") },
  { id: 'price', from: tr`narxidan`, label: tr`Narxi`, advice: tr`Shu tovar narxini raqobatchilar bilan solishtiring («Haqiqiy tannarx»da sinab ko'ring).`, re: at("qimmat|дорог(?:о|ой|ая|ое)|киммат|қиммат|narxi baland") },
];

const PRAISE: { label: string; re: RegExp }[] = [
  { label: tr`sifati`, re: at("sifat|качеств|сифат") },
  { label: tr`ko'rinishi`, re: at("chiroyli|go'zal|красив|чиройли|стильн|did bilan") },
  { label: tr`rasmdagidek kelgani`, re: at("rasmda(?:gi)?(?:dek|day|gidek|gidey)|xuddi rasm|как на (?:фото|картин)|соответств|расмдаги") },
  { label: tr`tez yetib borgani`, re: at("tez (?:kel|yet)|быстр|тез кел|tezda") },
  { label: tr`narxi`, re: at("arzon|hamyonbop|недорог|дёшев|дешев|арзон|narxiga arzi") },
  { label: tr`qulayligi`, re: at("qulay|удобн|кулай|қулай") },
];

const clean = (s: string) => s.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/\s+/g, ' ').trim();
/** "Kamchiliklari: yo'q" — shikoyat emas. */
const NOTHING = /^(?:-|—|yo'q|йо?ў?қ?к?|нет|нету|не(?:т)? (?:заметил|нашел|нашла|обнаружил).*|hammasi (?:yaxshi|zo'r).*|всё? (?:хорошо|отлично|супер).*|kamchili(?:k|gi) yo'q|без (?:минусов|недостатков)|0)?[.!\s]*$/u;

export interface VoiceProduct {
  id: number;
  title: string;
  image: string | null;
  count: number;
  average: number;
  /** 1–3 baho qo'yganlar. */
  low: number;
  /** Shu past baholi sharhlar, eng yangisi birinchi. */
  reviews: RecentReview[];
}

export interface VoiceTopic {
  id: TopicId;
  label: string;
  from: string;
  advice: string;
  /** Eng yangisi birinchi. */
  reviews: RecentReview[];
  /** Shikoyatlarning yarmidan ko'pi bitta tovar haqida bo'lsa (kamida 2 ta). */
  product: { title: string; count: number } | null;
}

export interface Voice {
  count: number;
  average: number;
  /** Eng eski sharh vaqti (ms). */
  since: number | null;
  stars: Record<Rating, number>;
  /** Oxirgi 30 kun va undan oldingi o'rtacha; sharh kam bo'lsa null. */
  trend: { recent: number; before: number } | null;
  topics: VoiceTopic[];
  praise: { label: string; count: number }[];
  /** Bahosi haqiqatan past tovarlar: do'kon o'rtachasidan sal past bo'lgani yetmaydi. */
  drags: VoiceProduct[];
}

const TREND_DAYS = 30;
const TREND_MIN = 10;
const DRAG_MIN = 3;
/** Shundan past o'rtacha va kamida ikkita past baho — muammo. 4,9 yoki bitta tasodifiy 1 baho emas. */
const DRAG_BELOW = 4.3;
const DRAG_LOW = 2;
const lowCount = (rows: RecentReview[]) => rows.filter((r) => r.rating <= 3).length;
const mean = (rows: RecentReview[]) => rows.reduce((s, r) => s + r.rating, 0) / rows.length;

/** Sharhdagi norozilik matni: past bahoda hammasi, yuqori bahoda faqat "Kamchiliklari". */
function complaint(r: RecentReview): string {
  const cons = clean(r.cons);
  const real = NOTHING.test(cons) ? '' : cons;
  return r.rating <= 3 ? clean(r.text) : real;
}

export function reviewVoice(input: readonly RecentReview[], now = Date.now()): Voice | null {
  const rows = [...input].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  if (!rows.length) return null;

  const stars: Record<Rating, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of rows) stars[r.rating]++;

  const dated = rows.filter((r) => r.created !== null);
  const edge = now - TREND_DAYS * 86_400_000;
  const recent = dated.filter((r) => r.created! >= edge);
  const before = dated.filter((r) => r.created! < edge);

  const topics = TOPICS.map(({ re, ...t }): VoiceTopic => {
    const found = rows.filter((r) => re.test(complaint(r)));
    const by = new Map<number, RecentReview[]>();
    for (const r of found) if (r.productId !== null) by.set(r.productId, [...(by.get(r.productId) ?? []), r]);
    const top = [...by.values()].sort((a, b) => b.length - a.length)[0];
    return { ...t, reviews: found, product: top && top.length >= 2 && top.length * 2 > found.length ? { title: top[0]!.product ?? '', count: top.length } : null };
  })
    .filter((t) => t.reviews.length > 0)
    .sort((a, b) => b.reviews.length - a.reviews.length);

  const praise = PRAISE.map(({ label, re }) => ({ label, count: rows.filter((r) => r.rating >= 4 && re.test(clean(r.text)) && !re.test(complaint(r))).length }))
    .filter((p) => p.count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const products = new Map<number, RecentReview[]>();
  for (const r of rows) if (r.productId !== null) products.set(r.productId, [...(products.get(r.productId) ?? []), r]);
  const average = mean(rows);
  const drags = [...products]
    .filter(([, list]) => list.length >= DRAG_MIN && mean(list) < DRAG_BELOW && lowCount(list) >= DRAG_LOW)
    .map(([id, list]) => ({ id, title: list[0]!.product ?? '', image: list[0]!.image, count: list.length, average: mean(list), low: lowCount(list), reviews: list.filter((r) => r.rating <= 3) }))
    .sort((a, b) => b.low - a.low || a.average - b.average)
    .slice(0, 3);

  return {
    count: rows.length,
    average,
    since: dated.at(-1)?.created ?? null,
    stars,
    trend: recent.length >= TREND_MIN && before.length >= TREND_MIN ? { recent: mean(recent), before: mean(before) } : null,
    topics,
    praise,
    drags,
  };
}

/** Bosh xulosa: bitta gap. */
export function voiceHeadline(v: Voice): string {
  const [first] = v.topics;
  if (first && first.reviews.length >= 2) return tr`Xaridorlar ko'proq ${first.from} norozi`;
  const good = v.stars[5] + v.stars[4];
  if (good === v.count) return tr`Yomon baho yo'q`;
  return tr`${v.count} ta sharhdan ${good} tasi 4 yoki 5 baho`;
}

/** Sharh matnida shu mavzuga sabab bo'lgan so'zlar (butun so'z qilib): sahifada belgilab ko'rsatiladi. */
export function topicParts(id: TopicId, text: string): { text: string; hit: boolean }[] {
  const plain = text.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/\s/g, ' ');
  if (plain.length !== text.length) return [{ text, hit: false }];
  const re = new RegExp(TOPICS.find((t) => t.id === id)!.re.source, 'gu');
  const parts: { text: string; hit: boolean }[] = [];
  let from = 0;
  for (const m of plain.matchAll(re)) {
    if (m.index < from) continue;
    let end = m.index + m[0].length;
    if (/[\p{L}']$/u.test(m[0])) while (end < plain.length && /[\p{L}']/u.test(plain[end]!)) end++;
    else end = m.index + m[0].trimEnd().length;
    if (m.index > from) parts.push({ text: text.slice(from, m.index), hit: false });
    parts.push({ text: text.slice(m.index, end), hit: true });
    from = end;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}
