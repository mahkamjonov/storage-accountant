// "Narxni sinash" — 1 dona foydasi qanday chiqqani va narx boshqacha bo'lsa nima bo'lishi. Hech narsa saqlanmaydi.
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

/** Sinovda juda past narx yozilsa foiz ma'nosiz (1 000%) — ko'rsatilmaydi. */
const percentText = (m: UnitMoney) => {
  const n = Math.abs(Math.round((m.profit / m.price) * 100));
  return n <= 100 ? tr`narxga nisbatan ${num(n)}%` : '';
};

export function ProfitSlip({ id, variant: v, taxRate }: { id: string; variant: VariantWithStock; taxRate: number | null }) {
  const field = useId();
  const [text, setText] = useState<string | null>(null);
  const { commission, logistics, recent } = v.pricing;
  const now = unitMoney(v.pricing, taxRate);
  const typed = text === null ? null : Number(text.replace(/\D/g, ''));
  const trying = !!typed && typed !== v.pricing.price;
  const m = trying ? unitMoney({ ...v.pricing, price: typed }, taxRate) : now;
  if (!m || !now) return null;
  const average = recent && recent.units > 0 ? Math.round(recent.revenue / recent.units) : null;
  const even = breakEvenPrice(v.pricing, taxRate);
  const uzum = v.uzumSkuId !== null;
  const minus = (n: number) => (n === 0 ? '0' : `−${money(n)}`);
  return (
    <div className="slip" id={id}>
      <dl className="slip__lines">
        <div className="slip__try">
          <dt>
            <label htmlFor={field}>{uzum ? tr`Uzumdagi narx` : tr`Sotuv narxi`}</label>
            <small id={`${field}-hint`}>{tr`Boshqa narx yozib ko'ring`}</small>
          </dt>
          <dd>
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
          <dt>{tr`Tovar tannarxi`}{v.pricing.costSource === 'uzum' && tr` (Uzumdan)`}</dt>
          <dd>{minus(m.cost)}</dd>
        </div>
        <div className={`slip__end ${m.profit < 0 ? 'is-danger' : 'is-good'}`} aria-live="polite">
          <dt>{m.profit < 0 ? tr`Bitta sotuvda zarar` : tr`Sizga qoladi`}</dt>
          <dd>{tr`${money(Math.abs(m.profit))} so'm`}<small>{percentText(m)}</small>
          </dd>
        </div>
      </dl>
      <div className="slip__notes">
        {trying ? (
          <>
            <strong>{m.profit >= now.profit ? tr`Bu narxda har donadan ${money(m.profit - now.profit)} so'm ko'p qoladi.` : tr`Bu narxda har donadan ${money(now.profit - m.profit)} so'm kam qoladi.`}</strong>
            <p>{tr`Bu faqat hisob, hech narsa o'zgarmadi. ${uzum ? tr`Narxni Uzum kabinetida o'zgartirasiz.` : ''} `}<button type="button" className="text-link" onClick={() => setText(null)}>{tr`Hozirgi narxga qaytish`}</button>
            </p>
          </>
        ) : (
          average !== null &&
          Math.abs(average - now.price) > now.price * 0.02 && (
            <p>{tr`Oxirgi 30 kunda aslida o'rtacha `}<b>{tr`${money(average)} so'mdan`}</b>{tr` sotilgan: aksiya yoki narx o'zgargan. `}<button type="button" className="text-link" onClick={() => setText(money(average))}>{tr`Shu narxda hisoblash`}</button>
            </p>
          )
        )}
        {even !== null && <strong>{tr`Zararsiz sotish uchun narx kamida ${money(even)} so'm bo'lsin.`}</strong>}
        <p>{source(v)}</p>
      </div>
    </div>
  );
}
