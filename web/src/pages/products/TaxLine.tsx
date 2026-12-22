// Soliq foizi: birinchi marta — savol, keyin — bitta qator va "O'zgartirish".
import { useState } from 'react';
import { MAX_TAX } from '../../../../domain/index.ts';
import { useToast } from '../../components/Toast.tsx';
import { taxText, type Tax } from '../../tax.ts';

const OPTIONS = [
  { rate: 0, label: "To'lamayman" },
  { rate: 1, label: '1%' },
  { rate: 4, label: '4%' },
];

export function TaxLine({ tax }: { tax: Tax }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [other, setOther] = useState('');
  const [saving, setSaving] = useState(false);
  if (!tax.loaded || tax.error) return null;

  if (tax.rate !== null && !asking) {
    return (
      <p className="tax-line">
        {tax.rate > 0 ? `Soliq: har bir sotuvdan ${taxText(tax.rate)}` : "Soliq hisobga qo'shilmagan"}
        <button
          type="button"
          className="text-link"
          onClick={() => {
            setOther(OPTIONS.some((o) => o.rate === tax.rate) ? '' : String(tax.rate).replace('.', ','));
            setAsking(true);
          }}
        >
          O'zgartirish
        </button>
      </p>
    );
  }

  async function save(rate: number) {
    setSaving(true);
    try {
      await tax.save(rate);
      setAsking(false);
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  }

  function saveOther() {
    const rate = Number(other.replace(',', '.'));
    if (other === '' || !Number.isFinite(rate) || rate > MAX_TAX) {
      toast.show({ tone: 'error', message: `Soliq foizini 0 dan ${MAX_TAX} gacha yozing.` });
      return;
    }
    void save(rate);
  }

  return (
    <section className="tax-card" aria-labelledby="tax-title">
      <div>
        <h2 id="tax-title" className="tax-card__title">
          Sotuvdan necha foiz soliq to'laysiz?
        </h2>
        <p className="tax-card__sub">Bir marta so'raymiz, foyda shunga qarab hisoblanadi. Bilmasangiz, buxgalteringizdan so'rang.</p>
      </div>
      <div className="tax-card__options">
        {OPTIONS.map((o) => (
          <button key={o.rate} type="button" className="tax-option" aria-pressed={tax.rate === o.rate} disabled={saving} onClick={() => save(o.rate)}>
            {o.label}
          </button>
        ))}
        <span className="tax-card__other">
          <label className="tax-option">
            Boshqa
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Boshqa soliq foizi"
              value={other}
              disabled={saving}
              onChange={(e) => setOther(e.target.value.replace(/[^\d,.]/g, '').slice(0, 4))}
              onKeyDown={(e) => e.key === 'Enter' && saveOther()}
            />
            %
          </label>
          {other !== '' && (
            <button type="button" className="btn btn--primary" disabled={saving} onClick={saveOther}>
              Saqlash
            </button>
          )}
        </span>
      </div>
    </section>
  );
}
