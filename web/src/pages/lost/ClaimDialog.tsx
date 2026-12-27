// "Ariza uchun tayyor hisobot" oynasi: chapda ma'lumotlar va yuklab olish, o'ngda tayyor varaqning o'zi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useId, useRef, useState } from 'react';
import { cleanRequisites, EMPTY_REQUISITES, MIN_CLAIM, requisiteErrors, type LostScheme, type Requisites } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { compactMoney, money, num } from '../../format.ts';
import { downloadBlob } from '../../xlsx.ts';
import { claimFile, claimLines } from './claimFile.ts';
import { sumOf, unitsIn, type LostView } from './model.ts';
import { ReportSheet } from './ReportSheet.tsx';

const FIELDS: { id: keyof Requisites; label: string; hint: string; numeric?: boolean; max: number }[] = [
  { id: 'fullName', label: 'F.I.Sh.', hint: tr`Familiya, ism, sharif`, max: 120 },
  { id: 'company', label: tr`YaTT yoki MCHJ nomi`, hint: tr`Uzum shartnomangizdagidek`, max: 160 },
  { id: 'tin', label: tr`INN yoki PINFL`, hint: tr`9 yoki 14 ta raqam`, numeric: true, max: 20 },
  { id: 'account', label: tr`Hisob raqami`, hint: tr`20 ta raqam`, numeric: true, max: 30 },
  { id: 'mfo', label: 'MFO', hint: tr`5 ta raqam`, numeric: true, max: 8 },
];

