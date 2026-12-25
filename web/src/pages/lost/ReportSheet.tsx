// Tayyor ariza varag'i: yuklab olinadigan faylning kichik ko'rinishi (Uzum shabloni tilida, haqiqiy qatorlar bilan).
import { tr } from '../../../../domain/i18n.ts';
import type { Requisites } from '../../../../domain/index.ts';
import { money, num } from '../../format.ts';
import type { ClaimLine } from './claimFile.ts';

const ROWS = 4;

export function ReportSheet({ lines, who }: { lines: ClaimLine[]; who: Requisites }) {
  const total = lines.reduce((n, l) => n + l.quantity * (l.unit ?? 0), 0);
  const slot = (label: string, value: string) => (
    <p className={value ? undefined : 'is-empty'}>
      {label}: <b>{value || '…'}</b>
    </p>
  );
  return (
    <div className="sheet" lang="ru">
      <div className="sheet__who">
        {slot('ОТ (ФИО)', who.fullName)}
        {slot('ИП/ООО', who.company)}
        {slot('ИНН/ПИНФЛ', who.tin)}
        {slot('РАСЧЕТНЫЙ СЧЕТ', who.account)}
        {slot('МФО', who.mfo)}
      </div>
      <p className="sheet__title">Претензия</p>
      <table className="sheet__table">
        <thead>
          <tr>
            <th>Название товара</th>
            <th>Штрих-код</th>
            <th>Кол-во</th>
            <th>Итого</th>
          </tr>
        </thead>
        <tbody>
          {lines.slice(0, ROWS).map((l, i) => (
            <tr key={i}>
              <td>{l.name}</td>
              <td>{l.barcode}</td>
              <td>{l.quantity}</td>
              <td>{l.unit === null ? '' : money(l.unit * l.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {lines.length > ROWS && (
        <p className="sheet__more" lang="uz">{tr`va yana ${num(lines.length - ROWS)} ta SKU`}</p>
      )}
      <p className="sheet__total">Итоговая сумма к выплате {money(total)} сум.</p>
    </div>
  );
}
