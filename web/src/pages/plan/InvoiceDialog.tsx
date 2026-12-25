// Uzum uchun nakladnoy fayli: yuklab olish va uni Uzum kabinetida qayerga yuklash. Ko'p sotuvchi "fayldan" imkoniyatini bilmaydi,
// shuning uchun qadamlar doim ko'rinadi. Tannarxi yo'q SKU'larniki shu yerda so'raladi (Uzum uni majburiy qilgan).
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';
import { downloadBlob } from '../../xlsx.ts';
import { buildInvoices, invoiceFile, type Invoice } from './invoice.ts';
import { skuLabel, type PlanRow } from './model.ts';

const CABINET = 'https://seller.uzum.uz';

/** Tannarx kartochka bo'yicha bir marta so'raladi: SKU'lariniki odatda bir xil. */
function byProduct(rows: PlanRow[]): PlanRow[][] {
  const m = new Map<string, PlanRow[]>();
  for (const r of rows) m.set(r.product.id, [...(m.get(r.product.id) ?? []), r]);
  return [...m.values()];
}

const names = (rows: PlanRow[]) => rows.map((r) => [r.product.name, skuLabel(r)].filter(Boolean).join(', ')).join('; ');

export function InvoiceDialog({
  open,
  ship,
  shopName,
  date,
  onDone,
  onClose,
}: {
  open: boolean;
  ship: PlanRow[];
  shopName: (id: string) => string;
  date: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /** Yozilgan tannarxlar: kartochka id → so'm. */
  const [typed, setTyped] = useState<Record<string, number>>({});
  const [taken, setTaken] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setTyped({});
      setTaken([]);
      setError(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const base = buildInvoices(ship);
  const costs: Record<string, number> = {};
  for (const r of base.flatMap((i) => i.noCost)) if (typed[r.product.id]) costs[r.variant.id] = typed[r.product.id]!;
  const ready = buildInvoices(ship, costs);
  const many = base.length > 1;

  async function take(inv: Invoice, missing: PlanRow[]) {
    if (busy) return;
    setBusy(inv.shopId);
    setError(null);
    try {
      const { blob, filename } = invoiceFile(inv, shopName(inv.shopId), date);
      const items = missing.filter((r) => costs[r.variant.id]).map((r) => ({ variantId: r.variant.id, costPrice: costs[r.variant.id]! }));
      if (items.length) await api.updatePrices(items);
      downloadBlob(blob, filename);
      setTaken((t) => [...t, inv.shopId]);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog ref={ref} className="dialog dialog--wide" onClose={onClose} onCancel={onClose} aria-labelledby="invoice-title">
      <div className="dialog__header">
        <h2 id="invoice-title" className="dialog__title">{tr`Uzum uchun nakladnoy fayli`}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}>
          <Icon name="close" size={20} />
        </button>
      </div>
      <p className="invoice-lead">{tr`Tovarlarni Uzum kabinetida bittalab yozish shart emas. Shu faylni yuklasangiz, nakladnoy o'zi to'ladi.`}</p>

      <ol className="invoice-steps">
        <li>
          <strong>{many ? tr`Fayllarni yuklab oling, har do'konga alohida` : tr`Faylni yuklab oling`}</strong>
          {base.map((b, i) => {
            const inv = ready[i]!;
            const done = taken.includes(b.shopId);
            const left = inv.noCost.length;
            return (
              <div key={b.shopId} className="invoice-file">
                {many && <span className="invoice-file__shop">{shopName(b.shopId)}</span>}
                {b.noCost.length > 0 && (
                  <div className="invoice-costs">
                    <p>{tr`Uzum tannarxsiz tovarni qabul qilmaydi. 1 donasi sizga necha so'mga tushganini yozing:`}</p>
                    {byProduct(b.noCost).map((rows) => {
                      const p = rows[0]!.product;
                      return (
                        <label key={p.id} className="invoice-cost">
                          <span className="invoice-cost__name">
                            {p.name}
                            <small>{rows.length > 1 ? tr`${num(rows.length)} ta SKU, hammasiga bir xil` : skuLabel(rows[0]!)}</small>
                          </span>
                          <input
                            className="stock-input"
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder={tr`so'm`}
                            aria-label={tr`${p.name}: tannarxi, so'm`}
                            value={typed[p.id] ? money(typed[p.id]!) : ''}
                            disabled={busy !== null}
                            onChange={(e) => {
                              const n = Number(e.target.value.replace(/\D/g, '').slice(0, 9));
                              setTyped((t) => ({ ...t, [p.id]: n }));
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
                <button type="button" className={`btn ${done ? 'btn--secondary' : 'btn--primary'}`} disabled={!inv.lines.length || busy !== null} onClick={() => take(inv, b.noCost)}>
                  <Icon name={done ? 'check' : 'download'} size={18} />
                  {busy === b.shopId ? tr`Tayyorlanmoqda…` : done ? tr`Qayta yuklab olish` : tr`Faylni yuklab olish`}
                </button>
                <p className="invoice-file__note" aria-live="polite">{tr`Faylda ${num(inv.lines.length)} ta SKU, ${num(inv.units)} dona.`}{left > 0 && <b>{tr` Tannarxi yozilmagan ${num(left)} ta SKU kirmaydi.`}</b>}
                </p>
                {inv.noBarcode.length > 0 && <p className="invoice-file__note is-warn">{tr`Uzumdagi shtrix-kodi yo'q, faylga kirmaydi: ${names(inv.noBarcode)}.`}</p>}
              </div>
            );
          })}
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
        </li>
        <li>
          <strong>{tr`Uzum kabinetida «Ta'minlashlar» bo'limini oching`}</strong>
          {many && <p>{tr`Avval fayl qaysi do'konniki bo'lsa, o'sha do'konni tanlang.`}</p>}
          <a href={CABINET} target="_blank" rel="noopener noreferrer" className="text-link">{tr`Uzum kabinetini ochish`}</a>
        </li>
        <li>
          <strong>{tr`Yangi ta'minlashda «qo'lda» emas, «fayldan»ni tanlang`}</strong>
          <p>{tr`Yuklab olgan faylingizni shu yerga qo'ying.`}</p>
        </li>
        <li>
          <strong>{tr`Nakladnoyni tekshirib, tasdiqlang`}</strong>
          <p>{tr`Tovarlar, sonlar va tannarx fayldan o'zi to'ladi.`}</p>
        </li>
      </ol>
    </dialog>
  );
}
