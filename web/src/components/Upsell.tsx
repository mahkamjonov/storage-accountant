// Yon panel pastidagi taklif: egasining holatiga qarab obuna nomi, bitta gap va bitta tugma. Sonlar sotuvdagi obunalardan (`packages.ts`) va
// sotuvchining o'z hisobidan; o'ylab topilgan son, "eng ommabop" yoki soxta shoshirish yo'q. Taklif qiladigan narsa bo'lmasa, chiqmaydi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TARIFF_NAME, type Packages, type Tariff, type TariffId, type TariffView } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { money, num } from '../format.ts';
import { usePackages } from '../packages.ts';
import { PlanMark } from './Lit.tsx';

export interface Offer {
  /** Taklif qilinayotgan obuna: logotip yonidagi belgi. */
  plan: TariffId;
  /** Ikki qatorga sig'sin (60 belgigacha); past ekranda ko'rinmaydi. */
  say: string;
  go: string;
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
  const { pro, biznes } = p.plans;
  const name = TARIFF_NAME[t.id];
  const left = t.until === null ? 0 : Math.max(1, Math.ceil((t.until - now) / DAY));

  if (t.trial && t.until !== null)
    return { plan: t.id, say: p.plans[t.id].replies ? tr`Avtojavob to'xtab qolmasin. Sinov tugashiga ${left} kun qoldi` : tr`${name} yopilib qolmasin. Sinov tugashiga ${left} kun qoldi`, go: t.id === 'pro' ? tr`Pro'ni olib qolish` : tr`${name}ni olib qolish` };
  if (t.until !== null && t.until - now <= SOON)
    return { plan: t.id, say: tr`${name} obunangiz tugashiga ${left} kun qoldi`, go: tr`Obunani uzaytirish` };
  if (t.id === 'biznes') return null;
  if (t.id === 'pro')
    return {
      plan: 'biznes',
      say: !t.lost && biznes.lost && lost > 0 ? tr`${num(lost)} dona tovaringiz topilmadi. Uzumga arizasini tayyorlaymiz`
        : biznes.shops > pro.shops ? tr`${num(biznes.shops)} tagacha do'koningiz bitta obunada ishlaydi`
        : tr`Oyiga ${money(biznes.price)} so'm`,
      go: tr`${TARIFF_NAME.biznes}ga o'tish`,
    };
  if (t.trialOk && pro.trialDays > 0)
    return {
      plan: 'pro',
      say: pro.replies ? tr`Sharhlarga siz emas, biz javob yozamiz` : pro.promos ? tr`Tovarlaringizni keyingi aksiyaga o'zimiz qo'shamiz` : tr`${num(pro.shops)} tagacha do'koningiz bitta obunada ishlaydi`,
      go: tr`${pro.trialDays} kun bepul sinash`,
    };
  return { plan: 'pro', say: pro.replies ? tr`Sharhlarga biz javob yozamiz. Oyiga ${money(pro.price)} so'm` : tr`Oyiga ${money(pro.price)} so'm`, go: tr`${TARIFF_NAME.pro} obunasini olish` };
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
    <Link to="/obuna" className="up lit" title={o.say} onClick={onClick}>
      <PlanMark plan={o.plan} />
      <span className="up__say">{o.say}</span>
      <span className="lit__go">{o.go}</span>
    </Link>
  );
}
