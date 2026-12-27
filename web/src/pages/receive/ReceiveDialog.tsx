// Omborga qo'shish — Ombor sahifasi ustidagi oyna. Bitta ro'yxat: tovarni topasiz, sonini yozasiz, saqlaysiz.
// Yozilganlar brauzerda saqlanadi (./draft.ts): oyna yopilsa ham yo'qolmaydi.
// Klaviatura: qidiruvda Enter — qo'shish, sonda Enter — yana qidiruvga.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { formatDateLabel, todayIso, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { matchesVariant } from '../../components/ProductPicker.tsx';
import { useToast } from '../../components/Toast.tsx';
import { Empty, Thumb } from '../../components/ui.tsx';
import { money, num, variantName } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { downloadBlob, readSheet, writeXlsx } from '../../xlsx.ts';
import { parseImport } from '../products/excel.ts';
import { SHEET_ACCEPT } from '../products/ImportDialog.tsx';
import { activeVariants } from '../products/model.ts';
import { addLine, getDraft, removeLine, setDraft, setDraftDate, updateLine, useDraft, type DraftLine } from './draft.ts';

type Tab = 'all' | 'low' | 'picked';

const digits = (s: string, max: number) => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, max);
const isLow = (v: VariantWithStock) => v.stock.total === 0 || v.low || (v.forecast.daysLeft !== null && v.forecast.daysLeft <= 14);

interface Notice {
  tone: 'ok' | 'warn' | 'error';
  text: string;
  details?: string[];
  action?: { label: string; run: () => void };
}