export function ClaimDialog({ open, skus, scheme, date, onDownloaded, onSent, onClose }: { open: boolean; skus: LostView[]; scheme: string; date: string; onDownloaded: (items: { skuId: number; scheme: LostScheme; units: number }[]) => Promise<void>; onSent: () => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [saved, setSaved] = useState<Requisites | null>(null);
  const [form, setForm] = useState<Requisites>(EMPTY_REQUISITES);
  const [editing, setEditing] = useState(true);
  const [touched, setTouched] = useState<Partial<Record<keyof Requisites, boolean>>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'file' | 'sent' | null>(null);
  const [taken, setTaken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!open) {
      if (d.open) d.close();
      return;
    }
    if (!d.open) d.showModal();
    setTaken(false);
    setError(null);
    setTouched({});
    let alive = true;
    setLoading(true);
    api
      .requisites()
      .then(({ requisites }) => {
        if (!alive) return;
        setSaved(requisites);
        setForm(requisites ?? EMPTY_REQUISITES);
        setEditing(!requisites);
      })
      // Saqlangani o'qilmasa ham hisobot olinaveradi — ma'lumotlar qaytadan yoziladi.
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open]);

  const sum = sumOf(skus, 'open');
  const lines = open ? claimLines(skus) : [];
  const noBarcode = skus.filter((s) => unitsIn(s, 'open') > 0 && !s.barcode).length;
  const errors = requisiteErrors(form);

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

  async function download(who: Requisites | null) {
    const { blob, filename } = await claimFile(skus, date, who);
    downloadBlob(blob, filename);
    setTaken(true);
    // Fayl olindi; eslab qolinmasa ham xato emas — faqat keyin "Yubordingizmi?" deb so'ralmaydi.
    await onDownloaded(skus.filter((s) => unitsIn(s, 'open') > 0).map((s) => ({ skuId: s.skuId, scheme: s.scheme, units: unitsIn(s, 'open') }))).catch(() => {});
  }

  function submit() {
    if (Object.keys(errors).length > 0) {
      setTouched({ fullName: true, company: true, tin: true, account: true, mfo: true });
      const first = FIELDS.find((f) => errors[f.id]);
      if (first) document.getElementById(`${id}-${first.id}`)?.focus();
      return;
    }
    void run('file', async () => {
      let who = cleanRequisites(form);
      if (editing) {
        who = (await api.saveRequisites(who)).requisites ?? who;
        setSaved(who);
        setForm(who);
        setEditing(false);
      }
      await download(who);
    });
  }

  return (
    <dialog ref={ref} className="dialog dialog--report" onClose={onClose} onCancel={onClose} aria-labelledby={`${id}-title`}>
      <div className="dialog__header">
        <h2 id={`${id}-title`} className="dialog__title">{tr`Ariza uchun tayyor hisobot`}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}>
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="report">
        <div className="report__main">
          <p className="report__sum">{tr`${scheme}: ${num(sum.units)} dona, ${num(sum.skus)} ta SKU, taxminan ${compactMoney(sum.money)} so'm.`}</p>
          {sum.money < MIN_CLAIM && (
            <p className="calc-todo">{tr`Uzum ${money(MIN_CLAIM)} so'mdan kam da'voni qabul qilmaydi. Hozircha ${money(sum.money)} so'm yig'ilgan.`}</p>
          )}

          {loading ? (
            <p className="report__loading" role="status">
              <span className="spinner" aria-hidden="true" />{tr` Ma'lumotlaringiz ochilyapti…`}</p>
          ) : editing ? (
            <form
              id={`${id}-form`}
              className="report__form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <p>{tr`Bir marta yozasiz, keyingi arizalarga o'zi qo'yiladi. Uzum bu ma'lumotni saytlarga bermaydi.`}</p>
              {FIELDS.map((f) => {
                const bad = touched[f.id] ? errors[f.id] : undefined;
                return (
                  <div key={f.id} className={`field report__field report__field--${f.id}`}>
                    <label className="field-label" htmlFor={`${id}-${f.id}`}>
                      {f.label}
                    </label>
                    <input
                      id={`${id}-${f.id}`}
                      className="input"
                      value={form[f.id]}
                      maxLength={f.max}
                      inputMode={f.numeric ? 'numeric' : undefined}
                      autoComplete={f.id === 'fullName' ? 'name' : 'off'}
                      aria-required="true"
                      aria-invalid={bad ? true : undefined}
                      aria-describedby={`${id}-${f.id}-hint`}
                      onChange={(e) => setForm({ ...form, [f.id]: e.target.value })}
                      onBlur={() => form[f.id] && setTouched((t) => ({ ...t, [f.id]: true }))}
                    />
                    <span id={`${id}-${f.id}-hint`} className={bad ? 'field-error' : 'field-hint'}>
                      {bad ?? f.hint}
                    </span>
                  </div>
                );
              })}
            </form>
          ) : (
            <div className="report__who">
              <p>
                <strong>{form.fullName}</strong>
                <span>{form.company}</span>
              </p>
              <button type="button" className="text-link" onClick={() => setEditing(true)}>{tr`O'zgartirish`}</button>
            </div>
          )}

          <div className="report__actions">
            <button type="button" className={`btn ${taken ? 'btn--secondary' : 'btn--primary'}`} disabled={busy !== null || loading || sum.units === 0} onClick={submit}>
              <Icon name={taken ? 'check' : 'download'} size={18} />
              {busy === 'file' ? tr`Tayyorlanmoqda…` : taken ? tr`Qayta yuklab olish` : tr`Hisobotni yuklab olish`}
            </button>
            {editing && !loading && (
              <button type="button" className="text-link" disabled={busy !== null || sum.units === 0} onClick={() => void run('file', () => download(null))}>{tr`Ma'lumotlarsiz yuklab olish`}</button>
            )}
          </div>
          {sum.unpriced > 0 && <p className="invoice-file__note is-warn">{tr`${num(sum.unpriced)} donaning narxi noma'lum. Fayldagi bo'sh kataklarni o'zingiz to'ldiring.`}</p>}
          {noBarcode > 0 && <p className="invoice-file__note is-warn">{tr`${num(noBarcode)} ta SKU'ning shtrix-kodi yo'q, uni o'zingiz yozing.`}</p>}
          {editing && !loading && <p className="field-hint">{tr`Ma'lumotlar shifrlangan holda saqlanadi va faqat sizning arizangizga yoziladi.`}</p>}
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}

          <div className="report__next">
            <strong>{tr`Keyin nima qilasiz`}</strong>
            <ol>
              <li>{tr`Faylni Uzum menejeringizga yoki Uzum Biznes yordamiga yuboring.`}</li>
              <li>{tr`Uzum bergan qo'shimcha kelishuvni imzolab, ofisiga topshiring.`}</li>
              <li>{tr`Javobni kuting. Tovar topilmasa, Uzum pulini to'laydi.`}</li>
            </ol>
            <button type="button" className="btn btn--secondary" disabled={busy !== null || sum.units === 0} onClick={() => void run('sent', onSent)}>
              {busy === 'sent' ? tr`Saqlanmoqda…` : tr`Arizani yubordim`}
            </button>
          </div>
        </div>
        <div className="report__sheet">{open && <ReportSheet lines={lines} who={editing ? form : (saved ?? form)} />}</div>
      </div>
    </dialog>
  );
}
