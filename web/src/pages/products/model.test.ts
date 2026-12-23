import { describe, expect, it } from 'vitest';
import type { RecentSales, VariantWithStock } from '../../../../domain/index.ts';
import { groupsFor, inGroup, lossStatus, metricsOf, moneyTotals, sortBy, statusOf } from './model.ts';

function sku(x: { own?: number; sale?: number; transit?: number; sold?: number; cost?: number | null; price?: number | null; low?: boolean; recent?: RecentSales | null; reported?: number | null }): VariantWithStock {
  const { own = 0, sale = 0, transit = 0, sold = 0, cost = null, price = null, low = false, recent = null, reported = null } = x;
  const uzum = sale + transit;
  return {
    archived: false,
    low,
    uzumReported: reported,
    transit,
    stock: { own, uzum, total: own + uzum },
    forecast: { sold, days: 30, perDay: sold / 30 },
    pricing: { cost, price, priceSource: null, commission: 20, logistics: 10, logisticsFrom: 'recent', recent },
  } as unknown as VariantWithStock;
}

describe('Ombor sahifasi: holat va guruhlar', () => {
  it("Uzumda 0 bo'lsa, omborimda va yo'lda bori ham \"tugagan\"ni yashirmaydi", () => {
    const v = sku({ own: 8, transit: 10, sold: 19 });
    expect(statusOf([v], true)).toEqual({ tone: 'danger', label: 'Uzumda tugagan' });
    expect(inGroup(v, 'out', true)).toBe(true);
    expect(inGroup(v, 'low', true)).toBe(false);
    expect(inGroup(v, 'transit', true)).toBe(true);
  });

  it('kunlar faqat Uzumdagi sondan hisoblanadi', () => {
    expect(statusOf([sku({ own: 500, sale: 3, sold: 30 })], true)).toEqual({ tone: 'danger', label: '3 kunda tugaydi' });
    expect(statusOf([sku({ sale: 10, sold: 30 })], true)).toEqual({ tone: 'warn', label: '10 kunda tugaydi' });
    expect(statusOf([sku({ sale: 15, sold: 30 })], true)).toBeNull();
    expect(statusOf([sku({ sale: 1, low: true })], true)).toBeNull(); // sotilmayapti — tugamaydi
  });

  it("Uzumga ulanmagan do'konda umumiy qoldiq va siz belgilagan chegara", () => {
    expect(statusOf([sku({})], false)?.label).toBe('Tugagan');
    expect(statusOf([sku({ own: 2, low: true })], false)?.label).toBe('Kam qoldi');
    expect(groupsFor('stock', false).map((g) => g.id)).toEqual(['all', 'out', 'low']);
  });

  it('kartochkada nechta SKU ekani aytiladi', () => {
    expect(statusOf([sku({ sold: 5 }), sku({ sale: 2, sold: 30 }), sku({ sale: 90, sold: 3 })], true)).toEqual({
      tone: 'danger',
      label: '1 ta SKU tugagan, 1 ta SKU tez tugaydi',
    });
  });
});

describe('Ombor sahifasi: sonlar va tartib', () => {
  it("yo'ldagisi Uzumdagiga qo'shilmaydi", () => {
    expect(metricsOf([sku({ own: 1, sale: 2, transit: 3 }), sku({ sale: 4 })])).toMatchObject({ own: 1, sale: 6, transit: 3 });
  });

  it("Uzumning o'z soni bo'lsa, o'sha ko'rsatiladi (Hisobotlar va Ta'minot rejasidagidek)", () => {
    const v = sku({ sale: 0, sold: 30, reported: 10, cost: 100 });
    expect(metricsOf([v]).sale).toBe(10);
    expect(statusOf([v], true)?.label).toBe('10 kunda tugaydi');
    expect(moneyTotals([v]).worth).toBe(1000);
    expect(inGroup(sku({ sale: 5, reported: 0 }), 'out', true)).toBe(true);
  });

  it("tannarxsiz SKU yig'indiga jim qo'shilmaydi — sanaladi", () => {
    const recent = { units: 4, revenue: 800, payout: 600, commission: 150, logistics: 50, unknown: 1 };
    // Haqiqiy tushgan summadan: 600 − 4×100 − 800×5%
    expect(moneyTotals([sku({ own: 2, sale: 3, cost: 100, price: 200, recent }), sku({ sale: 5, recent })], 5)).toEqual({
      worth: 500, worthMissing: 1, profit: 160, units: 4, revenue: 800, commission: 150, logistics: 50, unsplit: 0, cost: 400, tax: 40, noCost: 1, unknownUnits: 1,
    });
    // Komissiya va logistikaga bo'linmagan qismi yo'qolmaydi
    expect(moneyTotals([sku({ cost: 100, recent: { ...recent, commission: 0, logistics: 0 } })], 5)).toMatchObject({ profit: 160, unsplit: 200 });
    // Uzumga ulanmagan — hozirgi narxdan: 4 × (200 − 40 − 10 − 100)
    expect(moneyTotals([sku({ cost: 100, price: 200, sold: 4 })]).profit).toBe(200);
  });

  it('zararga sotilayotgani soliqqa ham bog\'liq', () => {
    const v = sku({ cost: 145, price: 200 }); // 200 − 40 − 10 − 145 = 5
    expect([inGroup(v, 'loss', true, 1), inGroup(v, 'loss', true, 4), inGroup(sku({ price: 200 }), 'loss', true, 4)]).toEqual([false, true, false]);
    expect(lossStatus([v, sku({ cost: 1, price: 200 })], 4)).toEqual({ tone: 'danger', label: '1 ta SKU zararga sotilyapti' });
    expect(groupsFor('money', true).map((g) => g.id)).toEqual(['all', 'loss', 'nocost']);
  });

  it("foyda bo'yicha tartib: kami tepada, foydasi noma'lumi doim oxirida", () => {
    const rows = [
      { name: 'tannarxsiz', v: sku({ price: 200, sold: 99 }) },
      { name: 'foydali', v: sku({ cost: 10, price: 200 }) },
      { name: 'zarar', v: sku({ cost: 190, price: 200 }) },
    ];
    const names = (sort: 'profit-low' | 'profit-high') => sortBy(rows, sort, (r) => ({ name: r.name, variants: [r.v], uzum: true })).map((r) => r.name);
    expect(names('profit-low')).toEqual(['zarar', 'foydali', 'tannarxsiz']);
    expect(names('profit-high')).toEqual(['foydali', 'zarar', 'tannarxsiz']);
  });

  it("tugaganlardan ko'p sotilgani tepada, sotilmayotgani oxirida", () => {
    const rows = [
      { name: 'sotilmaydi', v: sku({}) },
      { name: '10 kun', v: sku({ sale: 10, sold: 30 }) },
      { name: 'tugagan, sekin', v: sku({ sold: 2 }) },
      { name: 'tugagan, tez', v: sku({ sold: 20 }) },
    ];
    const names = sortBy(rows, 'urgent', (r) => ({ name: r.name, variants: [r.v], uzum: true })).map((r) => r.name);
    expect(names).toEqual(['tugagan, tez', 'tugagan, sekin', '10 kun', 'sotilmaydi']);
  });
});