export function ReceiveDialog({ open, products, shopName, onClose }: { open: boolean; products: ProductWithStock[]; shopName?: (id: string) => string | undefined; onClose: () => void }) {
  const { cost } = useShop();
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const draft = useDraft();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Yangi qo'shilgan SKU: chizilgach, kursor uning soniga o'tadi. */
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setQuery('');
      setOpened(new Set());
      setNotice(null);
      setTab('all');
      d.showModal();
      // Telefonda klaviatura ro'yxatni yopib qo'ymasin.
      if (window.matchMedia('(pointer: fine)').matches) search.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`receive-qty-${focus}`) as HTMLInputElement | null;
    el?.focus();
    el?.select();
    setFocus(null);
  }, [focus]);

  // Qoralamada bo'lib, hozir ko'rinmaydigan (boshqa do'kon yoki arxiv) SKU'lar saqlanmaydi va o'chirilmaydi.
  const lines = products.flatMap((p) => activeVariants(p).flatMap((v) => (draft.lines[v.id] ? [{ v, line: draft.lines[v.id]! }] : [])));
  const filled = lines.filter((l) => Number(l.line.qty) > 0);
  const units = filled.reduce((s, l) => s + Number(l.line.qty), 0);
  const date = draft.date ?? todayIso();
  const searching = query.trim() !== '';

  const inTab = (v: VariantWithStock) => tab === 'all' || (tab === 'low' ? isLow(v) : !!draft.lines[v.id]);
  const groups = products
    .map((p) => ({ p, variants: activeVariants(p).filter((v) => inTab(v) && matchesVariant(p, v, query)) }))
    .filter((g) => g.variants.length > 0);
  const lowCount = products.reduce((s, p) => s + activeVariants(p).filter(isLow).length, 0);

  function add(id: string) {
    addLine(id);
    setFocus(id);
  }

  function toSearch(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    search.current?.focus();
    search.current?.select();
  }

  function clear() {
    const before = getDraft();
    const mine = new Set(lines.map((l) => l.v.id));
    setDraft((d) => ({ ...d, order: d.order.filter((id) => !mine.has(id)), lines: Object.fromEntries(Object.entries(d.lines).filter(([id]) => !mine.has(id))) }));
    if (tab === 'picked') setTab('all');
    setNotice({
      tone: 'ok',
      text: tr`Tozalandi.`,
      action: {
        label: tr`Qaytarish`,
        run: () => {
          setDraft(() => before);
          setNotice(null);
        },
      },
    });
  }

  async function save() {
    if (!filled.length || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await api.recordBatch({
        type: 'received',
        date,
        items: filled.map(({ v, line }) => ({ variantId: v.id, quantity: Number(line.qty), ...(cost && line.cost ? { cost: Number(line.cost) } : {}) })),
      });
      const ids = result.movements.map((m) => m.id);
      // Qaytarilsa tannarx ham avvalgi holatiga qaytadi.
      const oldCosts = filled.filter(({ v, line }) => cost && line.cost && Number(line.cost) !== v.costPrice).map(({ v }) => ({ variantId: v.id, costPrice: v.costPrice }));
      for (const { v } of lines) removeLine(v.id);
      setDraftDate(null);
      onClose();
      toast.show({
        tone: 'ok',
        message: tr`Omborga qo'shildi: ${num(units)} dona, ${num(filled.length)} ta SKU`,
        action: {
          label: tr`Qaytarish`,
          run: async () => {
            await api.voidBatch(ids);
            if (oldCosts.length) await api.updatePrices(oldCosts);
            return tr`Avvalgi holatga qaytarildi`;
          },
        },
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  async function fromFile(f: File) {
    try {
      const parsed = parseImport(await readSheet(f), products, cost ? ['qty', 'cost'] : ['qty']);
      let added = 0;
      for (const { variant: v, values } of parsed.rows) {
        if (!values.qty) continue;
        const patch: Partial<DraftLine> = { qty: String(values.qty) };
        if (values.cost != null && values.cost !== v.pricing.cost) patch.cost = String(values.cost);
        addLine(v.id, patch);
        added++;
      }
      const skipped = [...parsed.invalid, ...parsed.unmatched];
      if (added) {
        setQuery('');
        setTab('picked');
      }
      setNotice({
        tone: added && !skipped.length ? 'ok' : 'warn',
        text: added ? tr`Fayldan ${num(added)} ta SKU olindi${skipped.length ? tr`, ${num(skipped.length)} ta qator tanilmadi` : ''}.` : tr`Faylda soni yozilgan qator topilmadi. «Soni» ustunini to'ldiring.`,
        details: skipped.length ? skipped : undefined,
      });
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  }

  function template() {
    const rows = products.flatMap((p) => activeVariants(p).map((v) => [p.name, v.attributes.length ? variantName(v) : null, v.code, v.barcode, v.stock.own, null, ...(cost ? [v.pricing.cost] : [])]));
    const columns = [
      [tr`Mahsulot`, 48],
      ['SKU', 28],
      [tr`Artikul`, 26],
      [tr`Shtrix-kod`, 16],
      [tr`Omborimda`, 12],
      [tr`Soni`, 10],
      ...(cost ? [[tr`Tannarx`, 12] as const] : []),
    ] as const;
    downloadBlob(writeXlsx([{ name: tr`Kirim`, columns: columns.map(([header, width]) => ({ header, width })), rows }]), 'sellerbox-kirim-namuna.xlsx');
  }

  const row = (p: ProductWithStock, v: VariantWithStock, single: boolean) => (
    <Row key={v.id} name={single ? p.name : variantName(v)} image={single ? p.image : v.image} shop={single ? shopName?.(p.shopId) : undefined} v={v} line={draft.lines[v.id]} sku={!single} onAdd={() => add(v.id)} onEnter={toSearch} />
  );

  return (
    <dialog
      ref={ref}
      className="dialog receive-dialog"
      onClose={onClose}
      aria-labelledby="receive-title"
      // Fon bosilsa yopiladi: yozilganlar saqlanib turadi.
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="receive-dialog__top">
        <div className="dialog__header">
          <h2 id="receive-title" className="dialog__title">{tr`Omborga qo'shish`}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <label className="search">
          <Icon name="search" size={20} className="search__icon" />
          <span className="visually-hidden">{tr`Qidirish`}</span>
          <input
            ref={search}
            type="search"
            value={query}
            placeholder={tr`Kelgan tovar nomi, rangi yoki artikuli`}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(e) => {
              setQuery(e.target.value);
              setOpened(new Set());
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const only = groups.length === 1 && groups[0]!.variants.length === 1 ? groups[0]!.variants[0]! : null;
              if (!only) ref.current?.querySelector<HTMLButtonElement>('.receive-list button')?.focus();
              else if (draft.lines[only.id]) setFocus(only.id);
              else add(only.id);
            }}
          />
        </label>
        <div className="period__modes receive-tabs" role="radiogroup" aria-label={tr`Qaysi tovarlar`}>
          {(
            [
              ['all', tr`Hammasi`, null],
              ['low', tr`Tugayapti`, lowCount],
              ['picked', tr`Tanlangan`, lines.length],
            ] as const
          ).map(([id, label, n]) => (
            <button key={id} type="button" role="radio" aria-checked={tab === id} className="period__mode" onClick={() => setTab(id)}>
              {label}
              {n !== null && <span className="segmented__count">{num(n)}</span>}
            </button>
          ))}
        </div>
        {notice && (
          <div className={`receive-notice receive-notice--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
            <span>
              {notice.text}{' '}
              {notice.action && (
                <button type="button" className="text-link" onClick={notice.action.run}>
                  {notice.action.label}
                </button>
              )}
            </span>
            {notice.details && (
              <details>
                <summary>{tr`Qaysilari`}</summary>
                <ul>
                  {notice.details.slice(0, 30).map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </details>
            )}
            <button type="button" className="icon-btn" onClick={() => setNotice(null)} aria-label={tr`Xabarni yopish`}>
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </div>

      <div className="receive-dialog__list">
        {groups.length === 0 ? (
          <Empty title={searching ? tr`"${query}" topilmadi` : tab === 'picked' ? tr`Hali tovar tanlanmagan` : tr`Bunday tovar yo'q`}>
            {searching ? tr`Nomning bir qismini yoki artikulni yozib ko'ring.` : tab === 'picked' ? tr`Kelgan tovar yonidagi + tugmasini bosing.` : undefined}
          </Empty>
        ) : (
          <ul className="receive-list" role="list">
            {groups.map(({ p, variants }) => {
              const all = activeVariants(p);
              if (all.length === 1) return row(p, variants[0]!, true);
              // Qidiruv va filtrda mos SKU'lar darrov ko'rinadi; bosilsa — teskarisi.
              const isOpen = (searching || tab !== 'all') !== opened.has(p.id);
              const sum = all.reduce((s, v) => s + (Number(draft.lines[v.id]?.qty) || 0), 0);
              return (
                <li key={p.id} className="receive-group">
                  <button
                    type="button"
                    className="receive-row receive-row--group"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpened((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(p.id)) next.add(p.id);
                        return next;
                      })
                    }
                  >
                    <Thumb src={p.image} />
                    <span className="receive-row__text">
                      <span className="receive-row__name clamp-2">{p.name}</span>
                      <span className="receive-row__meta">{[shopName?.(p.shopId), tr`${num(all.length)} ta SKU`].filter(Boolean).join(' · ')}</span>
                    </span>
                    {sum > 0 && <b className="receive-row__sum">+{num(sum)}</b>}
                    <span className={`stock-row__chevron${isOpen ? ' is-open' : ''}`} aria-hidden="true">
                      <Icon name="expand" size={20} />
                    </span>
                  </button>
                  {isOpen && <ul role="list">{variants.map((v) => row(p, v, false))}</ul>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="receive-dialog__foot">
        {lines.length > 0 ? (
          <div className="receive-foot__info">
            <label className="receive-date">{tr`Kelgan kuni`}<span>
                <input type="date" value={date} max={todayIso()} onChange={(e) => e.target.value && e.target.value <= todayIso() && setDraftDate(e.target.value === todayIso() ? null : e.target.value)} />
                <span aria-hidden="true">{date === todayIso() ? tr`Bugun` : formatDateLabel(date, todayIso())}</span>
              </span>
            </label>
            <button type="button" className="text-link" onClick={clear} disabled={saving}>{tr`Tozalash`}</button>
          </div>
        ) : (
          <p className="receive-foot__file">{tr`Ro'yxat Excel'da bo'lsa: `}<button type="button" className="text-link" onClick={() => file.current?.click()}>{tr`faylni tanlash`}</button>
            <button type="button" className="text-link" onClick={template}>{tr`namuna olish`}</button>
          </p>
        )}
        <input
          ref={file}
          type="file"
          accept={SHEET_ACCEPT}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void fromFile(f);
          }}
        />
        <button type="button" className="btn btn--primary receive-save" onClick={save} disabled={!filled.length || saving}>
          {saving ? tr`Saqlanmoqda…` : filled.length ? tr`${num(units)} donani qo'shish` : tr`Qo'shish`}
        </button>
      </div>
    </dialog>
  );
}

/** Bitta SKU: + bosilsa — son va (ixtiyoriy) tannarx shu qatorning o'zida. */
function Row({ name, image, shop, v, line, sku, onAdd, onEnter }: { name: string; image: string | null; shop?: string; v: VariantWithStock; line?: DraftLine; sku: boolean; onAdd: () => void; onEnter: (e: KeyboardEvent<HTMLInputElement>) => void }) {
  const { cost } = useShop();
  const n = Number(line?.qty) || 0;
  return (
    <li className={`receive-row${sku ? ' receive-row--sku' : ''}${line ? ' is-added' : ''}`}>
      <Thumb src={image} />
      <span className="receive-row__text">
        <span className="receive-row__name clamp-2">{name}</span>
        <span className="receive-row__meta">
          {shop && `${shop} · `}
          {n > 0 ? (
            <>{tr`Omborda ${num(v.stock.own)}, bo'ladi `}<b>{num(v.stock.own + n)}</b>
            </>
          ) : (
            tr`Omborda ${num(v.stock.own)}`
          )}
        </span>
      </span>
      {line ? (
        <span className="stepper">
          <button type="button" className="stepper__btn" onClick={() => (n <= 1 ? removeLine(v.id) : updateLine(v.id, { qty: String(n - 1) }))} aria-label={n <= 1 ? tr`${name}: olib tashlash` : tr`${name}: bitta kamaytirish`}>
            <Icon name={n <= 1 ? 'trash' : 'minus'} size={16} />
          </button>
          <input
            id={`receive-qty-${v.id}`}
            className="stepper__input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            aria-label={tr`${name}: nechta keldi`}
            value={line.qty}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={onEnter}
            onBlur={() => n === 0 && removeLine(v.id)}
            onChange={(e) => updateLine(v.id, { qty: digits(e.target.value, 6) })}
          />
          <button type="button" className="stepper__btn" onClick={() => updateLine(v.id, { qty: String(n + 1) })} aria-label={tr`${name}: bitta ko'paytirish`}>
            <Icon name="plus" size={16} />
          </button>
        </span>
      ) : (
        <button type="button" className="receive-add" onClick={onAdd} aria-label={tr`${name}: qo'shish`}>
          <Icon name="plus" size={20} />
        </button>
      )}
      {line && cost && (
        <label className="receive-cost">{tr`Tannarxi, 1 dona`}<input
            className="stock-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            placeholder={v.pricing.cost !== null ? money(v.pricing.cost) : tr`so'm`}
            value={line.cost ? money(Number(line.cost)) : ''}
            onKeyDown={onEnter}
            onChange={(e) => updateLine(v.id, { cost: digits(e.target.value, 9) })}
          />
        </label>
      )}
    </li>
  );
}
