// "Nakladnoy tayyor" — sahifaning bosh harakati. O'ngda Uzumga yuklanadigan faylning haqiqiy qatorlari ko'rinib turadi.
import type { Ref } from 'react';
import { Icon } from '../../components/Icon.tsx';
import { num } from '../../format.ts';
import type { PlanRow } from './model.ts';

export function InvoiceCta({ ref, ship, direct, onClick }: { ref: Ref<HTMLButtonElement>; ship: PlanRow[]; /** Nakladnoyni Slotbox o'zi yaratadi (aks holda — Excel fayl). */ direct: boolean; onClick: () => void }) {
  const units = ship.reduce((s, r) => s + r.qty, 0);
  return (
    <button ref={ref} type="button" className="report-cta report-cta--invoice" onClick={onClick}>
      <span className="report-cta__text">
        <strong>{direct ? 'Nakladnoyni shu yerda yarating' : 'Nakladnoyingiz tayyor'}</strong>
        <span>
          {num(ship.length)} ta SKU, {num(units)} dona{direct ? ". Olib borish vaqtini tanlaysiz, nakladnoyni Uzumda Slotbox o'zi yaratadi." : " Uzum shabloniga yozib qo'yilgan. Faylni kabinetga yuklaysiz, nakladnoy o'zi to'ladi."}
        </span>
        <span className="report-cta__go">
          {!direct && <Icon name="download" size={20} />}
          {direct ? 'Nakladnoy yaratish' : 'Nakladnoyni olish'}
        </span>
      </span>
      <span className="report-cta__paper" aria-hidden="true">
        <span className="report-cta__line report-cta__line--head">
          <span>{direct ? 'Shtrix-kod' : 'Штрихкод товара'}</span>
          <span>{direct ? 'Soni' : 'Количество'}</span>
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
