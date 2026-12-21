// Ta'minot rejasi: Uzumga qaysi SKU'dan nechta jo'natish kerak — oxirgi 30 kunlik sotuv bo'yicha.
// Sozlamalar (qancha kunga yetsin, yetib borish muddati) va qo'lda o'zgartirilgan sonlar brauzerda saqlanadi.
// Natija: nakladnoy uchun Excel (do'kon bo'yicha varaqlar), nusxalash (jadvalga qo'yish uchun) va chop etish.
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { todayIso } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { Empty, ErrorBox, SearchInput, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, num, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { downloadBlob, writeXlsx, type Cell } from '../xlsx.ts';
import { perDayLabel } from './products/model.ts';
import { buildPlan, COVER_OPTIONS, DEFAULT_SETTINGS, planTotals, type PlanRow, type PlanSettings } from './plan/model.ts';

const KEY = 'slotbox.plan';

interface Stored extends PlanSettings {
  overrides: Record<string, number>;
}

function readStored(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
    const n = (x: unknown, d: number, max: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max ? x : d);
    return {
      cover: n(raw?.cover, DEFAULT_SETTINGS.cover, 365),
      lead: n(raw?.lead, DEFAULT_SETTINGS.lead, 60),
      overrides: raw?.overrides && typeof raw.overrides === 'object' ? raw.overrides : {},
    };
  } catch {
    return { ...DEFAULT_SETTINGS, overrides: {} };
  }
}

type Tab = 'ship' | 'short' | 'all';

const days = (d: number | null) =>
  d === null ? '—' : d < 1 ? 'tugagan' : d >= 365 ? "1 yildan ko'p" : `~${num(d)} kun`;

