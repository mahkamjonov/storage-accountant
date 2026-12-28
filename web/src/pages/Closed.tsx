// Obunada yopiq sahifa: nima yopiqligi va qaysi obunada borligi. Admin paketda sahifani yopganida chiqadi.
import { tr } from '../../../domain/i18n.ts';
import { Link } from 'react-router-dom';
import { TARIFF_PAGE_NAME, type TariffPage } from '../../../domain/index.ts';
import { BoxMark } from '../components/Brand.tsx';
import { plansWith, usePackages } from '../packages.ts';
import { useShop } from '../shop.tsx';

export function ClosedPage({ page }: { page: TariffPage }) {
  const { owner } = useShop();
  const { packages } = usePackages();
  const plans = plansWith(packages, (p) => !p.closed.includes(page));
  return (
    <div className="page">
      <header className="plan-header"><div className="plan-header__text"><h1 className="plan-header__title">{TARIFF_PAGE_NAME[page]}</h1></div></header>
      <section className="lost-closed sb-night">
        <BoxMark size={56} />
        <div>
          <h2>{plans ? tr`Bu sahifa ${plans} obunasida ochiladi` : tr`Bu sahifa hozircha yopiq`}</h2>
          <p>{tr`Ma'lumotlaringiz o'chmaydi, sahifa ochilganda hammasi joyida turadi.`}</p>
        </div>
        {plans && (owner ? <Link to="/obuna" className="btn">{tr`Obunalarni ko'rish`}</Link> : <p>{tr`Obunani do'kon egasi tanlaydi.`}</p>)}
      </section>
    </div>
  );
}
