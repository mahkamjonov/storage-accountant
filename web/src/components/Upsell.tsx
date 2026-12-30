// Yon panel pastidagi taklif: egasining holatiga qarab bitta gap va bitta tugma. Sonlar sotuvdagi obunalardan (`packages.ts`) va
// sotuvchining o'z hisobidan; o'ylab topilgan son, "eng ommabop" yoki soxta shoshirish yo'q. Taklif qiladigan narsa bo'lmasa, chiqmaydi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TARIFF_NAME, type Packages, type Tariff, type TariffId, type TariffView } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { money, num } from '../format.ts';
import { usePackages } from '../packages.ts';
import { BoxMark } from './Brand.tsx';
import { Icon } from './Icon.tsx';

export interface Offer {
  title: string;
  lines: string[];
  go: string;
  note: string;
}

const DAY = 86_400_000;
/** Tugashiga shuncha qolganda uzaytirish taklif qilinadi. */
const SOON = 5 * DAY;

/** Taklif; null — odamga taklif qiladigan narsa yo'q. `lost` — Uzumda topilmagan tovarlar soni. */
export function offerOf({ tariff, admin }: Pick<TariffView, 'tariff' | 'admin'>, p: Packages, lost: number, now = Date.now()): Offer | null {
  if (!tariff) return null;
  // Hammasi ochiq odam obuna ololmaydi. Admin esa yangi sotuvchi ko'radigan taklifni ko'radi.
  const free = tariff.exempt || tariff.everything;
  if (free && !admin) return null;
  const t: Pick<Tariff, 'id' | 'trial' | 'until' | 'trialOk' | 'next' | 'lost'> = free ? { id: 'start', trial: false, until: null, trialOk: true, next: null, lost: false } : tariff;
  if (t.next) return null;
  const lines = (id: TariffId, slots: boolean) => {
    const x = p.plans[id];
    return [
      id === 'biznes' && x.lost && tr`Yo'qolgan tovarlarga ariza`,
      id !== 'biznes' && x.replies && tr`Sharhlarga avtojavob`,
      id !== 'biznes' && x.promos && tr`Aksiyaga avtomatik qo'shish`,
      slots && x.slots > 0 && tr`Har oy ${num(x.slots)} ta taymslot ichida`,
      x.shops > 1 && tr`${num(x.shops)} tagacha do'kon birga`,
    ].filter((s) => s !== false).slice(0, 3);
  };
  const monthly = (id: TariffId) => tr`Oyiga ${money(p.plans[id].price)} so'm`;
  const name = TARIFF_NAME[t.id];
  const left = t.until === null ? 0 : Math.max(1, Math.ceil((t.until - now) / DAY));

  if (t.trial && t.until !== null)
    return { title: p.plans[t.id].replies ? tr`Avtojavob to'xtab qolmasin` : tr`${name} yopilib qolmasin`, lines: lines(t.id, true), go: tr`${name} obunasini olish`, note: tr`Sinov tugashiga ${left} kun qoldi` };
  if (t.until !== null && t.until - now <= SOON)
    return { title: tr`${name} obunangizga ${left} kun qoldi`, lines: [], go: tr`${name}ni uzaytirish`, note: tr`Hammasi uzilmay ishlayveradi` };
  if (t.id === 'biznes') return null;
  if (t.id === 'pro') {
    if (!t.lost && p.plans.biznes.lost && lost > 0)
      return { title: tr`${num(lost)} dona tovaringiz topilmadi`, lines: [tr`Qaysi tovarlar ekani ko'rinadi`, tr`Uzumga ariza tayyor bo'ladi`], go: tr`${TARIFF_NAME.biznes}ga o'tish`, note: monthly('biznes') };
    return { title: tr`Do'konlaringiz bitta joyda`, lines: lines('biznes', true), go: tr`${TARIFF_NAME.biznes}ga o'tish`, note: monthly('biznes') };
  }
  const { trialDays, price } = p.plans.pro;
  if (t.trialOk && trialDays > 0)
    return { title: tr`Ishni ${trialDays} kun bizga topshiring`, lines: lines('pro', false), go: tr`${trialDays} kun bepul sinash`, note: tr`Karta so'ralmaydi, pul yechilmaydi` };
  return { title: tr`Kuniga ${money(Math.ceil(price / 30 / 100) * 100)} so'mga yordamchi`, lines: lines('pro', true), go: tr`${TARIFF_NAME.pro} obunasini olish`, note: monthly('pro') };
}

/** Shu odamga taklif; menyu va telefondagi "Yana" oynasi bitta javobdan foydalanadi. */
export function useOffer(data: TariffView | null): Offer | null {
  const { packages, ready } = usePackages();
  const [lost, setLost] = useState(0);
  const t = data?.tariff;
  // Topilmagan tovarlar soni faqat Biznes taklif qilinadigan odamga kerak.
  const ask = !!t && t.id === 'pro' && !t.trial && !t.lost;
  useEffect(() => {
    if (!ask) return;
    let on = true;
    api.lost({ all: true }).then((r) => on && setLost(r.closed?.units ?? 0), () => undefined);
    return () => { on = false; };
  }, [ask]);
  return data && ready ? offerOf(data, packages, lost) : null;
}

export function Upsell({ offer: o, onClick }: { offer: Offer; onClick?: () => void }) {
  return (
    <Link to="/obuna" className="up" title={o.title} onClick={onClick}>
      <BoxMark size={68} />
      <strong>{o.title}</strong>
      {o.lines.length > 0 && <ul>{o.lines.map((l) => <li key={l}><Icon name="check" size={16} />{l}</li>)}</ul>}
      <span className="up__go">{o.go}</span>
      <small>{o.note}</small>
    </Link>
  );
}
