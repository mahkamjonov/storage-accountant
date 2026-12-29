// Oldin hal bo'lgan da'volar. Uzum to'langan da'volarni API orqali bermaydi, shuning uchun sotuvchi bir marta aytadi:
// eski da'vo faylini tashlaydi yoki sanasini yozadi. Saqlashdan oldin nechta dona belgilanishi ko'rsatiladi.
import { DayField } from '../../components/Calendar.tsx';
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useId, useRef, useState } from 'react';
import type { LostSku } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import { readOldClaim } from './claimFile.ts';
import { settleRows, settleUntil, type ClaimMark, type OldClaimRow } from './model.ts';

export function SettledDialog({ open, skus, today, onSave, onClose }: { open: boolean; skus: LostSku[]; today: string; onSave: (marks: ClaimMark[]) => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [way, setWay] = useState<'file' | 'date'>('file');
  const [file, setFile] = useState<{ name: string; rows: OldClaimRow[] } | null>(null);
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setFile(null);
      setDay('');
      setError(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const open_ = skus.reduce((n, s) => n + s.lost - s.claim.done, 0);
  const byFile = file ? settleRows(skus, file.rows) : null;
  const marks = way === 'file' ? (byFile?.marks ?? []) : day && day <= today ? settleUntil(skus, day) : [];
  const units = marks.reduce((n, m) => n + m.done - (skus.find((s) => s.skuId === m.skuId && s.scheme === m.scheme)?.claim.done ?? 0), 0);
  const chosen = way === 'file' ? file !== null : Boolean(day && day <= today);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    setFile(null);
    try {
      setFile({ name: f.name, rows: await readOldClaim(f) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function save() {
    if (busy || marks.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(marks);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog dialog--settled" onClose={onClose} onCancel={onClose} aria-labelledby={`${id}-title`}>
      <div className="dialog__header">
        <h2 id={`${id}-title`} className="dialog__title">{tr`Oldin hal bo'lgan da'volar`}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}>
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="settled">
        <p>{tr`Uzum to'lagan yoki topib bergan tovarlar qayta sanalmaydi. Uzum bu ro'yxatni saytlarga bermaydi, shuning uchun bir marta ko'rsatib qo'ying.`}</p>
        <div className="segmented segmented--fill" role="radiogroup" aria-label={tr`Qanday ko'rsatasiz`}>
          {(['file', 'date'] as const).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={way === w} className={`segmented__option${way === w ? ' is-active' : ''}`} onClick={() => setWay(w)}>
              {w === 'file' ? tr`Da'vo fayli bilan` : tr`Sana bilan`}
            </button>
          ))}
        </div>
        {way === 'file' ? (
          <div className="field">
            <label className="btn btn--secondary settled__file">
              <Icon name={file ? 'check' : 'upload'} size={18} />
              <span>{file ? file.name : tr`Eski da'vo faylini tanlash`}</span>
              <input
                type="file"
                className="visually-hidden"
                accept=".docx"
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <span className="field-hint">{tr`Uzumga yuborgan Word (.docx) faylingiz. Shtrix-kod va sonlar undan olinadi, fayl hech qayerga yuborilmaydi.`}</span>
          </div>
        ) : (
          <div className="field">
            <label className="field-label" htmlFor={`${id}-day`}>{tr`Oxirgi hal bo'lgan da'voni qachon yuborgansiz?`}</label>
            <DayField id={`${id}-day`} className="input settled__day" label={tr`Oxirgi da'vo yuborilgan kun`} max={today} value={day} onChange={setDay} />
            <span className="field-hint">{tr`Shu kungacha yo'qolgan bo'lishi mumkin bo'lgan hamma tovar hal bo'lgan deb belgilanadi. Fayl bo'lsa, u aniqroq.`}</span>
          </div>
        )}
        {chosen && (
          <div className="settled__result" role="status">
            <strong>{units > 0 ? tr`${num(units)} dona hal bo'lgan deb belgilanadi` : tr`Belgilanadigan tovar yo'q`}</strong>
            <span>{tr`Topilmagan bo'lib ${num(open_ - units)} dona qoladi.`}</span>
            {way === 'file' && byFile && byFile.unknown > 0 && <span>{tr`${num(byFile.unknown)} ta shtrix-kod yo'qolganlar ro'yxatida yo'q, o'tkazib yuborildi.`}</span>}
            {way === 'file' && byFile && byFile.over > 0 && <span>{tr`Faylda ${num(byFile.over)} dona ortiqcha: Uzum sonlarida buncha yo'qolgan tovar yo'q.`}</span>}
          </div>
        )}
        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn--primary" disabled={busy || units === 0} onClick={() => void save()}>
          {busy ? tr`Saqlanmoqda…` : tr`Hal bo'lgan deb belgilash`}
        </button>
      </div>
    </dialog>
  );
}
