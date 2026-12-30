// Obunaga undaydigan joylarning umumiy ko'rinishi: to'q karta, burchagidan tushgan nur (`.lit`), logotip yonida obuna nomi va oq tugma.
import { tr } from '../../../domain/i18n.ts';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TARIFF_NAME, type TariffId } from '../../../domain/index.ts';
import { useShop } from '../shop.tsx';
import { Brand } from './Brand.tsx';

export function PlanMark({ plan, height = 25 }: { plan: TariffId | null; height?: number }) {
  return <span className="plan-mark"><Brand height={height} />{plan && <b>{TARIFF_NAME[plan]}</b>}</span>;
}

/** Yopiq imkoniyat o'rnida: qaysi obunada borligi. Obunani egasi oladi, xodimga tugma chiqmaydi. `plan` yo'q bo'lsa, taklif qiladigan obuna ham yo'q. */
export function LitOffer({ plan, title, children }: { plan: TariffId | null; title: string; children: ReactNode }) {
  const { owner } = useShop();
  return (
    <section className="lit lit-offer sb-night">
      <PlanMark plan={plan} height={30} />
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {plan && (owner ? <Link to="/obuna" className="btn lit__go">{tr`Obunalarni ko'rish`}</Link> : <p>{tr`Obunani do'kon egasi tanlaydi.`}</p>)}
    </section>
  );
}
