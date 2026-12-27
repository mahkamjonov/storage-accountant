// Qaytarishlar: foizi, sabablari va qaysi SKU'lar qaytgani. Sabab bosilsa — shu sabab bilan qaytgan SKU'lar va nima qilish kerakligi.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RETURN_CAUSES, returnRate, type ReportSkuRow, type ReturnCause, type SalesReport } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { num, variantName } from '../../format.ts';
import { useShop } from '../../shop.tsx';

export const CAUSE: Record<ReturnCause, { label: string; tip: string }> = {
  size: { label: tr`O'lchami to'g'ri kelmadi`, tip: tr`Kartochkadagi o'lchamlar jadvalini tovarning o'zi bilan solishtiring.` },
  quality: { label: tr`Sifati yoqmadi`, tip: tr`Shu tovarlarning sharhlarini o'qing: aynan nima yoqmagani yozilgan bo'lishi mumkin.` },
  photo: { label: tr`Rasmdagiga o'xshamadi`, tip: tr`Kartochkadagi rasm va tavsifni tovarning o'zi bilan solishtiring.` },
  wrong: { label: tr`Boshqa tovar kelgan`, tip: tr`Yorliqlar to'g'ri SKU'ga yopishtirilganini tekshiring.` },
  defect: { label: tr`Nuqsoni bor`, tip: tr`Jo'natishdan oldin tovarni ko'zdan kechiring.` },
  missing: { label: tr`Buyurtmada tovar chiqmagan`, tip: tr`Xaridor qutida tovarni topmagan. O'zingiz qadoqlagan bo'lsangiz, qadoqlashni tekshiring.` },
  other: { label: tr`Boshqa sabab`, tip: tr`Sababini Uzum kabinetidagi buyurtmada ko'ring.` },
  none: { label: tr`Sababini aytmagan`, tip: tr`Shu tovarlarning sharhlarini o'qing: sababi o'sha yerda yozilgan bo'lishi mumkin.` },
};

const percent = (n: number) => `${num(Math.round(n * 10) / 10)}%`;
const STEP = 20;