export function PlanPage() {
  const { allShops, shops } = useShop();
  const toast = useToast();
  const state = useAsync(() => api.products({ all: allShops }), [allShops]);
  const [stored, setStored] = useState<Stored>(readStored);
  const [tab, setTab] = useState<Tab>('ship');
  const [query, setQuery] = useState('');
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const shopName = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);

  function save(next: Partial<Stored>) {
    setStored((s) => {
      const v = { ...s, ...next };
      try {
        localStorage.setItem(KEY, JSON.stringify(v));
      } catch {
        // saqlanmasa ham sahifa ichida ishlaydi
      }
      return v;
    });
  }

  const settings = { cover: stored.cover, lead: stored.lead };
  const rows = useMemo(() => buildPlan(products, settings, stored.overrides), [products, stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = planTotals(rows, settings);
  const hasSales = rows.some((r) => r.perDay > 0);
  const overridden = rows.filter((r) => r.overridden).length;
  const ship = rows.filter((r) => r.qty > 0);
  const counts: Record<Tab, number> = { ship: ship.length, short: rows.filter((r) => r.short > 0).length, all: rows.length };
  const visible = rows.filter(
    (r) => (tab === 'all' || (tab === 'ship' ? r.qty > 0 : r.short > 0)) && (matchesVariant(r.product, r.variant, query) || matchesVariant(r.product, null, query)),
  );
  // Barcha do'konlar ko'rinishida — nakladnoy do'kon bo'yicha alohida.
  const byShop = allShops && new Set(rows.map((r) => r.product.shopId)).size > 1;

  function setQty(id: string, value: number | null) {
    const o = { ...stored.overrides };
    if (value === null) delete o[id];
    else o[id] = value;
    save({ overrides: o });
  }

  function groupsOf(list: PlanRow[]) {
    const m = new Map<string, PlanRow[]>();
    for (const r of list) m.set(byShop ? r.product.shopId : '', [...(m.get(byShop ? r.product.shopId : '') ?? []), r]);
    return [...m.entries()];
  }

  function exportExcel() {
    const sheets = groupsOf(ship).map(([shopId, list]) => ({
      name: byShop ? (shopName.get(shopId) ?? "Do'kon") : 'Nakladnoy',
      columns: [
        { header: '№', width: 5 },
        { header: 'Artikul', width: 28 },
        { header: 'Shtrix-kod', width: 16 },
        { header: 'Mahsulot', width: 48 },
        { header: 'SKU', width: 28 },
        { header: 'Soni', width: 8 },
      ],
      rows: list.map((r, i): Cell[] => [
        i + 1,
        r.variant.code,
        r.variant.barcode,
        r.product.name,
        r.variant.attributes.length ? variantName(r.variant) : null,
        r.qty,
      ]),
    }));
    const short = rows.filter((r) => r.short > 0);
    if (short.length) {
      sheets.push({
        name: 'Yetmaydi',
        columns: [
          { header: '№', width: 5 },
          { header: 'Artikul', width: 28 },
          { header: 'Mahsulot', width: 48 },
          { header: 'SKU', width: 28 },
          { header: 'Kerak', width: 8 },
          { header: "Jo'natiladi", width: 11 },
          { header: 'Yetmaydi', width: 10 },
        ],
        rows: short.map((r, i): Cell[] => [
          i + 1,
          r.variant.code,
          r.product.name,
          r.variant.attributes.length ? variantName(r.variant) : null,
          r.need,
          r.qty,
          r.short,
        ]),
      });
    }
    downloadBlob(writeXlsx(sheets), `slotbox-taminot-${todayIso()}.xlsx`);
  }

  async function copy() {
    const text = [
      ['Artikul', 'Shtrix-kod', 'Mahsulot', 'SKU', 'Soni'].join('\t'),
      ...ship.map((r) =>
        [r.variant.code ?? '', r.variant.barcode ?? '', r.product.name, r.variant.attributes.length ? variantName(r.variant) : '', r.qty].join('\t'),
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ tone: 'ok', message: `Nusxalandi: ${num(ship.length)} ta SKU — Excel yoki Google Sheets'ga qo'ying` });
    } catch {
      toast.show({ tone: 'error', message: "Nusxalab bo'lmadi. «Excel» tugmasi bilan yuklab oling." });
    }
  }

  const loaded = !!state.data;

  return (
    <div className="page plan-page">
      <PageHeader
        title="Ta'minot rejasi"
        subtitle={
          <div className="page-meta">
            <ScopePicker />
            <span className="page-meta__text">Uzumga nimadan nechta jo'natish kerak — oxirgi 30 kunlik sotuv bo'yicha</span>
          </div>
        }
        actions={
          <>
            <button type="button" className="btn btn--secondary btn--sm" onClick={copy} disabled={!ship.length} title="Jadvalga qo'yish uchun nusxalash">
              <Icon name="copy" size={16} />
              <span className="btn__label">Nusxalash</span>
            </button>
            <button type="button" className="btn btn--secondary btn--sm plan-print-btn" onClick={() => window.print()} disabled={!ship.length} title="Yig'ish ro'yxatini chop etish">
              <Icon name="sheet" size={16} />
              <span className="btn__label">Chop etish</span>
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={exportExcel} disabled={!ship.length}>
              <Icon name="download" size={16} />
              Excel<span className="btn__more">(nakladnoy uchun)</span>
            </button>
          </>
        }
      />

      {!loaded ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />
      ) : !hasSales && overridden === 0 ? (
        <Empty
          title="Hali sotuv ma'lumoti yo'q"
          action={
            <Link to="/profil" className="btn btn--secondary btn--sm">
              Uzum ulanishini tekshirish
            </Link>
          }
        >
          Reja Uzumdagi sotuvlar asosida tuziladi. Uzum ulangan bo'lsa, sotuvlar kelgach reja o'zi to'ladi.
        </Empty>
      ) : (
        <>
          <section className="plan-settings" aria-label="Reja sozlamalari">
            <div className="plan-settings__field">
              <span className="plan-settings__label" id="cover-label">
                Uzumdagi qoldiq yetsin
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="cover-label">
                {COVER_OPTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={stored.cover === d}
                    className={`segmented__option${stored.cover === d ? ' is-active' : ''}`}
                    onClick={() => save({ cover: d })}
                  >
                    {d} kun
                  </button>
                ))}
              </div>
            </div>
            <label className="plan-settings__field">
              <span className="plan-settings__label">Uzumga yetib borishi</span>
              <span className="plan-settings__days">
                <input
                  className="input plan-settings__input"
                  type="text"
                  inputMode="numeric"
                  value={String(stored.lead)}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => save({ lead: Math.min(60, Number(e.target.value.replace(/\D/g, '').slice(0, 2)) || 0) })}
                  aria-describedby="plan-formula"
                />
                kun
              </span>
            </label>
            <p className="plan-settings__formula" id="plan-formula">
              Kerak = kunlik sotuv × ({num(stored.lead)} + {num(stored.cover)} kun) − Uzumdagi qoldiq va yo'ldagi. Omborimdagidan ko'p jo'natilmaydi.
            </p>
          </section>

          <section className="kpis kpis--4" aria-label="Reja xulosasi">
            <div className="kpi">
              <span className="kpi__label">Jo'natiladi</span>
              <span className="kpi__value">
                {num(totals.units)}
                <span className="kpi__unit">dona</span>
              </span>
              <span className="kpi__hint">{num(totals.skus)} ta SKU</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Tannarx bo'yicha</span>
              <span className="kpi__value">
                {totals.cost > 0 ? (
                  <>
                    {compactMoney(totals.cost)}
                    <span className="kpi__unit">so'm</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="kpi__hint">{totals.noCost ? `${num(totals.noCost)} ta SKU'da tannarx yo'q` : "jo'natiladigan tovar"}</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Omborda yetmaydi</span>
              <span className={`kpi__value${totals.shortUnits ? ' is-warn' : ''}`}>
                {num(totals.shortUnits)}
                <span className="kpi__unit">dona</span>
              </span>
              {totals.shortSkus ? (
                <button type="button" className="kpi__link kpi__link--warn" onClick={() => setTab('short')}>
                  {num(totals.shortSkus)} ta SKU — sotib olish kerak
                </button>
              ) : (
                <span className="kpi__hint">omborimda hammasi bor</span>
              )}
            </div>
            <div className="kpi">
              <span className="kpi__label">Shoshilinch</span>
              <span className={`kpi__value${totals.urgent ? ' is-negative' : ''}`}>
                {num(totals.urgent)}
                <span className="kpi__unit">SKU</span>
              </span>
              <span className="kpi__hint">Uzumda {num(stored.lead)} kunda tugaydi</span>
            </div>
          </section>

          <div className="products-toolbar">
            <div className="toolbar-row">
              <SearchInput value={query} onChange={setQuery} placeholder="Nom, rang, o'lcham yoki artikul" />
            </div>
            <div className="toolbar-row toolbar-row--tabs">
              <div className="segmented" role="tablist" aria-label="Qaysilari">
                {(
                  [
                    ['ship', "Jo'natiladi"],
                    ['short', 'Yetmaydi'],
                    ['all', 'Hammasi'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    className={`segmented__option${tab === id ? ' is-active' : ''}`}
                    onClick={() => setTab(id)}
                  >
                    {label}
                    <span className="segmented__count">{num(counts[id])}</span>
                  </button>
                ))}
              </div>
              {overridden > 0 && (
                <button type="button" className="link-btn plan-reset" onClick={() => save({ overrides: {} })}>
                  <Icon name="undo" size={14} />
                  {num(overridden)} ta o'zgartirishni tavsiyaga qaytarish
                </button>
              )}
            </div>
            {visible.length > 0 && (
              <div className="plan-head" aria-hidden="true">
                <span>Mahsulot</span>
                <span>Sotuv</span>
                <span>Uzumda</span>
                <span>Yetadi</span>
                <span>Omborimda</span>
                <span>Jo'natish</span>
                <span>Keyin yetadi</span>
              </div>
            )}
          </div>

          {visible.length === 0 ? (
            <Empty title={query ? `"${query}" bo'yicha hech narsa topilmadi` : tab === 'ship' ? "Hozir jo'natish shart emas" : tab === 'short' ? 'Omborimda hammasi yetarli' : "SKU yo'q"}>
              {!query && tab === 'ship' ? `Uzumdagi qoldiq ${num(stored.cover)} kunga yetadi yoki omborimda tovar yo'q.` : undefined}
            </Empty>
          ) : (
            groupsOf(visible).map(([shopId, list]) => (
              <section key={shopId || 'one'} className="plan-group" aria-label={byShop ? shopName.get(shopId) : "Ta'minot rejasi"}>
                {byShop && (
                  <h2 className="plan-group__title">
                    {shopName.get(shopId)} <span>· {num(list.filter((r) => r.qty > 0).reduce((s, r) => s + r.qty, 0))} dona</span>
                  </h2>
                )}
                <ul className="cards plan-list" role="list">
                  {list.map((r) => (
                    <PlanLine key={r.variant.id} row={r} lead={stored.lead} onQty={(v) => setQty(r.variant.id, v)} />
                  ))}
                </ul>
              </section>
            ))
          )}

          {/* Chop etish uchun: faqat yig'ish ro'yxati */}
          <div className="print-only plan-print">
            <h1>Uzumga jo'natish · {todayIso()}</h1>
            {groupsOf(ship).map(([shopId, list]) => (
              <table key={shopId || 'one'}>
                {byShop && <caption>{shopName.get(shopId)}</caption>}
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Artikul</th>
                    <th>Mahsulot</th>
                    <th>Soni</th>
                    <th>✓</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r, i) => (
                    <tr key={r.variant.id}>
                      <td>{i + 1}</td>
                      <td>{r.variant.code}</td>
                      <td>
                        {r.product.name}
                        {r.variant.attributes.length ? ` — ${variantName(r.variant)}` : ''}
                      </td>
                      <td>{r.qty}</td>
                      <td />
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Jami</td>
                    <td>{list.reduce((s, r) => s + r.qty, 0)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function PlanLine({ row: r, lead, onQty }: { row: PlanRow; lead: number; onQty: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  const v = r.variant;
  const sub = [v.attributes.length ? variantName(v) : '', v.code].filter(Boolean).join(' · ');
  const urgent = r.daysNow !== null && r.daysNow <= lead;
  const over = r.qty > r.own;
  function commit(value: string) {
    setText(null);
    if (value === '') return onQty(null);
    const n = Number(value);
    onQty(n === r.suggested ? null : n);
  }
  return (
    <li className={`plan-line${r.qty > 0 ? ' is-shipping' : ''}`}>
      <span className="plan-line__name">
        <Thumb src={v.image ?? r.product.image} />
        <span className="row__main">
          <span className="row__title clamp-2" title={r.product.name}>
            {r.product.name}
          </span>
          {sub && <span className="row__meta row__meta-text">{sub}</span>}
        </span>
      </span>
      <span className="plan-cell" data-label="Sotuv">
        {r.perDay > 0 ? perDayLabel(r.perDay) : '—'}
      </span>
      <span className="plan-cell" data-label="Uzumda" title={r.transit ? `${num(r.onSale)} sotuvda, ${num(r.transit)} yo'lda` : undefined}>
        {num(r.onSale)}
        {r.transit > 0 && <small> +{num(r.transit)} yo'lda</small>}
      </span>
      <span className={`plan-cell${urgent ? ' is-danger' : ''}`} data-label="Yetadi">
        {days(r.daysNow)}
      </span>
      <span className="plan-cell" data-label="Omborimda">
        {num(r.own)}
      </span>
      <span className="plan-cell plan-cell--qty" data-label="Jo'natish">
        <input
          className={`plan-qty${r.overridden ? ' is-edited' : ''}${over ? ' is-invalid' : ''}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          aria-label={`${r.product.name} ${sub}: nechta jo'natiladi`}
          value={text ?? (r.qty ? String(r.qty) : '')}
          placeholder="0"
          onFocus={(e) => {
            setText(r.qty ? String(r.qty) : '');
            requestAnimationFrame(() => e.target.select());
          }}
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 6))}
          onBlur={(e) => {
            if (cancelled.current) {
              cancelled.current = false;
              setText(null);
            } else commit(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              cancelled.current = true;
              e.currentTarget.blur();
            }
          }}
        />
        <small className={`plan-qty__note${over ? ' is-danger' : ''}`}>
          {over ? `omborda ${num(r.own)} ta` : r.overridden ? `tavsiya: ${num(r.suggested)}` : r.short > 0 ? `yetmaydi: ${num(r.short)}` : ''}
        </small>
      </span>
      <span className="plan-cell plan-cell--after" data-label="Keyin yetadi">
        {r.qty > 0 ? days(r.daysAfter) : '—'}
      </span>
    </li>
  );
}
