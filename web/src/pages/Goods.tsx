// Tovarlar tahlili: qaysi tovar foyda beryapti, foyda nega o'zgardi va tovarlar nega qaytyapti. Hisob — domain/goods.ts.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { goodsOf, previousPeriod, profitChange, returnRate, salesProfit, todayIso, type SalesReport } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { PeriodPicker } from '../components/PeriodPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SkeletonList } from '../components/ui.tsx';
import { variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useScan } from '../scan.ts';
import { useShop } from '../shop.tsx';
import { useTax } from '../tax.ts';
import { downloadBlob, writeXlsx } from '../xlsx.ts';
import { ChangeCard } from './goods/Change.tsx';
import { ReturnsCard } from './goods/ReturnsCard.tsx';
import { States } from './goods/States.tsx';
import { CAUSE, causeRows } from './goods/states.ts';
import { periodOf, rangeLabel, readChoice, writeChoice, type Choice } from './reports/period.ts';

/** Tovarlar holati shu muddat bo'yicha: qoldiq necha kunga yetishi ham shundan. */
const DAYS = 30;

export function GoodsPage() {
  const { shops, allShops, shop } = useShop();
  const linked = shops.filter((s) => s.uzumShopId != null);
  const today = todayIso();
  const toast = useToast();
  const tax = useTax();
  const sel = allShops || linked.length <= 1 ? null : (shop?.id ?? null);

  const month = periodOf({ mode: 'd30', back: 0, from: today, to: today }, today);
  const state = useAsync(() => (linked.length ? api.salesReport({ ...month, all: true }).then((r) => r.report) : Promise.resolve(null)), [month.to, linked.length], { keep: true });

  const [query, setQuery] = useSearchParams();
  const asked = readChoice(query, today);
  // Boshidan beri — solishtiradigan oldingi davr yo'q.
  const choice: Choice = asked.mode === 'all' ? { ...asked, mode: 'month', back: 0 } : asked;
  const period = periodOf(choice, today);
  const key = `${period.from}/${period.to}/${linked.length}`;
  const pair = useAsync(async () => {
    if (!linked.length) return null;
    const p = previousPeriod(period.from!, period.to, today, period.by);
    const [now, before] = await Promise.all([api.money(period), api.money({ from: p.from, to: p.to })]);
    return { key, now: now.report, before: before.report };
  }, [key], { keep: true });

  // Ulanishdan oldingi sotuvlar hali yig'ilmagan bo'lsa — o'zi yig'adi.
  const past = useScan(api.collectPast, () => { state.reload(); pair.reload(); }, { live: true });
  const collecting = state.data?.collecting ?? null;
  const started = useRef(false);
  const { scan } = past;
  useEffect(() => {
    if (!collecting || started.current) return;
    started.current = true;
    void scan();
  }, [collecting, scan]);

  const goods = useMemo(() => goodsOf(state.data?.skus ?? [], sel, tax.rate, DAYS), [state.data, sel, tax.rate]);
  const change = useMemo(() => (pair.data ? profitChange(pair.data.before, pair.data.now, sel, tax.rate) : null), [pair.data, sel, tax.rate]);
  const fresh = pair.data?.key === key;

  return (
    <div className="page mb gd">
      <header className="mb-head">
        <h1 className="plan-header__title">{tr`Tovarlar tahlili`}</h1>
        {linked.length > 1 && <ScopePicker />}
        {goods.length > 0 && state.data && (
          <button type="button" className="btn btn--secondary gd-excel" onClick={() => { excel(state.data!, sel, tax.rate); toast.show({ tone: 'ok', message: tr`Hisobot yuklab olindi: hamma SKU'lar.` }); }}>
            <Icon name="download" size={18} />Excel
          </button>
        )}
        <p className="gd-lead">{tr`Qaysi tovar foyda beryapti, foydangiz nega o'zgardi va xaridorlar tovarni nega qaytaryapti.`}</p>
      </header>

      {!linked.length ? (
        <Empty title={tr`Uzumga ulangan do'kon yo'q`} action={<Link to="/profil" className="btn btn--primary btn--sm">{tr`Uzumni ulash`}</Link>}>{tr`Tahlil Uzumdagi sotuvlardan hisoblanadi. Avval Uzum API kalitini ulang.`}</Empty>
      ) : !state.data || !tax.loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : (
        <>
          {state.error && <ErrorBox error={state.error} onRetry={state.reload} />}
          {past.scanning ? (
            <p className="lost-wait" role="status">
              <span className="spinner" aria-hidden="true" />
              {collecting === 'expenses' || past.percent === 100
                ? tr`Eski saqlash va reklama xarajatlari Uzumdan olinyapti. Foyda biroz o'zgarishi mumkin.`
                : tr`Eski sotuvlar Uzumdan olinyapti${past.percent > 0 ? `: ${past.percent}%` : ''}. Sonlar avtomatik ko'payadi.`}
            </p>
          ) : (
            past.error && collecting && <ErrorBox error={past.error} onRetry={() => void scan()} />
          )}
          {goods.length ? <States key={sel ?? ''} goods={goods} tax={tax} /> : <section className="mb-card"><p className="mb-none">{tr`Oxirgi 30 kunda sotuv bo'lmagan, Uzumda tovar ham yo'q.`}</p></section>}

          <div className="gd-when">
            <h2>{tr`Oldingi davr bilan solishtirish`}</h2>
            <PeriodPicker choice={choice} firstDate={state.data.firstDate} today={today} onChange={(c) => setQuery(writeChoice(c), { replace: true })} />
          </div>
          {pair.error && <ErrorBox error={pair.error} onRetry={pair.reload} />}
          {pair.data && change ? (
            <div className={`mb-body${fresh ? '' : ' is-loading'}`} aria-busy={!fresh}>
              <ChangeCard key={`${pair.data.key}/${sel}`} change={change} pair={pair.data} shop={sel} label={rangeLabel(pair.data.now.from, pair.data.now.to, today)} was={rangeLabel(pair.data.before.from, pair.data.before.to, today)} stock={goods} />
              <ReturnsCard key={`r${pair.data.key}/${sel}`} pair={pair.data} shop={sel} label={rangeLabel(pair.data.now.from, pair.data.now.to, today)} was={rangeLabel(pair.data.before.from, pair.data.before.to, today)} />
            </div>
          ) : (
            !pair.error && <SkeletonList rows={4} />
          )}
        </>
      )}
    </div>
  );
}

