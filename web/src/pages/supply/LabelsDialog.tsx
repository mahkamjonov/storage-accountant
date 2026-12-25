// QR nakleykalarni chop etish: o'lchamlar Uzumniki, tanlangani eslab qolinadi, soni nakladnoydan olinadi, nakleyka oldindan ko'rinadi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import type { LabelType } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { ErrorBox, Loading } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { useAsync } from '../../hooks.ts';
import { Label, Pic, type GoodsGroup } from './bits.tsx';
import { canPrint, printPdf } from './pdf.ts';

const KEY = 'slotbox.label';
const remembered = () => {
  try {
    return Number(localStorage.getItem(KEY));
  } catch {
    return 0;
  }
};
const mm = (n: number) => String(n).replace('.', ',');
export const sizeText = (t: LabelType) => (t.length && t.width ? `${mm(t.length)} × ${mm(t.width)}` : t.title);

export function LabelsDialog({ shopId, number, goods, onPrinted, onClose }: { shopId: string; number: string; goods: GoodsGroup[]; onPrinted: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const items = goods.flatMap((p) => p.items);
  const types = useAsync(() => api.labelTypes(), []);
  const [picked, setPicked] = useState(remembered);
  const [count, setCount] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, i.qty])));
  const [shown, setShown] = useState(items[0]!);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);
  const list = types.data?.types ?? [];
  const type = list.find((t) => t.id === picked) ?? list.find((t) => t.thermal) ?? list[0];
  const total = Object.values(count).reduce((a, b) => a + b, 0);
  const set = (id: string, n: number) => setCount((c) => ({ ...c, [id]: Math.max(0, Math.min(9999, n || 0)) }));
  const groups = [[tr`Termoprinter`, list.filter((t) => t.thermal)], [tr`Oddiy printer, A4`, list.filter((t) => !t.thermal)]] as const;

  async function print() {
    if (!type) return;
    setBusy(true);
    setError(null);
    try {
      const lines = items.filter((i) => count[i.id]! > 0).map((i) => ({ variantId: i.id, quantity: count[i.id]! }));
      for (let part = 0, parts = 1; part < parts; part++) {
        const r = await api.labels(shopId, { typeId: type.id, lines, part });
        parts = r.parts;
        // Uzum bir faylga 100 tadan sig'diradi: ko'p bo'lsa, hammasi fayl bo'lib tushadi.
        printPdf(r.pdf, `qr-nakleyka-${number}${parts > 1 ? `-${part + 1}` : ''}.pdf`, part === 0 && parts === 1);
      }
      onPrinted();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog labels" onClose={onClose} aria-labelledby="labels-title">
      <div className="labels__view">
        <Label code={shown.code} barcode={shown.barcode} length={type?.length ?? 0} width={type?.width ?? 0} />
        {type && <span>{tr`${sizeText(type)} mm`}</span>}
      </div>
      <div className="labels__body">
        <div className="dialog__header">
          <h2 id="labels-title" className="dialog__title">{tr`QR nakleykalar`}</h2>
          <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
        </div>
        {types.error ? (
          <ErrorBox error={types.error} onRetry={types.reload} />
        ) : !types.data ? (
          <Loading />
        ) : (
          groups.map(([name, sizes]) => sizes.length > 0 && (
            <fieldset key={name} className="labels__sizes">
              <legend>{name}</legend>
              {sizes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={type?.id === t.id}
                  onClick={() => {
                    setPicked(t.id);
                    try {
                      localStorage.setItem(KEY, String(t.id));
                    } catch {
                      // eslab qolinmasa ham ishlayveradi
                    }
                  }}
                >
                  {sizeText(t)}
                </button>
              ))}
            </fieldset>
          ))
        )}
        <ul role="list" className="labels__list">
          {items.map((i) => (
            <li key={i.id} onPointerEnter={() => setShown(i)} onFocus={() => setShown(i)}>
              <Pic src={i.image} />
              <span>{i.name}</span>
              <span className="labels__count">
                <button type="button" aria-label={tr`${i.name}: bitta kam`} onClick={() => set(i.id, count[i.id]! - 1)}><Icon name="minus" size={16} /></button>
                <input inputMode="numeric" aria-label={tr`${i.name}: nechta nakleyka`} value={count[i.id]} onChange={(e) => set(i.id, Number(e.target.value.replace(/\D/g, '')))} />
                <button type="button" aria-label={tr`${i.name}: bitta ko'p`} onClick={() => set(i.id, count[i.id]! + 1)}><Icon name="plus" size={16} /></button>
              </span>
            </li>
          ))}
        </ul>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <button type="button" className="btn btn--primary labels__print" disabled={!total || !type || busy} onClick={() => void print()}>
          <Icon name={canPrint() ? 'print' : 'download'} size={20} />
          {busy ? tr`Tayyorlanmoqda…` : canPrint() ? tr`${num(total)} ta nakleyka chop etish` : tr`${num(total)} ta nakleyka yuklab olish`}
        </button>
      </div>
    </dialog>
  );
}
