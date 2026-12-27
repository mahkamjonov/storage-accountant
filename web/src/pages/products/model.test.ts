import { describe, expect, it } from 'vitest';
import type { RecentSales, VariantWithStock } from '../../../../domain/index.ts';
import { groupsFor, inGroup, metricsOf, moneyStatuses, sortBy, statusOf } from './model.ts';

function sku(x: { own?: number; sale?: number; transit?: number; incoming?: number; sold?: number; cost?: number | null; price?: number | null; low?: boolean; recent?: RecentSales | null; reported?: number | null; source?: 'uzum' }): VariantWithStock {
  const { own = 0, sale = 0, transit = 0, sold = 0, cost = null, price = null, low = false, recent = null, reported = null } = x;
  const uzum = sale + transit;
  return {
    archived: false,
    low,
    uzumReported: reported,
    transit,
    incoming: x.incoming ?? transit,
    stock: { own, uzum, total: own + uzum },
    forecast: { sold, days: 30, perDay: sold / 30 },
    pricing: { cost, costSource: x.source ?? (cost === null ? null : 'own'), price, priceSource: null, commission: 20, logistics: 10, logisticsFrom: 'recent', recent },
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

  it("yo'lda — nakladnoydagi haqiqiy son, omborimda kiritilmagan bo'lsa ham", () => {
    const v = sku({ own: 0, transit: 0, incoming: 40, reported: 5, sold: 30 });
    expect(inGroup(v, 'transit', true)).toBe(true);
    expect(metricsOf([v])).toMatchObject({ own: 0, sale: 5, transit: 40 });
  });

  it("guruh sanog'i va ro'yxat bir xil qoidada: har SKU bitta javob oladi", () => {
    for (let sale = 0; sale < 40; sale++) {
      for (let sold = 0; sold < 60; sold += 7) {
        const v = sku({ sale, sold });
        const out = inGroup(v, 'out', true);
        expect(out && inGroup(v, 'low', true)).toBe(false);
        expect(statusOf([v], true) !== null).toBe(out || inGroup(v, 'low', true));
      }
    }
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

  it("Uzumning o'z soni bo'lsa, o'sha ko'rsatiladi (Hisobotlar va Ta'minlashlardagidek)", () => {
    const v = sku({ sale: 0, sold: 30, reported: 10, cost: 100 });
    expect(metricsOf([v]).sale).toBe(10);
    expect(statusOf([v], true)?.label).toBe('10 kunda tugaydi');
    expect(inGroup(sku({ sale: 5, reported: 0 }), 'out', true)).toBe(true);
  });

  it("bitta donadan qoladigani: tannarxi yo'q va taxminiy tannarxli SKU oraliqqa kirmaydi", () => {
    // 200 − 40 − 10 − 100 = 50; 200 − 40 − 10 − 160 = −10
    expect(metricsOf([sku({ cost: 100, price: 200 }), sku({ cost: 160, price: 200 }), sku({ price: 200 }), sku({ cost: 900, price: 200, source: 'uzum' })]).profit).toEqual({ min: -10, max: 50 });
    expect(metricsOf([sku({ price: 200 })]).profit).toBeNull();
  });

  it('zararga sotilayotgani soliqqa ham bog\'liq', () => {
    const v = sku({ cost: 145, price: 200 }); // 200 − 40 − 10 − 145 = 5
    expect([inGroup(v, 'loss', true, 1), inGroup(v, 'loss', true, 4), inGroup(sku({ price: 200 }), 'loss', true, 4)]).toEqual([false, true, false]);
    expect(moneyStatuses([v, sku({ cost: 1, price: 200 })], 4)).toEqual([{ tone: 'danger', label: '1 ta SKU zararga sotilyapti' }]);
    expect(groupsFor('money', true).map((g) => g.id)).toEqual(['all', 'loss', 'guess', 'nocost']);
    const three = [sku({}), sku({ cost: 90, source: 'uzum' }), sku({ cost: 90 })];
    expect(three.map((v) => inGroup(v, 'nocost', true))).toEqual([true, false, false]);
    expect(three.map((v) => inGroup(v, 'guess', true))).toEqual([false, true, false]);
  });

  it('Uzumning taxminiy tannarxi "zarar" demaydi: tekshirish so\'raladi', () => {
    const guess = sku({ cost: 190, price: 200, source: 'uzum' });
    expect(inGroup(guess, 'loss', true)).toBe(false);
    expect(moneyStatuses([guess], null)).toEqual([{ tone: 'warn', label: 'Tannarxini tekshiring' }]);
    expect(moneyStatuses([guess, guess, sku({ price: 200 })], null)).toEqual([{ tone: 'warn', label: '2 ta SKU tannarxini tekshiring, 1 tasiga kiriting' }]);
    expect(moneyStatuses([guess, sku({ cost: 190, price: 200 })], null).map((s) => s.tone)).toEqual(['danger', 'warn']);
    // Bittasida zarar yakuniy sonning o'zida yozilgan.
    expect(moneyStatuses([sku({ cost: 190, price: 200 })], null)).toEqual([]);
  });

  it("foyda bo'yicha tartib: kami tepada, foydasi noma'lumi doim oxirida", () => {
    const rows = [
      { name: 'tannarxsiz', v: sku({ price: 200, sold: 99 }) },
      { name: 'foydali', v: sku({ cost: 10, price: 200 }) },
      { name: 'zarar', v: sku({ cost: 190, price: 200 }) },
      { name: 'taxmin', v: sku({ cost: 900, price: 200, source: 'uzum' }) },
    ];
    const names = (sort: 'profit-low' | 'profit-high') => sortBy(rows, sort, (r) => ({ name: r.name, variants: [r.v], uzum: true })).map((r) => r.name);
    expect(names('profit-low')).toEqual(['zarar', 'foydali', 'tannarxsiz', 'taxmin']);
    expect(names('profit-high')).toEqual(['foydali', 'zarar', 'tannarxsiz', 'taxmin']);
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
