// Omborga qo'shish (kirim) — alohida sahifa: /mahsulotlar/kirim.
// Chapda — katalog: qidiruv, "Kam qolgan / Qolmagan" filtri, bitta bosishda qo'shish. O'ngda — kirim hujjati: soni, tannarx,
// summa, sana va "Saqlash". Telefonda kirim pastki paneldan ochiladi. Qoralama brauzerda saqlanadi (./receive/draft.ts).
// Klaviatura: qidiruvda ↓ — ro'yxatga, Enter — qo'shish, sonda Enter — yana qidiruvga.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateLabel, todayIso, type ProductWithStock, type VariantWithStock } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { matchesVariant } from '../components/ProductPicker.tsx';
import { ScopePicker } from '../components/ScopePicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog, Empty, ErrorBox, SkeletonList, Thumb } from '../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../format.ts';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';
import { downloadBlob, readSheet, writeXlsx } from '../xlsx.ts';
import { ImportError, parseImport } from './products/excel.ts';
import { SHEET_ACCEPT } from './products/ImportDialog.tsx';
import { addLine, clearDraft, removeLine, setDraftDate, updateLine, useDraft, type DraftLine } from './receive/draft.ts';

type Filter = 'all' | 'low' | 'out';

const digits = (s: string, max: number) => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, max);

const isLow = (v: VariantWithStock) => v.stock.total > 0 && (v.low || (v.forecast.daysLeft !== null && v.forecast.daysLeft <= 14));
const isOut = (v: VariantWithStock) => v.stock.total === 0;

/** Yangi qo'shilgan SKU'ning son maydoni chizilganda fokus o'shanga o'tadi (Stepper ichida). */
let pendingFocus: string | null = null;

function focusQty(id: string) {
  const el = document.querySelector<HTMLInputElement>(`[data-qty="${CSS.escape(id)}"]`);
  if (el) {
    el.focus();
    el.select();
  } else pendingFocus = id;
}

