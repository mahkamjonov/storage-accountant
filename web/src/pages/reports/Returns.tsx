// Qaytarishlar: foizi, sabablari va qaysi SKU'lar qaytgani. Sabab bosilsa — shu sabab bilan qaytgan SKU'lar va nima qilish kerakligi.
import { useState } from 'react';
import { RETURN_CAUSES, returnRate, type ReportSkuRow, type ReturnCause, type SalesReport } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { num, variantName } from '../../format.ts';

export const CAUSE: Record<ReturnCause, { label: string; tip: string }> = {
  size: { label: "O'lchami to'g'ri kelmadi", tip: "Kartochkadagi o'lchamlar jadvalini tovarning o'zi bilan solishtiring." },
  quality: { label: 'Sifati yoqmadi', tip: "Shu tovarlarning sharhlarini o'qing: aynan nima yoqmagani yozilgan bo'lishi mumkin." },
  photo: { label: "Rasmdagiga o'xshamadi", tip: 'Kartochkadagi rasm va tavsifni tovarning o\'zi bilan solishtiring.' },
  wrong: { label: 'Boshqa tovar kelgan', tip: "Yorliqlar to'g'ri SKU'ga yopishtirilganini tekshiring." },
  defect: { label: 'Nuqsoni bor', tip: "Jo'natishdan oldin tovarni ko'zdan kechiring." },
  missing: { label: 'Buyurtmada tovar chiqmagan', tip: "Xaridor qutida tovarni topmagan. O'zingiz qadoqlagan bo'lsangiz, qadoqlashni tekshiring." },
  other: { label: 'Boshqa sabab', tip: "Sababini Uzum kabinetidagi buyurtmada ko'ring." },
  none: { label: "Sababini aytmagan", tip: "Shu tovarlarning sharhlarini o'qing: sababi o'sha yerda yozilgan bo'lishi mumkin." },
};

const percent = (n: number) => `${num(Math.round(n * 10) / 10)}%`;
const SHORT = 5;
const LONG = 20;

