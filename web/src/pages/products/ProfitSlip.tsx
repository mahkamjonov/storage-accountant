// "Nega?" — 1 dona foydasi qanday chiqqani, qatorma-qator. Hisob: domain/profit.ts.
import { breakEvenPrice, unitMoney, type VariantWithStock } from '../../../../domain/index.ts';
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

export function ProfitSlip({ id, variant: v, taxRate }: { id: string; variant: VariantWithStock; taxRate: number | null }) {
  const m = unitMoney(v.pricing, taxRate);
  if (!m) return null;
  const { commission, logistics } = v.pricing;
  const uzum = v.uzumSkuId !== null;
  const minus = (n: number) => (n === 0 ? '0' : `−${money(n)}`);
  const even = m.profit < 0 ? breakEvenPrice(v.pricing, taxRate) : null;
  return (
    <div className="slip" id={id}>
      <dl className="slip__lines">
        <div>
          <dt>Sotuv narxi</dt>
          <dd>{money(m.price)}</dd>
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
        <div className={`slip__end ${m.profit < 0 ? 'is-danger' : 'is-good'}`}>
          <dt>{m.profit < 0 ? 'Bitta sotuvda zarar' : 'Sizga qoladi'}</dt>
          <dd>{money(m.profit)} so'm</dd>
        </div>
      </dl>
      <div className="slip__notes">
        {even !== null && <strong>Zararsiz sotish uchun narx kamida {money(even)} so'm bo'lsin.</strong>}
        <p>{source(v)}</p>
      </div>
    </div>
  );
}
