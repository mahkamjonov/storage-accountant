// 1 donadan sizga qoladigan pul qatorma-qator: narx, Uzum olgani (komissiya, logistika), soliq, tannarx.
// Uzumda narxi yo'q SKU'da boshqa narx yozib ko'rish mumkin; Uzumdagisi narx oynasida o'zgaradi (PriceDialog.tsx). Hech narsa saqlanmaydi.
import { tr } from '../../../../domain/i18n.ts';
import { useId, useState } from 'react';
import { breakEvenPrice, unitMoney, type UnitMoney, type VariantWithStock } from '../../../../domain/index.ts';
import { money, num } from '../../format.ts';
import { taxText } from '../../tax.ts';

/** Komissiya va logistika qayerdan olingani — ochiq aytiladi. */
function source(v: VariantWithStock): string {
  const { commission, logistics, logisticsFrom, recent } = v.pricing;
  if (v.uzumSkuId === null) return tr`Bu SKU Uzumga ulanmagan, shuning uchun Uzum haqlari ayirilmagan.`;
  const fee = commission === null ? tr` Uzum komissiyasi ham noma'lum, u ayirilmagan.` : '';
  if (logistics === null) return tr`Bu SKU hali sotilmagan, logistika haqi noma'lum va foydadan ayirilmagan. Birinchi sotuvdan keyin aniq son chiqadi.${fee}`;
  if (logisticsFrom === 'recent') return tr`Komissiya va logistika taxmin emas: oxirgi 30 kunda sotilgan ${num(recent?.feeUnits ?? 0)} donadan Uzum haqiqatan ushlagan summaning o'rtachasi.`;
  if (logisticsFrom === 'earlier') return tr`Oxirgi 30 kunda sotilmagan. Logistika undan oldingi sotuvda Uzum ushlagan summadan olindi.`;
  return tr`Bu SKU hali sotilmagan. Logistika shu mahsulotning boshqa SKU'lari sotuvidan olindi, birinchi sotuvdan keyin aniq son chiqadi.${fee}`;
}

/** Juda past narx yozilsa foiz ma'nosiz (1 000%) — ko'rsatilmaydi. */
const percentText = (m: UnitMoney) => {
  const n = Math.abs(Math.round((m.profit / m.price) * 100));
  return n <= 100 ? tr`narxning ${num(n)} foizi` : '';
};

export function ProfitSlip({ id, variant: v, taxRate }: { id: string; variant: VariantWithStock; taxRate: number | null }) {
  const field = useId();
  const [text, setText] = useState<string | null>(null);
  const { commission, logistics, recent } = v.pricing;
  const known = v.pricing.cost !== null;
  // Tannarxi hali yo'q: Uzum olgani baribir ko'rinadi, yakuniy son o'rnida "Tannarxni kiriting".
  const at = (price: number | null) => unitMoney({ ...v.pricing, price, cost: v.pricing.cost ?? 0 }, taxRate);
  const editable = v.pricing.priceSource !== 'uzum';
  const now = at(v.pricing.price);
  const typed = text === null ? null : Number(text.replace(/\D/g, ''));
  const trying = editable && !!typed && typed !== v.pricing.price;
  const m = trying ? at(typed) : now;
  if (!m || !now) return null;
  const average = recent && recent.units > 0 ? Math.round(recent.revenue / recent.units) : null;
  const sold = average !== null && Math.abs(average - now.price) > now.price * 0.02 ? at(average) : null;
  const even = breakEvenPrice(v.pricing, taxRate);
  const uzum = v.uzumSkuId !== null;
  const guess = v.pricing.costSource === 'uzum';
  const minus = (n: number) => (n === 0 ? '0' : `−${money(n)}`);
  return (
    <div className="slip" id={id}>
      <dl className="slip__lines">
        <div className={editable ? 'slip__try' : undefined}>
          <dt>
            {editable ? (
              <>
                <label htmlFor={field}>{tr`Sotuv narxi`}</label>
                <small id={`${field}-hint`}>{tr`Boshqa narx yozib ko'ring`}</small>
              </>
            ) : tr`Uzumdagi narx`}
          </dt>
          <dd>
            {editable ? (
              <input
                id={field}
                className="stock-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-describedby={`${field}-hint`}
                value={text ?? money(now.price)}
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => e.key === 'Escape' && setText(null)}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '').slice(0, 9);
                  setText(d === '' ? '' : money(Number(d)));
                }}
                onBlur={() => !typed && setText(null)}
              />
            ) : money(now.price)}
          </dd>
        </div>
        {uzum && (
          <>
            <div>
              <dt>{tr`Uzum komissiyasi`}{commission !== null && `, ${taxText(commission)}`}</dt>
              <dd>{commission === null ? tr`noma'lum` : minus(m.commission)}</dd>
            </div>
            <div>
              <dt>{tr`Logistika (Uzum oladi)`}</dt>
              <dd>{logistics === null ? tr`noma'lum` : minus(m.logistics)}</dd>
            </div>
          </>
        )}
        {!!taxRate && (
          <div>
            <dt>{tr`Soliq, ${taxText(taxRate)}`}</dt>
            <dd>{minus(m.tax)}</dd>
          </div>
        )}
        <div>
          <dt>{guess ? <>{tr`Tovar tannarxi`}{tr` (Uzumdan)`}</> : tr`Haqiqiy tannarx`}</dt>
          <dd>{known ? minus(m.cost) : tr`kiritilmagan`}</dd>
        </div>
        <div className={`slip__end ${!known ? '' : guess ? 'is-guess' : m.profit < 0 ? 'is-danger' : 'is-good'}`} aria-live="polite">
          <dt>{known && m.profit < 0 ? tr`Bitta sotuvda zarar` : tr`Sizga qoladi`}</dt>
          <dd>
            {known ? <>{tr`${money(Math.abs(m.profit))} so'm`}<small>{percentText(m)}</small></> : tr`Tannarxni kiriting`}
          </dd>
        </div>
      </dl>
      <div className="slip__notes">
        {guess && <strong>{tr`Tannarx Uzumdan olingan, xato bo'lishi mumkin. Haqiqiysini yozsangiz, hisob aniq chiqadi.`}</strong>}
        {trying && known && (
          <>
            <strong>{m.profit >= now.profit ? tr`Bu narxda har donadan ${money(m.profit - now.profit)} so'm ko'p qoladi.` : tr`Bu narxda har donadan ${money(now.profit - m.profit)} so'm kam qoladi.`}</strong>
            <p>{tr`Bu faqat hisob, hech narsa o'zgarmadi.`} <button type="button" className="text-link" onClick={() => setText(null)}>{tr`Hozirgi narxga qaytish`}</button></p>
          </>
        )}
        {!trying && sold && (
          <p>
            {tr`Oxirgi 30 kunda aslida o'rtacha ${money(sold.price)} so'mdan sotilgan: aksiya yoki narx o'zgargan.`}
            {known && !guess && ` ${sold.profit < 0 ? tr`O'sha narxda har donadan ${money(-sold.profit)} so'm zarar.` : tr`O'sha narxda har donadan ${money(sold.profit)} so'm qoladi.`}`}
          </p>
        )}
        {even !== null && !guess && <strong>{tr`Zararsiz sotish uchun narx kamida ${money(even)} so'm bo'lsin.`}</strong>}
        <p>{source(v)}</p>
      </div>
    </div>
  );
}
