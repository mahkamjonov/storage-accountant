// "Yo'qolgan tovarlar" sahifasining hisob-kitobi (sof funksiyalar). Balans va kompensatsiya qoidasi — domain/lost.ts.
import { lostFrom, type LostClaim, type LostScheme, type LostSku, type LostState } from '../../../../domain/index.ts';

/** Ekrandagi SKU: tanlangan davrga tushgan donalar. `full` — butun davr bo'yicha belgilar va son (saqlashda shu yoziladi). */
export interface LostView extends LostSku {
  full: LostClaim & { lost: number };
}

/**
 * Bitta sxema (FBO yoki FBS) va davr. Donalar vaqt bo'yicha turadi: avval hal bo'lgani, keyin da'vo yuborilgani, oxirida ochig'i —
 * shuning uchun hal bo'lgan eski tovar yangi davrda qayta chiqmaydi.
 */
export function viewOf(skus: LostSku[], scheme: LostScheme, from: string | null): LostView[] {
  return skus
    .filter((s) => s.scheme === scheme)
    .map((s) => {
      const lost = lostFrom(s.since, from);
      const open = Math.min(lost, s.lost - s.claim.sent - s.claim.done);
      const sent = Math.min(lost - open, s.claim.sent);
      return { ...s, lost, claim: { sent, done: lost - open - sent }, full: { ...s.claim, lost: s.lost } };
    })
    .filter((s) => s.lost > 0);
}

/** Bugundan `months` oy oldingi kun. */
export function monthsAgo(today: string, months: number): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Shu holatdagi dona. */
export const unitsIn = (s: LostSku, state: LostState) => (state === 'open' ? s.lost - s.claim.sent - s.claim.done : s.claim[state]);

export interface LostSum {
  units: number;
  skus: number;
  /** Taxminiy kompensatsiya, so'm. */
  money: number;
  /** Narxi noma'lum dona — summaga kirmagan. */
  unpriced: number;
}

export function sumOf(skus: LostSku[], state: LostState): LostSum {
  const t: LostSum = { units: 0, skus: 0, money: 0, unpriced: 0 };
  for (const s of skus) {
    const n = unitsIn(s, state);
    if (n <= 0) continue;
    t.units += n;
    t.skus += 1;
    if (s.price) t.money += n * s.price.unit;
    else t.unpriced += n;
  }
  return t;
}

export interface LostProduct {
  key: string;
  shopId: string;
  name: string;
  image: string | null;
  skus: LostView[];
  sum: LostSum;
}

/** Shu holatdagi tovarlar kartochka bo'yicha; ko'p pullisi tepada. */
export function productsIn(skus: LostView[], state: LostState): LostProduct[] {
  const groups = new Map<string, LostView[]>();
  for (const s of skus) {
    if (unitsIn(s, state) <= 0) continue;
    const key = `${s.shopId}:${s.uzumProductId}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups]
    .map(([key, list]) => ({
      key,
      shopId: list[0]!.shopId,
      name: list[0]!.productName,
      image: list.find((s) => s.image)?.image ?? null,
      skus: list.sort((a, b) => unitsIn(b, state) - unitsIn(a, state)),
      sum: sumOf(list, state),
    }))
    .sort((a, b) => b.sum.money - a.sum.money || b.sum.units - a.sum.units);
}

export function balanceOf(skus: LostSku[]) {
  const t = { accepted: 0, sold: 0, way: 0, back: 0, active: 0, lost: 0 };
  for (const s of skus) {
    t.accepted += s.accepted;
    t.sold += s.sold;
    t.way += s.way + s.mixed;
    t.back += s.returned + s.defected;
    t.active += s.active;
    t.lost += s.lost;
  }
  return t;
}

export interface ClaimMark {
  skuId: number;
  scheme: LostScheme;
  sent: number;
  done: number;
}

export const markOf = (s: LostSku): ClaimMark => ({ skuId: s.skuId, scheme: s.scheme, sent: s.claim.sent, done: s.claim.done });
/** Butun davr bo'yicha belgisi. */
export const fullMark = (s: LostView): ClaimMark => ({ skuId: s.skuId, scheme: s.scheme, sent: s.full.sent, done: s.full.done });

/** Donalarni bir holatdan boshqasiga o'tkazish. */
export function move(skus: LostView[], from: LostState, to: LostState): ClaimMark[] {
  return skus
    .filter((s) => unitsIn(s, from) > 0)
    .map((s) => {
      const n = unitsIn(s, from);
      const m = fullMark(s);
      if (from !== 'open') m[from] -= n;
      if (to !== 'open') m[to] += n;
      return m;
    });
}

// ---------- Oldingi da'volar ----------

/** Shu kungacha yo'qolgan bo'lishi mumkin bo'lgan hamma dona hal bo'lgan deb belgilanadi (xato faqat kamroq so'rash tomonga). */
export function settleUntil(skus: LostSku[], day: string): ClaimMark[] {
  return skus.flatMap((s) => {
    const done = Math.max(s.claim.done, s.since.reduce((n, [d, k]) => (d <= day ? n + k : n), 0));
    return done === s.claim.done ? [] : [{ ...markOf(s), done, sent: Math.min(s.claim.sent, s.lost - done) }];
  });
}

export interface OldClaimRow {
  barcode: string;
  quantity: number;
}

/** Eski da'vo faylidagi qatorlar: shtrix-kod bo'yicha topiladi. Ortiqcha yozilgani yo'qolgan sondan oshmaydi. */
export function settleRows(skus: LostSku[], rows: OldClaimRow[]): { marks: ClaimMark[]; units: number; unknown: number; over: number } {
  const want = new Map<string, number>();
  for (const r of rows) want.set(r.barcode, (want.get(r.barcode) ?? 0) + r.quantity);
  const marks: ClaimMark[] = [];
  let units = 0;
  let unknown = 0;
  let over = 0;
  for (const [barcode, quantity] of want) {
    const found = skus.filter((s) => s.barcode === barcode);
    if (found.length === 0) {
      unknown += 1;
      continue;
    }
    let left = quantity;
    for (const s of found) {
      const n = Math.min(left, s.lost - s.claim.done);
      if (n <= 0) continue;
      const done = s.claim.done + n;
      marks.push({ ...markOf(s), done, sent: Math.min(Math.max(0, s.claim.sent - n), s.lost - done) });
      left -= n;
      units += n;
    }
    over += left;
  }
  return { marks, units, unknown, over };
}