export function ReceivePage() {
  const { allShops } = useShop();
  const navigate = useNavigate();
  const toast = useToast();
  const state = useAsync(() => api.products({ all: allShops }), [allShops]);
  const products = useMemo(() => state.data?.products ?? [], [state.data]);
  const draft = useDraft();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string; details?: string[] } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => {
    const m = new Map<string, { p: ProductWithStock; v: VariantWithStock }>();
    for (const p of products) for (const v of p.variants) if (!v.archived) m.set(v.id, { p, v });
    return m;
  }, [products]);

  const loaded = !!state.data;
  // Qoralamada bo'lib, endi yo'q (arxivlangan) SKU'lar ko'rsatilmaydi va saqlanmaydi.
  const lines = draft.order.flatMap((id) => {
    const hit = byId.get(id);
    return hit ? [{ id, ...hit, line: draft.lines[id]! }] : [];
  });
  const date = draft.date ?? todayIso();
  const missingQty = lines.filter((l) => !(Number(l.line.qty) > 0));
  const units = lines.reduce((s, l) => s + (Number(l.line.qty) || 0), 0);
  const costOf = (l: (typeof lines)[number]) => (l.line.cost ? Number(l.line.cost) : l.v.pricing.cost);
  const sum = lines.reduce((s, l) => s + (costOf(l) ?? 0) * (Number(l.line.qty) || 0), 0);
  const noCost = lines.filter((l) => costOf(l) === null).length;
  const canSave = lines.length > 0 && missingQty.length === 0 && !saving;

  const counts = useMemo(() => {
    const c = { all: 0, low: 0, out: 0 };
    for (const { v } of byId.values()) {
      c.all++;
      if (isLow(v)) c.low++;
      if (isOut(v)) c.out++;
    }
    return c;
  }, [byId]);

  const groups = products
    .map((p) => ({
      p,
      variants: p.variants.filter(
        (v) =>
          !v.archived &&
          (filter === 'all' || (filter === 'low' ? isLow(v) : isOut(v))) &&
          matchesVariant(p, v, query),
      ),
    }))
    .filter((g) => g.variants.length > 0);

  // Esc — oynalar yopiq bo'lsa, mahsulotlarga qaytish (qoralama saqlanib qoladi).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      if (sheet) setSheet(false);
      else if (document.activeElement === search.current && query) setQuery('');
      else navigate('/mahsulotlar');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function add(id: string) {
    addLine(id);
    focusQty(id);
  }

  function backToSearch(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    search.current?.focus();
    search.current?.select();
  }

  /** Ro'yxatda ↑/↓ bilan yurish. */
  function moveFocus(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...document.querySelectorAll<HTMLButtonElement>('.pick-row__main')];
    const i = all.indexOf(e.currentTarget as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? all[i + 1] : i <= 0 ? null : all[i - 1];
    e.preventDefault();
    if (next) next.focus();
    else if (e.key === 'ArrowUp') search.current?.focus();
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      const result = await api.recordBatch({
        type: 'received',
        date,
        items: lines.map((l) => ({
          variantId: l.id,
          quantity: Number(l.line.qty),
          ...(l.line.cost ? { cost: Number(l.line.cost) } : {}),
        })),
      });
      const ids = result.movements.map((m) => m.id);
      // Bekor qilinsa tannarx ham avvalgi holatiga qaytadi.
      const oldCosts = lines
        .filter((l) => l.line.cost && Number(l.line.cost) !== l.v.costPrice)
        .map((l) => ({ variantId: l.id, costPrice: l.v.costPrice }));
      clearDraft();
      toast.show({
        tone: 'ok',
        message: `Omborga qo'shildi: ${num(units)} dona, ${num(lines.length)} ta SKU`,
        action: {
          label: 'Bekor qilish',
          run: async () => {
            await api.voidBatch(ids);
            if (oldCosts.length) await api.updatePrices(oldCosts);
            return 'Bekor qilindi';
          },
        },
      });
      navigate('/mahsulotlar');
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
      setSheet(true);
      setSaving(false);
    }
  }

  async function importFile(file: File) {
    try {
      const parsed = parseImport(await readSheet(file), products, ['qty', 'cost']);
      let added = 0;
      for (const r of parsed.rows) {
        const qty = r.values.qty;
        if (!qty) continue;
        const cost = r.values.cost;
        const patch: Partial<DraftLine> = { qty: String(qty) };
        if (cost != null && cost !== r.variant.pricing.cost) patch.cost = String(cost);
        addLine(r.variant.id, patch);
        added++;
      }
      const skipped = [...parsed.invalid, ...parsed.unmatched];
      if (!added) {
        setNotice({ tone: 'warn', text: "Faylda soni yozilgan qator topilmadi. «Soni» ustuniga kelgan sonni yozing.", details: skipped });
      } else {
        setNotice({
          tone: skipped.length ? 'warn' : 'ok',
          text: `Fayldan ${num(added)} ta SKU qo'shildi${skipped.length ? ` · ${num(skipped.length)} ta qator o'tkazib yuborildi` : ''}`,
          details: skipped.length ? skipped : undefined,
        });
      }
      if (added && window.matchMedia('(max-width: 1099.98px)').matches) setSheet(true);
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof ImportError || e instanceof Error ? e.message : String(e) });
      setSheet(true);
    }
  }

  function downloadTemplate() {
    const rows = products.flatMap((p) =>
      p.variants
        .filter((v) => !v.archived)
        .map((v) => [p.name, v.attributes.length ? variantName(v) : null, v.code, v.barcode, v.stock.own, null, v.pricing.cost]),
    );
    downloadBlob(
      writeXlsx([
        {
          name: 'Kirim',
          columns: [
            { header: 'Mahsulot', width: 48 },
            { header: 'SKU', width: 28 },
            { header: 'Artikul', width: 26 },
            { header: 'Shtrix-kod', width: 16 },
            { header: 'Omborimda', width: 12 },
            { header: 'Soni', width: 10 },
            { header: 'Tannarx', width: 12 },
          ],
          rows,
        },
      ]),
      `slotbox-kirim-namuna.xlsx`,
    );
  }

  const header = (
    <PageHeader
      title="Omborga qo'shish"
      back="/mahsulotlar"
      subtitle={
        <div className="page-meta">
          <ScopePicker />
          <span className="page-meta__text">Kelgan tovarni tanlang va sonini yozing</span>
        </div>
      }
      actions={
        <>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => fileInput.current?.click()} disabled={!loaded} title="Kelgan tovarlar ro'yxati Excel'da bo'lsa">
            <Icon name="upload" size={16} />
            <span className="btn__label">Excel'dan to'ldirish</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={SHEET_ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void importFile(f);
            }}
          />
        </>
      }
    />
  );

  if (!loaded) {
    return (
      <div className="page receive-page">
        {header}
        {state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={6} />}
      </div>
    );
  }

  return (
    <div className="page receive-page">
      {header}
      <div className="receive">
        <section className="receive__catalog" aria-label="Mahsulotlar">
          <div className="receive__toolbar">
            <label className="search">
              <Icon name="search" size={20} className="search__icon" />
              <span className="visually-hidden">Qidirish</span>
              <input
                ref={search}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    document.querySelector<HTMLButtonElement>('.pick-row__main')?.focus();
                  } else if (e.key === 'Enter') {
                    // Bitta natija qolsa — darrov qo'shiladi; bir nechta bo'lsa — birinchisiga o'tiladi (yana Enter — qo'shish).
                    const only = groups.length === 1 && groups[0]!.variants.length === 1 ? groups[0]!.variants[0]! : null;
                    e.preventDefault();
                    if (only) {
                      if (draft.lines[only.id]) focusQty(only.id);
                      else add(only.id);
                    } else document.querySelector<HTMLButtonElement>('.pick-row__main')?.focus();
                  }
                }}
                placeholder="Nom, rang yoki artikul"
                autoFocus
                autoComplete="off"
                enterKeyHint="search"
              />
            </label>
            <div className="segmented" role="tablist" aria-label="Qaysilari">
              {(
                [
                  ['all', 'Hammasi'],
                  ['low', 'Kam qolgan'],
                  ['out', 'Qolmagan'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  className={`segmented__option${filter === id ? ' is-active' : ''}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                  <span className="segmented__count">{num(counts[id])}</span>
                </button>
              ))}
            </div>
          </div>

          {groups.length === 0 ? (
            query ? (
              <Empty title={`"${query}" bo'yicha hech narsa topilmadi`}>Nomning bir qismini yoki artikulni yozib ko'ring.</Empty>
            ) : (
              <Empty title={products.length ? "Bu filtrda SKU yo'q" : "Hali mahsulot yo'q"} />
            )
          ) : (
            <ul className="pick-list" role="list">
              {groups.map(({ p, variants }) => {
                const single = p.variants.filter((v) => !v.archived).length <= 1;
                return (
                  <li key={p.id} className={`pick-group${single ? ' pick-group--single' : ''}`}>
                    {!single && (
                      <div className="pick-group__head">
                        <Thumb src={p.image} />
                        <span className="pick-group__title clamp-2">{p.name}</span>
                      </div>
                    )}
                    <ul role="list">
                      {variants.map((v) => (
                        <PickRow
                          key={v.id}
                          product={p}
                          variant={v}
                          single={single}
                          line={draft.lines[v.id]}
                          onAdd={() => add(v.id)}
                          onKeyNav={moveFocus}
                          onEnter={backToSearch}
                        />
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className={`receive-doc${sheet ? ' is-open' : ''}`} aria-label="Kirim">
          <header className="receive-doc__head">
            <div className="receive-doc__title">
              <h2>Kirim</h2>
              {lines.length > 0 && <span className="receive-doc__count">{num(lines.length)} ta SKU</span>}
            </div>
            <label className="receive-doc__date">
              <Icon name="calendar" size={16} />
              <span className="visually-hidden">Sana</span>
              <input type="date" value={date} max={todayIso()} onChange={(e) => setDraftDate(e.target.value && e.target.value !== todayIso() ? e.target.value : null)} />
              <span className="receive-doc__date-label" aria-hidden="true">
                {date === todayIso() ? 'Bugun' : formatDateLabel(date)}
              </span>
            </label>
            <button type="button" className="icon-btn receive-doc__close" onClick={() => setSheet(false)} aria-label="Yopish">
              <Icon name="close" size={20} />
            </button>
          </header>

          {notice && (
            <div className={`receive-notice receive-notice--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
              <span>{notice.text}</span>
              {notice.details?.length ? (
                <details>
                  <summary>Qaysilari</summary>
                  <ul>
                    {notice.details.slice(0, 30).map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <button type="button" className="icon-btn" onClick={() => setNotice(null)} aria-label="Yopish">
                <Icon name="close" size={16} />
              </button>
            </div>
          )}

          {lines.length === 0 ? (
            <div className="receive-doc__empty">
              <Icon name="received" size={28} />
              <p className="receive-doc__empty-title">Hali hech narsa qo'shilmadi</p>
              <p>Ro'yxatdan kelgan tovarni bosing — u shu yerga tushadi. Sonini va xohlasangiz tannarxini yozasiz.</p>
              <p className="receive-doc__empty-alt">
                Ro'yxat Excel'da bo'lsa:{' '}
                <button type="button" className="link-btn" onClick={() => fileInput.current?.click()}>
                  Excel'dan to'ldirish
                </button>{' '}
                ·{' '}
                <button type="button" className="link-btn" onClick={downloadTemplate}>
                  namuna fayl
                </button>
              </p>
            </div>
          ) : (
            <>
              <div className="doc-head" aria-hidden="true">
                <span>Soni</span>
                <span>Tannarx, 1 dona</span>
                <span>Summa</span>
              </div>
              <ul className="doc-lines" role="list">
                {lines.map((l) => (
                  <DocLine key={l.id} product={l.p} variant={l.v} line={l.line} onEnter={backToSearch} />
                ))}
              </ul>
            </>
          )}

          <footer className="receive-doc__foot">
            {lines.length > 0 && (
              <dl className="doc-totals">
                <div>
                  <dt>Jami</dt>
                  <dd>
                    +{num(units)} <small>dona</small>
                  </dd>
                </div>
                <div>
                  <dt>Summa{noCost > 0 ? '*' : ''}</dt>
                  <dd title={noCost ? `${noCost} ta SKU'da tannarx yo'q — summaga kirmadi` : undefined}>
                    {sum > 0 ? (
                      <>
                        {compactMoney(sum)} <small>so'm</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              </dl>
            )}
            {missingQty.length > 0 && <p className="doc-warn">{num(missingQty.length)} ta SKU'da son yozilmagan</p>}
            <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={!canSave}>
              <Icon name="check" size={18} />
              {saving ? 'Saqlanmoqda…' : lines.length ? `Omborga qo'shish · +${num(units)} dona` : "Omborga qo'shish"}
            </button>
            {lines.length > 0 && (
              <div className="receive-doc__foot-row">
                <span className="receive-doc__saved">Qoralama saqlanib turadi</span>
                <button type="button" className="link-btn link-btn--plain" onClick={() => setConfirmClear(true)} disabled={saving}>
                  Tozalash
                </button>
              </div>
            )}
          </footer>
        </aside>
        {sheet && <div className="receive-scrim" onClick={() => setSheet(false)} />}
      </div>

      {/* Telefonda: kirim xulosasi va saqlash — doim pastda */}
      <div className="receive-bar" role="region" aria-label="Kirim">
        <button type="button" className="receive-bar__summary" onClick={() => setSheet(true)} aria-expanded={sheet}>
          <span className="receive-bar__label">Kirim</span>
          <span className="receive-bar__value">
            {lines.length ? (
              <>
                {num(lines.length)} ta SKU · <b>+{num(units)}</b> dona
              </>
            ) : (
              "bo'sh"
            )}
          </span>
          <Icon name="expand" size={18} className="receive-bar__chevron" />
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={!canSave}>
          <Icon name="check" size={16} />
          {saving ? '…' : 'Saqlash'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Kirim tozalansinmi?"
        confirmLabel="Ha, tozalash"
        danger
        onConfirm={async () => {
          clearDraft();
          setNotice(null);
          setConfirmClear(false);
        }}
        onClose={() => setConfirmClear(false)}
      >
        {num(lines.length)} ta SKU va yozilgan sonlar o'chadi. Ombordagi qoldiq o'zgarmaydi.
      </ConfirmDialog>
    </div>
  );
}

// ---------- Katalog qatori ----------

function PickRow({
  product: p,
  variant: v,
  single,
  line,
  onAdd,
  onKeyNav,
  onEnter,
}: {
  product: ProductWithStock;
  variant: VariantWithStock;
  single: boolean;
  line: DraftLine | undefined;
  onAdd: () => void;
  onKeyNav: (e: KeyboardEvent<HTMLElement>) => void;
  onEnter: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const name = single ? p.name : variantName(v) || v.code || p.name;
  const stockNote: ReactNode = isOut(v) ? (
    <span className="pick-row__tag pick-row__tag--danger">Qolmagan</span>
  ) : isLow(v) ? (
    <span className="pick-row__tag pick-row__tag--warn">Kam qolgan</span>
  ) : null;
  return (
    <li className={`pick-row${line ? ' is-added' : ''}`}>
      <button
        type="button"
        className="pick-row__main"
        onClick={() => (line ? focusQty(v.id) : onAdd())}
        onKeyDown={onKeyNav}
        aria-label={`${single ? p.name : `${p.name}, ${name}`}: ${line ? 'soni' : "kirimga qo'shish"}`}
      >
        {single ? <Thumb src={p.image} /> : v.image && v.image !== p.image ? <Thumb src={v.image} /> : <span className="pick-row__spacer" />}
        <span className="pick-row__text">
          <span className={`pick-row__name${single ? ' clamp-2' : ''}`}>{name}</span>
          <span className="pick-row__meta">
            {stockNote}
            <span>
              Omborda <b>{num(v.stock.own)}</b>
            </span>
            {v.code && !(name === v.code) && <span className="pick-row__code">{v.code}</span>}
          </span>
        </span>
      </button>
      {line ? (
        <Stepper id={v.id} value={line.qty} label={`${name}: soni`} onEnter={onEnter} />
      ) : (
        <button type="button" className="pick-row__add" onClick={onAdd} tabIndex={-1} aria-hidden="true">
          <Icon name="plus" size={18} />
        </button>
      )}
    </li>
  );
}

/** Son: − [12] +. Birdan kamaytirilsa — kirimdan olib tashlanadi. */
function Stepper({ id, value, label, onEnter, doc }: { id: string; value: string; label: string; onEnter: (e: KeyboardEvent<HTMLInputElement>) => void; doc?: boolean }) {
  const n = Number(value) || 0;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (doc || pendingFocus !== id) return;
    pendingFocus = null;
    input.current?.focus();
    input.current?.select();
  }, [doc, id]);
  return (
    <span className={`stepper${n > 0 ? '' : ' is-empty'}`}>
      <button
        type="button"
        className="stepper__btn"
        onClick={() => (n <= 1 ? removeLine(id) : updateLine(id, { qty: String(n - 1) }))}
        aria-label={n <= 1 ? 'Kirimdan olib tashlash' : 'Bittaga kamaytirish'}
        tabIndex={-1}
      >
        <Icon name={n <= 1 ? 'trash' : 'minus'} size={16} />
      </button>
      <input
        ref={input}
        className="stepper__input"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="next"
        aria-label={label}
        {...(doc ? { 'data-doc-qty': id } : { 'data-qty': id })}
        value={value}
        placeholder="0"
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={onEnter}
        onChange={(e) => updateLine(id, { qty: digits(e.target.value, 6) })}
      />
      <button type="button" className="stepper__btn" onClick={() => updateLine(id, { qty: String(n + 1) })} aria-label="Bittaga ko'paytirish" tabIndex={-1}>
        <Icon name="plus" size={16} />
      </button>
    </span>
  );
}

// ---------- Kirim qatori ----------

function DocLine({
  product: p,
  variant: v,
  line,
  onEnter,
}: {
  product: ProductWithStock;
  variant: VariantWithStock;
  line: DraftLine;
  onEnter: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const sub = [v.attributes.length ? variantName(v) : '', v.code].filter(Boolean).join(' · ');
  const qty = Number(line.qty) || 0;
  const cost = line.cost ? Number(line.cost) : v.pricing.cost;
  return (
    <li className={`doc-line${qty > 0 ? '' : ' is-invalid'}`}>
      <span className="doc-line__name">
        <span className="doc-line__title">{p.name}</span>
        {sub && <span className="doc-line__sub">{sub}</span>}
        <span className="doc-line__after">
          Omborda: {num(v.stock.own)} → <b>{num(v.stock.own + qty)}</b>
        </span>
      </span>
      <Stepper id={v.id} value={line.qty} label={`${p.name} ${sub}: soni`} onEnter={onEnter} doc />
      <span className="doc-line__cost">
        <input
          className="doc-line__cost-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          aria-label={`${p.name} ${sub}: bitta dona tannarxi, so'm`}
          placeholder={v.pricing.cost !== null ? money(v.pricing.cost) : 'tannarx'}
          value={line.cost ? money(Number(line.cost)) : ''}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={onEnter}
          onChange={(e) => updateLine(v.id, { cost: digits(e.target.value, 10) })}
        />
        <span className="doc-line__sum">{cost !== null && qty > 0 ? compactMoney(cost * qty) : '—'}</span>
      </span>
      <button type="button" className="icon-btn doc-line__remove" onClick={() => removeLine(v.id)} aria-label={`${p.name} ${sub}: olib tashlash`}>
        <Icon name="close" size={16} />
      </button>
    </li>
  );
}