/** Ko'p uchragani tepada; sababi aytilmagani doim oxirida — undan xulosa chiqmaydi. */
export function causeRows(causes: SalesReport['causes']): { id: ReturnCause; n: number }[] {
  return RETURN_CAUSES.map((id) => ({ id, n: causes[id] ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => Number(a.id === 'none') - Number(b.id === 'none') || b.n - a.n);
}

export function Returns({ report: r, short }: { report: SalesReport; short: number }) {
  const { can } = useShop();
  const [picked, setPicked] = useState<ReturnCause | null>(null);
  const [limit, setLimit] = useState(short);
  const rate = returnRate(r);
  const prev = r.previous && r.previous.missing === 0 ? returnRate(r.previous) : null;
  const causes = causeRows(r.causes);
  const unknown = r.returned - causes.reduce((n, c) => n + c.n, 0);
  const max = Math.max(1, ...causes.map((c) => c.n));
  const cause = causes.some((c) => c.id === picked) ? picked : null;
  const count = (s: ReportSkuRow) => (cause ? (s.causes[cause] ?? 0) : s.returned);
  const rows = r.skus.filter((s) => count(s) > 0).sort((a, b) => count(b) - count(a) || b.returned / b.issued - a.returned / a.issued);
  const rest = rows.length - limit;

  if (rate === null || r.returned === 0) {
    return (
      <section className="report-card report-card--wide" aria-labelledby="report-returns">
        <h2 className="report-card__title" id="report-returns">{tr`Qaytarishlar`}</h2>
        <p className="report-card__sub">
          {rate === null
            ? r.missing > 0
              ? tr`Bu davr uchun qaytarish ma'lumoti hali yig'ilmagan. Uzum yangilangach, avtomatik chiqadi.`
              : tr`Xaridorga hali tovar berilmagan.`
            : tr`Xaridorlar olgan ${num(r.issued)} donadan bittasi ham qaytmagan.${r.missing > 0 ? tr` Ma'lumot hali to'liq yig'ilmagan.` : ''}`}
        </p>
      </section>
    );
  }

  return (
    <section className="report-card--wide returns" aria-labelledby="report-returns">
      <div className="report-card returns__side">
        <h2 className="report-card__title" id="report-returns">{tr`Qaytarishlar`}</h2>
        <p className="returns__rate">
          <strong>{percent(rate)}</strong>
          <span>{tr`${num(r.issued)} donadan ${num(r.returned)} tasi qaytgan`}</span>
        </p>
        <p className="report-card__sub">
          {prev !== null && (Math.abs(prev - rate) < 0.05 ? tr`Oldingi davrda ham shuncha edi. ` : prev > rate ? tr`Oldingi davrda ${percent(prev)} edi, kamaydi. ` : tr`Oldingi davrda ${percent(prev)} edi, ko'paydi. `)}
          {r.missing > 0 ? tr`Ma'lumot hali to'liq yig'ilmagan, foiz o'zgaradi.` : r.current && tr`Oxirgi buyurtmalar hali qaytishi mumkin.`}
        </p>

        {causes.length > 0 && (
          <>
            <h3 className="returns__label">{tr`Nega qaytgan`}</h3>
            <ul className="returns__causes" role="list">
              {causes.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`cause${c.id === 'none' ? ' cause--none' : ''}`}
                    aria-pressed={cause === c.id}
                    onClick={() => {
                      setPicked(cause === c.id ? null : c.id);
                      setLimit(short);
                    }}
                  >
                    <span className="cause__name">{CAUSE[c.id].label}</span>
                    <span className="cause__n">{tr`${num(c.n)} ta`}</span>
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
        {unknown > 0 && <p className="report-card__sub">{tr`${causes.length ? tr`Yana ${num(unknown)} tasining` : tr`Qaytish`} sababi Uzumdan olinyapti.`}</p>}
      </div>

      <div className="report-card returns__main">
        <div className="returns__head">
          <h3 className="returns__label">{cause ? CAUSE[cause].label : tr`Eng ko'p qaytgan SKU'lar`}</h3>
          {cause && (
            <button type="button" className="text-link" onClick={() => setPicked(null)}>{tr`Hamma sabablar`}</button>
          )}
        </div>
        {cause && <p className="returns__tip">{CAUSE[cause].tip}{(cause === 'quality' || cause === 'none') && can('sharhlar') && <> <Link to="/sharhlar?bolim=norozi" className="text-link">{tr`Sharhlardagi shikoyatlar`}</Link></>}</p>}
        <ol className="returns__skus" role="list">
          {rows.slice(0, limit).map((s) => (
            <Row key={s.sku} s={s} n={count(s)} cause={cause} average={rate} />
          ))}
        </ol>
        {rows.length > short && (
          <button type="button" className="btn btn--secondary returns__more" onClick={() => setLimit(rest > 0 ? limit + STEP : short)}>
            {rest > 0 ? tr`Yana ${num(Math.min(rest, STEP))} ta SKU` : tr`Kamroq ko'rsatish`}
            <Icon name="expand" size={18} className={rest > 0 ? undefined : 'is-up'} />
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
        <span className="returns-sku__name clamp-1" title={s.name}>
          {s.name}
        </span>
        {s.attributes.length > 0 && <span className="returns-sku__meta clamp-1">{variantName(s)}</span>}
        {!cause && times === null && why.length > 0 && <span className="returns-sku__meta">{why.slice(0, 1).map((c) => tr`${CAUSE[c.id].label}: ${num(c.n)} ta`).join(', ')}</span>}
        {times !== null && <span className="returns-sku__alert">{tr`O'rtachadan ${num(Math.round(times * 10) / 10)} marta ko'p qaytadi`}</span>}
      </div>
      <div className="returns-sku__value">
        <strong>{tr`${num(n)} ta`}</strong>
        <span>{tr`${num(s.issued)} donadan${cause ? '' : `, ${percent(rate)}`}`}</span>
      </div>
    </li>
  );
}
