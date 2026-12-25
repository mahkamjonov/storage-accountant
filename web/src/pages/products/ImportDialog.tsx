// Excel'dan yuklash (Ombor sahifasi): tannarx, narx va omborimdagi son.
// 1) fayl tanlanadi (yoki sudrab tashlanadi) → 2) nima o'zgarishi ko'rsatiladi → 3) "Qo'llash". Hech narsa so'roqsiz yozilmaydi.
// Omborimdagi son "sanab tuzatish" sifatida yoziladi (tarixda ko'rinadi, bekor qilsa bo'ladi).
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { ProductWithStock } from '../../../../domain/index.ts';
import { api, type PriceItem } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { useToast } from '../../components/Toast.tsx';
import { useShop } from '../../shop.tsx';
import { money, num, variantName } from '../../format.ts';
import { readSheet } from '../../xlsx.ts';
import { uzumPriced, diffImport, ImportError, parseImport, type Change, type ParsedImport } from './excel.ts';

export const SHEET_ACCEPT = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';

/** Fayl tanlash maydoni: bosish yoki sudrab tashlash. */
export function FileDrop({ onFile, busy, hint }: { onFile: (f: File) => void; busy?: boolean; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };
  return (
    <div
      className={`file-drop${over ? ' is-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <Icon name="upload" size={24} className="file-drop__icon" />
      <button type="button" className="btn btn--secondary" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? tr`O'qilmoqda…` : tr`Faylni tanlash`}
      </button>
      <span className="file-drop__hint">{tr`yoki shu yerga sudrab tashlang · .xlsx, .csv`}</span>
      <p className="file-drop__note">{hint}</p>
      <input
        ref={input}
        type="file"
        accept={SHEET_ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </div>
  );
}

const fmt = (n: number | null) => (n === null ? '—' : money(n));

export function ImportDialog({ open, products, onClose }: { open: boolean; products: ProductWithStock[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const { cost } = useShop();
  const [file, setFile] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [withCounts, setWithCounts] = useState(true);
  /** Yangi tannarx oldingi sotuvlarga ham (xato tuzatish). */
  const [forAll, setForAll] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setFile(null);
      setParsed(null);
      setError(null);
      setSaving(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  async function load(f: File) {
    setReading(true);
    setError(null);
    try {
      const rows = await readSheet(f);
      setParsed(parseImport(rows, products, cost ? ['own', 'cost', 'price'] : ['own']));
      setFile(f.name);
      setWithCounts(true);
      setForAll(false);
    } catch (e) {
      setParsed(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  }

  const changes: Change[] = parsed ? diffImport(parsed) : [];
  const costN = changes.filter((c) => c.cost).length;
  const priceN = changes.filter((c) => c.price).length;
  const recostN = changes.filter((c) => c.cost && c.cost.from !== null).length;
  const fromUzum = parsed ? uzumPriced(parsed) : 0;
  const ownN = changes.filter((c) => c.own).length;
  const applied = changes.filter((c) => c.cost || c.price || (withCounts && c.own));

  async function apply() {
    if (!applied.length || saving) return;
    setSaving(true);
    try {
      const prices = applied.filter((c) => c.cost || c.price);
      const counts = withCounts ? applied.filter((c) => c.own) : [];
      const undoPrices: PriceItem[] = prices.map((c) => ({
        variantId: c.row.variant.id,
        ...(c.cost ? { costPrice: c.cost.from } : {}),
        ...(c.price ? { salePrice: c.price.from } : {}),
      }));
      if (prices.length) {
        const saved = await api.updatePrices(
          prices.map((c) => ({
            variantId: c.row.variant.id,
            ...(c.cost ? { costPrice: c.cost.to, ...(forAll ? { costForAll: true } : {}) } : {}),
            ...(c.price ? { salePrice: c.price.to } : {}),
          })),
        );
        for (const u of undoPrices) {
          const costHistory = saved.costHistory?.[u.variantId];
          if (costHistory) u.costHistory = costHistory;
        }
      }
      let movementIds: string[] = [];
      if (counts.length) {
        try {
          const r = await api.recordBatch({
            type: 'adjustment',
            location: 'own',
            note: file ? tr`Excel: ${file}` : 'Excel',
            items: counts.map((c) => ({ variantId: c.row.variant.id, counted: c.own!.to })),
          });
          movementIds = r.movements.map((m) => m.id);
        } catch (e) {
          // Narxlar yozildi, sonlar yozilmadi — buni aniq aytamiz.
          if (prices.length) {
            throw new Error(tr`Narxlar yangilandi, lekin sonlar yozilmadi: ${e instanceof Error ? e.message : String(e)}`);
          }
          throw e;
        }
      }
      const parts = [
        prices.length ? tr`${num(prices.length)} ta SKU narxi` : '',
        counts.length ? tr`${num(counts.length)} ta SKU soni` : '',
      ].filter(Boolean);
      toast.show({
        tone: 'ok',
        message: tr`Yangilandi: ${parts.join(', ')}`,
        action: {
          label: tr`Bekor qilish`,
          run: async () => {
            if (movementIds.length) await api.voidBatch(movementIds);
            if (undoPrices.length) await api.updatePrices(undoPrices);
            return tr`Bekor qilindi`;
          },
        },
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog dialog--wide" onClose={onClose} onCancel={onClose} aria-labelledby="import-title">
      <div className="dialog__header">
        <h2 id="import-title" className="dialog__title">{tr`Excel'dan yuklash`}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}>
          <Icon name="close" size={20} />
        </button>
      </div>

      {!parsed ? (
        <>
          <ol className="steps">
            <li>{tr`«Excel'ga yuklab olish» bilan jadvalni oling.`}</li>
            <li>
              {cost ? <><b>{tr`Tannarx`}</b>, <b>{tr`Narx`}</b>{tr` yoki `}<b>{tr`Omborimda`}</b>{tr` ustunlarini o'zgartiring.`}</> : <><b>{tr`Omborimda`}</b>{tr` ustunini o'zgartiring.`}</>}</li>
            <li>{tr`Faylni shu yerga yuklang — nima o'zgarishini ko'rib, keyin tasdiqlaysiz.`}</li>
          </ol>
          <FileDrop
            onFile={load}
            busy={reading}
            hint={tr`Boshqa fayl ham bo'ladi: «Artikul» (yoki «Shtrix-kod») va kerakli ustunlar bo'lsa yetarli.`}
          />
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="dialog__lead">
            <Icon name="check" size={16} />{tr` ${file ?? ''} · ${num(parsed.rows.length)} ta SKU topildi`}</p>

          {changes.length === 0 ? (
            <p className="notice notice--muted">{tr`Fayldagi qiymatlar hozirgisi bilan bir xil — o'zgaradigan narsa yo'q.`}</p>
          ) : (
            <>
              <div className="import-summary">
                {costN > 0 && <span className="chip">{tr`Tannarx: ${num(costN)} ta`}</span>}
                {priceN > 0 && <span className="chip">{tr`Narx: ${num(priceN)} ta`}</span>}
                {ownN > 0 && (
                  <label className={`chip chip--check${withCounts ? ' is-on' : ''}`}>
                    <input type="checkbox" checked={withCounts} onChange={(e) => setWithCounts(e.target.checked)} />{tr`Omborimdagi son: ${num(ownN)} ta`}</label>
                )}
              </div>
              {ownN > 0 && withCounts && (
                <p className="import-note">{tr`Son «sanab tuzatish» sifatida yoziladi — tarixda ko'rinadi, kerak bo'lsa bekor qilasiz.`}</p>
              )}
              {recostN > 0 && (
                <label className="stock-save__all">
                  <input type="checkbox" checked={forAll} onChange={(e) => setForAll(e.target.checked)} />
                  <span>{tr`Oldingi sotuvlar ham yangi tannarxda hisoblansin (xatoni tuzatayotgan bo'lsangiz). Belgilanmasa, bugundan boshlab.`}</span>
                </label>
              )}
              <div className="import-table" role="table" aria-label={tr`O'zgarishlar`}>
                <div className="import-table__row import-table__row--head" role="row">
                  <span role="columnheader">SKU</span>
                  <span role="columnheader">{tr`Tannarx`}</span>
                  <span role="columnheader">{tr`Narx`}</span>
                  <span role="columnheader">{tr`Omborimda`}</span>
                </div>
                {changes.slice(0, 300).map((c) => (
                  <div key={c.row.variant.id} className="import-table__row" role="row">
                    <span role="cell" className="import-table__name">
                      <span className="import-table__title">{c.row.product.name}</span>
                      <span className="import-table__sub">
                        {[c.row.variant.attributes.length ? variantName(c.row.variant) : '', c.row.variant.code].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Diff role="cell" from={c.cost?.from} to={c.cost?.to} label={tr`Tannarx`} />
                    <Diff role="cell" from={c.price?.from} to={c.price?.to} label={tr`Narx`} />
                    <Diff role="cell" from={c.own?.from} to={withCounts ? c.own?.to : undefined} label={tr`Omborimda`} count />
                  </div>
                ))}
              </div>
            </>
          )}

          {fromUzum > 0 && <p className="import-note">{tr`${num(fromUzum)} ta SKU'da fayldagi narx yozilmaydi: ular Uzumdagi narxda hisoblanadi. Narxni Uzum kabinetida o'zgartiring.`}</p>}

          {(parsed.unmatched.length > 0 || parsed.invalid.length > 0) && (
            <details className="import-warn">
              <summary>{tr`${[
                  parsed.unmatched.length ? tr`${num(parsed.unmatched.length)} ta qator SKU'ga mos kelmadi` : '',
                  parsed.invalid.length ? tr`${num(parsed.invalid.length)} ta qiymat noto'g'ri` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')} — o'tkazib yuboriladi`}</summary>
              <ul>
                {[...parsed.invalid, ...parsed.unmatched].slice(0, 50).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </details>
          )}

          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog__actions">
            <button type="button" className="btn btn--secondary" onClick={() => setParsed(null)} disabled={saving}>{tr`Boshqa fayl`}</button>
            <button type="button" className="btn btn--primary" onClick={apply} disabled={!applied.length || saving}>
              {saving ? tr`Yozilmoqda…` : applied.length ? tr`Qo'llash · ${num(applied.length)} ta SKU` : tr`Qo'llash`}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

function Diff({ from, to, label, count, role }: { from?: number | null; to?: number; label: string; count?: boolean; role: string }) {
  if (to === undefined) return <span role={role} className="import-table__same" aria-label={tr`${label}: o'zgarmaydi`} />;
  const f = (n: number | null | undefined) => (n === undefined ? '' : count ? num(n ?? 0) : fmt(n));
  return (
    <span role={role} className="import-table__diff" aria-label={`${label}: ${f(from)} → ${f(to)}`}>
      <s>{f(from)}</s>
      <b>{f(to)}</b>
    </span>
  );
}
