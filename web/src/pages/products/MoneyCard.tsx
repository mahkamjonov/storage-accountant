// "Oxirgi 30 kunda sizga qoldi": foyda nimadan chiqqani, uzun matn o'rniga hisobning o'zi.
import { Link } from 'react-router-dom';
import type { VariantWithStock } from '../../../../domain/index.ts';
import { Calc, type CalcRow } from '../../components/Calc.tsx';
import { money, num } from '../../format.ts';
import { taxText, type Tax } from '../../tax.ts';
import { moneyTotals } from './model.ts';
import { TaxLine } from './TaxLine.tsx';

const minus = (n: number) => (n > 0 ? `−${money(n)}` : money(-n));

export function MoneyCard({ variants, uzum, tax, onNoCost }: { variants: VariantWithStock[]; uzum: boolean; tax: Tax; onNoCost: () => void }) {
  const t = moneyTotals(variants, tax.rate);
  const fromUzum = 'Uzumning o\'z soni';
  const rows: CalcRow[] = [{ name: 'Sotuvdan tushdi', value: money(t.revenue), note: `${num(t.units)} dona sotildi` }];
  // Ba'zi sotuvda komissiya va logistika alohida kelmagan bo'lsa, ikkalasi birga ko'rsatiladi (taxminan bo'linmaydi).
  if (t.unsplit !== 0) rows.push({ name: 'Komissiya va logistika', value: minus(t.commission + t.logistics + t.unsplit), note: fromUzum });
  else if (uzum) rows.push({ name: 'Uzum komissiyasi', value: minus(t.commission), note: fromUzum }, { name: 'Logistika', value: minus(t.logistics), note: fromUzum });
  rows.push(
    { name: 'Tovar tannarxi', value: minus(t.cost), note: 'Siz kiritgansiz' },
    tax.rate === null
      ? { name: 'Soliq', value: 'ayirilmagan', note: 'Foizini tanlang', tone: 'warn' }
      : { name: 'Soliq', value: minus(t.tax), note: tax.rate > 0 ? `Sotuvdan ${taxText(tax.rate)}` : "To'lamaysiz" },
  );
  const loss = t.profit !== null && t.profit < 0;

  return (
    <section className="calc-card" aria-labelledby="money-title">
      <div>
        <h2 id="money-title" className="calc-card__title">
          {t.profit === null && t.noCost === 0 ? "Oxirgi 30 kunda sotuv bo'lmagan" : loss ? 'Oxirgi 30 kunda zarar' : 'Oxirgi 30 kunda sizga qoldi'}
        </h2>
        {t.profit !== null ? (
          <strong className={`calc-card__sum ${loss ? 'is-danger' : 'is-good'}`} aria-live="polite">
            {money(Math.abs(t.profit))} so'm
          </strong>
        ) : (
          t.noCost > 0 && <p>Tannarxni kiriting, foyda o'zi hisoblanadi.</p>
        )}
      </div>
      {t.profit !== null && <Calc rows={rows} />}
      <TaxLine tax={tax} />
      {t.noCost > 0 && (
        <div className="calc-todo">
          <p>
            <strong>Sotilgan {num(t.noCost)} ta SKU'da tannarx yo'q.</strong> Ular bu hisobga kirmagan.
          </p>
          <button type="button" className="btn btn--secondary" onClick={onNoCost}>
            Tannarxni kiritish
          </button>
        </div>
      )}
      <p className="calc-card__note">
        {t.unknownUnits > 0 && `${num(t.unknownUnits)} dona sotuvning summasi hali kelmagan. `}
        {uzum && (
          <>
            Saqlash haqi va reklama bu yerda ayirilmagan. Ular bilan birga: <Link to="/hisobotlar">Hisobotlar</Link>
          </>
        )}
      </p>
    </section>
  );
}
