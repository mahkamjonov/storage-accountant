// Obunada yopiq sahifa: nima yopiqligi va qaysi obunada borligi. Admin paketda sahifani yopganida chiqadi.
import { tr } from '../../../domain/i18n.ts';
import { TARIFF_PAGE_NAME, type TariffPage } from '../../../domain/index.ts';
import { LitOffer } from '../components/Lit.tsx';
import { planWith, plansWith, usePackages } from '../packages.ts';

export function ClosedPage({ page }: { page: TariffPage }) {
  const { packages } = usePackages();
  const plans = plansWith(packages, (p) => !p.closed.includes(page));
  return (
    <div className="page">
      <header className="plan-header"><div className="plan-header__text"><h1 className="plan-header__title">{TARIFF_PAGE_NAME[page]}</h1></div></header>
      <LitOffer plan={planWith(packages, (p) => !p.closed.includes(page))} title={plans ? tr`Bu sahifa ${plans} obunasida ochiladi` : tr`Bu sahifa hozircha yopiq`}>
        {tr`Ma'lumotlaringiz o'chmaydi, sahifa ochilganda hammasi joyida turadi.`}
      </LitOffer>
    </div>
  );
}
