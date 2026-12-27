// "Ariza uchun tayyor hisobot" — sahifaning bosh harakati. O'ng tomonda haqiqiy arizaning bir bo'lagi ko'rinib turadi.
import { tr } from '../../../../domain/i18n.ts';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import type { ClaimLine } from './claimFile.ts';

export function ReportCta({ lines, onClick }: { lines: ClaimLine[]; onClick: () => void }) {
  return (
    <button type="button" className="report-cta" onClick={onClick}>
      <span className="report-cta__text">
        <strong>{tr`Ariza uchun tayyor hisobot`}</strong>
        <span>
          {lines.some((l) => l.unit === null)
            ? tr`${num(lines.length)} ta SKU shtrix-kodi va soni bilan Uzum shabloniga yozib qo'yilgan. Narxi yo'qlarining summasi bo'sh qoladi.`
            : tr`${num(lines.length)} ta SKU shtrix-kodi, soni va summasi bilan Uzum shabloniga yozib qo'yilgan. Qo'lda yozish shart emas.`}
        </span>
        <span className="report-cta__go">
          <Icon name="download" size={20} />{tr`Hisobotni yuklab olish`}</span>
      </span>
      <span className="report-cta__paper" aria-hidden="true">
        <span className="report-cta__head">Претензия</span>
        {lines.slice(0, 5).map((l, i) => (
          <span key={i} className="report-cta__line">
            <span>{l.name}</span>
            <b>{l.quantity}</b>
          </span>
        ))}
      </span>
    </button>
  );
}