/** Ko'p uchragani tepada; sababi aytilmagani doim oxirida — undan xulosa chiqmaydi. */
export function causeRows(causes: SalesReport['causes']): { id: ReturnCause; n: number }[] {
  return RETURN_CAUSES.map((id) => ({ id, n: causes[id] ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => Number(a.id === 'none') - Number(b.id === 'none') || b.n - a.n);
}

export function Returns({ report: r }: { report: SalesReport }) {
  const [picked, setPicked] = useState<ReturnCause | null>(null);
  const [more, setMore] = useState(false);
  const rate = returnRate(r);
  const prev = r.previous && r.previous.missing === 0 ? returnRate(r.previous) : null;
  const causes = causeRows(r.causes);
  const unknown = r.returned - causes.reduce((n, c) => n + c.n, 0);
  const max = Math.max(1, ...causes.map((c) => c.n));
  const cause = causes.some((c) => c.id === picked) ? picked : null;
  const count = (s: ReportSkuRow) => (cause ? (s.causes[cause] ?? 0) : s.returned);
  const rows = r.skus.filter((s) => count(s) > 0).sort((a, b) => count(b) - count(a) || b.returned / b.issued - a.returned / a.issued);

  if (rate === null || r.returned === 0) {
    return (
      <section className="report-card report-card--wide" aria-labelledby="report-returns">
        <h2 className="report-card__title" id="report-returns">
          Qaytarishlar
        </h2>
        <p className="report-card__sub">
          {rate === null
            ? r.missing > 0
              ? "Bu davr uchun qaytarish ma'lumoti hali yig'ilmagan. Uzum yangilangach, o'zi chiqadi."
              : 'Xaridorga hali tovar berilmagan.'
            : `Xaridorlar olgan ${num(r.issued)} donadan bittasi ham qaytmagan.${r.missing > 0 ? " Ma'lumot hali to'liq yig'ilmagan." : ''}`}
        </p>
      </section>
    );
  }

  return (
    <section className="report-card report-card--wide returns" aria-labelledby="report-returns">
      <div className="returns__side">
        <h2 className="report-card__title" id="report-returns">
          Qaytarishlar
        </h2>
        <p className="returns__rate">
          <strong>{percent(rate)}</strong>
          <span>
            {num(r.issued)} donadan {num(r.returned)} tasi qaytgan
          </span>
        </p>
        <p className="report-card__sub">
          {prev !== null && (Math.abs(prev - rate) < 0.05 ? 'Oldingi davrda ham shuncha edi. ' : `Oldingi davrda ${percent(prev)} edi, ${prev > rate ? 'kamaydi' : "ko'paydi"}. `)}
          {r.missing > 0 ? "Ma'lumot hali to'liq yig'ilmagan, foiz o'zgaradi." : r.current && 'Oxirgi buyurtmalar hali qaytishi mumkin.'}
        </p>

        {causes.length > 0 && (
          <>
            <h3 className="returns__label">Nega qaytgan</h3>
            <ul className="returns__causes" role="list">
              {causes.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`cause${c.id === 'none' ? ' cause--none' : ''}`}
                    aria-pressed={cause === c.id}
                    onClick={() => {
                      setPicked(cause === c.id ? null : c.id);
                      setMore(false);
                    }}
                  >
                    <span className="cause__name">{CAUSE[c.id].label}</span>
                    <span className="cause__n">{num(c.n)} ta</span>
                    <span className="cause__share">{percent((c.n / r.returned) * 100)}</span>
                    <span className="cause__bar" aria-hidden="true">
                      <span style={{ width: `${(c.n / max) * 100}%` }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {unknown > 0 && <p className="report-card__sub">{causes.length ? `Yana ${num(unknown)} tasining` : 'Qaytish'} sababi Uzumdan olinyapti.</p>}
      </div>

      <div className="returns__main">
        <div className="returns__head">
          <h3 className="returns__label">{cause ? CAUSE[cause].label : "Eng ko'p qaytgan SKU'lar"}</h3>
          {cause && (
            <button type="button" className="text-link" onClick={() => setPicked(null)}>
              Hamma sabablar
            </button>
          )}
        </div>
        {cause && <p className="returns__tip">{CAUSE[cause].tip}</p>}
        <ol className="returns__skus" role="list">
          {rows.slice(0, more ? LONG : SHORT).map((s) => (
            <Row key={s.sku} s={s} n={count(s)} cause={cause} average={rate} />
          ))}
        </ol>
        {rows.length > SHORT && (
          <button type="button" className="btn btn--secondary returns__more" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            {more ? "Kamroq ko'rsatish" : `Yana ${num(Math.min(rows.length, LONG) - SHORT)} ta SKU`}
            <Icon name="expand" size={18} className={more ? 'is-up' : undefined} />
          </button>
        )}
      </div>
    </section>
  );
}

function Row({ s, n, cause, average }: { s: ReportSkuRow; n: number; cause: ReturnCause | null; average: number }) {
  const rate = returnRate(s)!;
  // Bir-ikki dona sotilgan SKU'da 50% hech narsani bildirmaydi — faqat yetarlicha olingani ajratiladi.
  const times = s.issued >= 10 && s.returned >= 3 && rate >= average * 1.5 ? rate / average : null;
  const why = causeRows(s.causes).filter((c) => c.id !== 'none');
  return (
    <li className="returns-sku">
      <Thumb src={s.image} />
      <div className="returns-sku__text">
        <span className="returns-sku__name clamp-2" title={s.name}>
          {s.name}
        </span>
        {s.attributes.length > 0 && <span className="returns-sku__meta">{variantName(s)}</span>}
        {!cause && why.length > 0 && <span className="returns-sku__meta">{why.slice(0, 2).map((c) => `${CAUSE[c.id].label}: ${num(c.n)} ta`).join(', ')}</span>}
        {times !== null && <span className="returns-sku__alert">O'rtachadan {num(Math.round(times * 10) / 10)} marta ko'p qaytadi</span>}
      </div>
      <div className="returns-sku__value">
        <strong>{num(n)} ta</strong>
        <span>
          {num(s.issued)} donadan{cause ? '' : `, ${percent(rate)}`}
        </span>
      </div>
    </li>
  );
}