function excel(r: SalesReport, shop: string | null, taxRate: number | null) {
  const skus = r.skus.filter((s) => shop === null || s.shopId === shop).sort((a, b) => b.units - a.units || b.now - a.now);
  const causes = causeRows(r.causes).map((c) => c.id);
  downloadBlob(
    writeXlsx([
      {
        name: tr`SKU'lar`,
        columns: [
          { header: tr`Mahsulot`, width: 48 },
          { header: 'SKU', width: 28 },
          { header: tr`Artikul`, width: 28 },
          { header: tr`Sotildi, dona`, width: 14 },
          { header: tr`Tushum, so'm`, width: 16 },
          { header: tr`Komissiya va logistikadan keyin, so'm`, width: 34 },
          { header: tr`Hozirgi tannarx (1 dona)`, width: 24 },
          { header: tr`Foyda, so'm`, width: 14 },
          { header: tr`Xaridorga berildi`, width: 18 },
          { header: tr`Qaytdi`, width: 10 },
          { header: tr`Qaytarish, %`, width: 14 },
          ...causes.map((c) => ({ header: CAUSE[c].label, width: 22 })),
          { header: tr`Hozir Uzumda`, width: 14 },
        ],
        rows: skus.map((s) => {
          const rate = returnRate(s);
          const priced = s.pricedUnits > 0 || s.units === 0;
          const known = s.known > 0 || s.units === 0;
          return [s.name, (s.attributes.length ? variantName(s) : '') || null, s.code, s.units, priced ? s.revenue : null, priced ? s.payout : null, s.cost, salesProfit(s, taxRate), known ? s.issued : null, known ? s.returned : null, rate === null ? null : Math.round(rate * 10) / 10, ...causes.map((c) => s.causes[c] ?? null), s.now];
        }),
      },
    ]),
    `sellerbox-tovarlar-${r.from}-${r.to}.xlsx`,
  );
}
