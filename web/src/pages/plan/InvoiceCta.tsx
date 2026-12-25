// "Nakladnoy tayyor" — bot serveri ulanmagan bo'lsa (Excel fayl). Ulangan bo'lsa — TruckCta. O'ngda Uzumga yuklanadigan faylning haqiqiy qatorlari ko'rinib turadi.
import { tr } from '../../../../domain/i18n.ts';
import type { Ref } from 'react';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import type { PlanRow } from './model.ts';

export function InvoiceCta({ ref, ship, onClick }: { ref: Ref<HTMLButtonElement>; ship: PlanRow[]; onClick: () => void }) {
  const units = ship.reduce((s, r) => s + r.qty, 0);
  return (
    <button ref={ref} type="button" className="report-cta report-cta--invoice" onClick={onClick}>
      <span className="report-cta__text">
        <strong>{tr`Nakladnoyingiz tayyor`}</strong>
        <span>{tr`${num(ship.length)} ta SKU, ${num(units)} dona Uzum shabloniga yozib qo'yilgan. Faylni kabinetga yuklaysiz, nakladnoy o'zi to'ladi.`}</span>
        <span className="report-cta__go">
          <Icon name="download" size={20} />{tr`Nakladnoyni olish`}</span>
      </span>
      <span className="report-cta__paper" aria-hidden="true">
        <span className="report-cta__line report-cta__line--head">
          <span>Штрихкод товара</span>
          <span>Количество</span>
        </span>
        {ship.slice(0, 6).map((r) => (
          <span key={r.variant.id} className="report-cta__line">
            <span>{r.variant.barcode ?? r.variant.code ?? r.product.name}</span>
            <b>{num(r.qty)}</b>
          </span>
        ))}
      </span>
    </button>
  );
}
