// "Narxni sinash" — 1 dona foydasi qanday chiqqani va narx boshqacha bo'lsa nima bo'lishi. Hech narsa saqlanmaydi.
import { useId, useState } from 'react';
import { breakEvenPrice, unitMoney, type UnitMoney, type VariantWithStock } from '../../../../domain/index.ts';
import { money, num } from '../../format.ts';
import { taxText } from '../../tax.ts';

/** Komissiya va logistika qayerdan olingani — ochiq aytiladi. */
function source(v: VariantWithStock): string {
  const { commission, logistics, logisticsFrom, recent } = v.pricing;
  if (v.uzumSkuId === null) return "Bu SKU Uzumga ulanmagan, shuning uchun Uzum haqlari ayirilmagan.";
  const fee = commission === null ? ' Uzum komissiyasi ham noma\'lum, u ayirilmagan.' : '';
  if (logistics === null) return `Bu SKU hali sotilmagan, logistika haqi noma'lum va foydadan ayirilmagan. Birinchi sotuvdan keyin aniq son chiqadi.${fee}`;
  if (logisticsFrom === 'recent') return `Komissiya va logistika taxmin emas: oxirgi 30 kunda sotilgan ${num(recent?.units ?? 0)} donadan Uzum haqiqatan ushlagan summaning o'rtachasi.`;
  if (logisticsFrom === 'earlier') return "Oxirgi 30 kunda sotilmagan. Logistika undan oldingi sotuvda Uzum ushlagan summadan olindi.";
  return `Bu SKU hali sotilmagan. Logistika shu mahsulotning boshqa SKU'lari sotuvidan olindi, birinchi sotuvdan keyin aniq son chiqadi.${fee}`;
}

/** Sinovda juda past narx yozilsa foiz ma'nosiz (1 000%) — ko'rsatilmaydi. */
const percentText = (m: UnitMoney) => {
  const n = Math.abs(Math.round((m.profit / m.price) * 100));
  return n <= 100 ? `narxga nisbatan ${num(n)}%` : '';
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
            <label htmlFor={field}>{uzum ? 'Uzumdagi narx' : 'Sotuv narxi'}</label>
            <small id={`${field}-hint`}>Boshqa narx yozib ko'ring</small>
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
              <dt>Uzum komissiyasi{commission !== null && `, ${taxText(commission)}`}</dt>
              <dd>{commission === null ? "noma'lum" : minus(m.commission)}</dd>
            </div>
            <div>
              <dt>Logistika (Uzum oladi)</dt>
              <dd>{logistics === null ? "noma'lum" : minus(m.logistics)}</dd>
            </div>
          </>
        )}
        {!!taxRate && (
          <div>
            <dt>Soliq, {taxText(taxRate)}</dt>
            <dd>{minus(m.tax)}</dd>
          </div>
        )}
        <div>
          <dt>Tovar tannarxi</dt>
          <dd>{minus(m.cost)}</dd>
        </div>
        <div className={`slip__end ${m.profit < 0 ? 'is-danger' : 'is-good'}`} aria-live="polite">
          <dt>{m.profit < 0 ? 'Bitta sotuvda zarar' : 'Sizga qoladi'}</dt>
          <dd>
            {money(Math.abs(m.profit))} so'm
            <small>{percentText(m)}</small>
          </dd>
        </div>
      </dl>
      <div className="slip__notes">
        {trying ? (
          <>
            <strong>
              Bu narxda har donadan {money(Math.abs(m.profit - now.profit))} so'm {m.profit >= now.profit ? "ko'p" : 'kam'} qoladi.
            </strong>
            <p>
              Bu faqat hisob, hech narsa o'zgarmadi. {uzum ? 'Narxni Uzum kabinetida o\'zgartirasiz.' : ''}{' '}
              <button type="button" className="text-link" onClick={() => setText(null)}>
                Hozirgi narxga qaytish
              </button>
            </p>
          </>
        ) : (
          average !== null &&
          Math.abs(average - now.price) > now.price * 0.02 && (
            <p>
              Oxirgi 30 kunda aslida o'rtacha <b>{money(average)} so'mdan</b> sotilgan: aksiya yoki narx o'zgargan.{' '}
              <button type="button" className="text-link" onClick={() => setText(money(average))}>
                Shu narxda hisoblash
              </button>
            </p>
          )
        )}
        {even !== null && <strong>Zararsiz sotish uchun narx kamida {money(even)} so'm bo'lsin.</strong>}
        <p>{source(v)}</p>
      </div>
    </div>
  );
}
