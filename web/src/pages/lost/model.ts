// "Yo'qolgan tovarlar" sahifasining hisob-kitobi (sof funksiyalar). Balans va kompensatsiya qoidasi — domain/lost.ts.
import type { LostSku, LostState } from '../../../../domain/index.ts';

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
  skus: LostSku[];
  sum: LostSum;
}

/** Shu holatdagi tovarlar kartochka bo'yicha; ko'p pullisi tepada. */
export function productsIn(skus: LostSku[], state: LostState): LostProduct[] {
  const groups = new Map<string, LostSku[]>();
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
  const t = { accepted: 0, sold: 0, back: 0, active: 0, lost: 0 };
  for (const s of skus) {
    t.accepted += s.accepted;
    t.sold += s.sold + s.way;
    t.back += s.returned + s.defected;
    t.active += s.active;
    t.lost += s.lost;
  }
  return t;
}

export interface ClaimMark {
  skuId: number;
  sent: number;
  done: number;
}

export const markOf = (s: LostSku): ClaimMark => ({ skuId: s.skuId, ...s.claim });

/** Donalarni bir holatdan boshqasiga o'tkazish. */
export function move(skus: LostSku[], from: LostState, to: LostState): ClaimMark[] {
  return skus
    .filter((s) => unitsIn(s, from) > 0)
    .map((s) => {
      const n = unitsIn(s, from);
      const m = markOf(s);
      if (from !== 'open') m[from] -= n;
      if (to !== 'open') m[to] += n;
      return m;
    });
}
