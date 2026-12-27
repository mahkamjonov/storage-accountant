import { describe, expect, it } from 'vitest';
import { reviewVoice, topicParts, voiceHeadline, type RecentReview, type TopicId } from './voice.ts';

const NOW = Date.UTC(2026, 11, 24);
let id = 0;
const review = (rating: number, text = '', more: Partial<RecentReview> = {}): RecentReview =>
  ({ id: ++id, rating, text, cons: '', created: NOW - id * 3_600_000, productId: 1, product: 'Parda', image: null, answered: false, ...more }) as RecentReview;
const topicsOf = (r: RecentReview): TopicId[] => (reviewVoice([r], NOW)?.topics ?? []).map((t) => t.id);

describe('reviewVoice', () => {
  it("sharh bo'lmasa xulosa ham yo'q", () => expect(reviewVoice([], NOW)).toBeNull());

  it.each([
    ["O‘lchami to‘g‘ri kelmadi", 'size'],
    ['Размер маломерит', 'size'],
    ['Кичкина экан', 'size'],
    ['Singan keldi', 'broken'],
    ['Пришёл сломанный', 'broken'],
    ['Boshqa rang kelibdi', 'color'],
    ['не как на фото', 'photo'],
    ['Hidi yomon', 'smell'],
    ['Сильный запах', 'smell'],
    ['Упаковка помята', 'pack'],
    ['Bittasi kam keldi', 'missing'],
    ['Долго шла доставка', 'delivery'],
    ['Sifatsiz', 'quality'],
    ['Juda qimmat', 'price'],
  ] as const)('«%s» → %s', (text, topic) => expect(topicsOf(review(2, text))).toContain(topic));

  it.each(['Katta rahmat', 'Qarang, qaytaring', 'Bizga yuboring', 'Hidoyat', ''])("«%s» — mavzu topilmaydi", (text) => expect(topicsOf(review(2, text))).toEqual([]));

  it("yaxshi bahodagi maqtov shikoyat emas, 'Kamchiliklari' esa shikoyat", () => {
    expect(topicsOf(review(5, "Sifati zo'r, rangi chiroyli"))).toEqual([]);
    expect(topicsOf(review(5, "Zo'r sifatsiz qadoq", { cons: 'Qadoq ezilgan' }))).toEqual(['pack']);
    expect(topicsOf(review(4, 'Yaxshi', { cons: "Yo‘q" }))).toEqual([]);
    expect(topicsOf(review(5, 'Супер', { cons: 'Нет' }))).toEqual([]);
  });

  it("bosh sabab, tovar va o'rtacha", () => {
    const v = reviewVoice([review(1, 'kichik'), review(2, 'размер не тот'), review(2, 'singan', { productId: 2, product: 'Chiroq' }), ...Array.from({ length: 7 }, () => review(5, 'Sifati yaxshi', { productId: 2 }))], NOW)!;
    expect(v.topics[0]).toMatchObject({ id: 'size', product: { title: 'Parda', count: 2 } });
    expect(v.average).toBe(4);
    expect(v.stars).toEqual({ 5: 7, 4: 0, 3: 0, 2: 2, 1: 1 });
    expect(v.praise).toEqual([{ label: 'sifati', count: 7 }]);
    expect(v.drags).toEqual([]); // Parda'da faqat 2 sharh: xulosa qilishga kam
    expect(voiceHeadline(v)).toBe("Xaridorlar ko'proq o'lchamidan norozi");
  });

  it("sababchi so'z butunligicha belgilanadi, matn o'zgarmaydi", () => {
    const text = 'Rangi yaxshi, lekin O‘lchamlari kichkina. Размеры не те';
    const parts = topicParts('size', text);
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(['O‘lchamlari', 'kichkina', 'Размеры']);
    expect(parts.map((p) => p.text).join('')).toBe(text);
  });

  it('bahoni pastga tortayotgan tovar', () => {
    const v = reviewVoice([review(1), review(3), review(5), ...Array.from({ length: 9 }, () => review(5, '', { productId: 2 }))], NOW)!;
    expect(v.drags).toMatchObject([{ id: 1, count: 3, average: 3, low: 2 }]);
    expect(v.drags[0]!.reviews.map((r) => r.rating)).toEqual([1, 3]);
    expect(voiceHeadline(v)).toBe('12 ta sharhdan 10 tasi 4 yoki 5 baho');
  });

  it("yaxshi tovar do'kon o'rtachasidan sal past bo'lsa ham muammo emas", () => {
    const good = (productId: number, n: number, low: number) => [...Array.from({ length: n - low }, () => review(5, '', { productId })), ...Array.from({ length: low }, () => review(1, '', { productId }))];
    // 73 ta sharhda 4,9; 10 ta sharhda 4,6 (bitta past baho): ikkalasi ham ro'yxatga kirmaydi.
    expect(reviewVoice([...good(1, 73, 2), ...good(2, 10, 1), ...good(3, 40, 0)], NOW)!.drags).toEqual([]);
    expect(reviewVoice([...good(1, 73, 2), ...good(2, 10, 2)], NOW)!.drags).toMatchObject([{ id: 2, count: 10, low: 2 }]);
  });

  it("o'zgarish faqat ikkala davrda sharh yetarli bo'lsa", () => {
    const old = Array.from({ length: 10 }, () => review(4, '', { created: NOW - 60 * 86_400_000 }));
    const fresh = Array.from({ length: 10 }, () => review(5, '', { created: NOW - 86_400_000 }));
    expect(reviewVoice([...old, ...fresh], NOW)!.trend).toEqual({ recent: 5, before: 4 });
    expect(reviewVoice([...old, ...fresh.slice(1)], NOW)!.trend).toBeNull();
    expect(voiceHeadline(reviewVoice(fresh, NOW)!)).toBe("Yomon baho yo'q");
  });
});
