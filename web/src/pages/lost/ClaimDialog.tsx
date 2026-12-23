// "Uzumdan pulini so'rash": da'vo fayli va keyin nima qilish kerakligi, 4 qadam.
import { useEffect, useRef, useState } from 'react';
import { MIN_CLAIM, type LostSku } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { money, num } from '../../format.ts';
import { downloadBlob } from '../../xlsx.ts';
import { claimFile } from './claimFile.ts';
import { sumOf, unitsIn } from './model.ts';

export function ClaimDialog({ open, skus, date, onSent, onClose }: { open: boolean; skus: LostSku[]; date: string; onSent: () => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<'file' | 'sent' | null>(null);
  const [taken, setTaken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setTaken(false);
      setError(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const sum = sumOf(skus, 'open');
  const noBarcode = skus.filter((s) => unitsIn(s, 'open') > 0 && !s.barcode).length;

  async function run(what: 'file' | 'sent', job: () => Promise<void>) {
    if (busy) return;
    setBusy(what);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog ref={ref} className="dialog dialog--claim" onClose={onClose} onCancel={onClose} aria-labelledby="claim-title">
      <div className="dialog__header">
        <h2 id="claim-title" className="dialog__title">
          Uzumdan pulini so'rash
        </h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Yopish">
          <Icon name="close" size={20} />
        </button>
      </div>
      {sum.money < MIN_CLAIM && (
        <p className="calc-todo">Uzum {money(MIN_CLAIM)} so'mdan kam da'voni qabul qilmaydi. Hozircha {money(sum.money)} so'm yig'ilgan.</p>
      )}
      <ol className="invoice-steps">
        <li>
          <strong>Da'vo faylini yuklab oling</strong>
          <p>
            Uzum shabloni, ichida {num(sum.skus)} ta SKU: shtrix-kodi, nechta yo'qolgani va summasi. Ismingiz, INN va hisob raqamingizni o'zingiz yozasiz.
          </p>
          <div className="invoice-file">
            <button
              type="button"
              className={`btn ${taken ? 'btn--secondary' : 'btn--primary'}`}
              disabled={busy !== null || sum.units === 0}
              onClick={() =>
                run('file', async () => {
                  const { blob, filename } = await claimFile(skus, date);
                  downloadBlob(blob, filename);
                  setTaken(true);
                })
              }
            >
              <Icon name={taken ? 'check' : 'download'} size={18} />
              {busy === 'file' ? 'Tayyorlanmoqda…' : taken ? 'Qayta yuklab olish' : 'Faylni yuklab olish'}
            </button>
            {sum.unpriced > 0 && <p className="invoice-file__note is-warn">{num(sum.unpriced)} donaning narxi noma'lum. Fayldagi bo'sh kataklarni o'zingiz to'ldiring.</p>}
            {noBarcode > 0 && <p className="invoice-file__note is-warn">{num(noBarcode)} ta SKU'ning shtrix-kodi yo'q, uni o'zingiz yozing.</p>}
          </div>
        </li>
        <li>
          <strong>Uzumga yuboring</strong>
          <p>Menejeringizga yoki Uzum Biznes yordamiga.</p>
        </li>
        <li>
          <strong>Qo'shimcha kelishuvni topshiring</strong>
          <p>Uzum bergan kelishuvni imzolab, bosh ofisiga olib borasiz.</p>
        </li>
        <li>
          <strong>Javobni kuting</strong>
          <p>Uzum tovarni omboridan qidiradi. Topilmasa, pulini to'laydi. Bu 2–3 oygacha cho'zilishi mumkin.</p>
        </li>
      </ol>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="btn btn--secondary claim-sent" disabled={busy !== null || sum.units === 0} onClick={() => run('sent', onSent)}>
        {busy === 'sent' ? 'Saqlanmoqda…' : "Da'voni yubordim"}
      </button>
    </dialog>
  );
}
