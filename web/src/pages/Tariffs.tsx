// "Obuna yangilash": uchta obuna yonma-yon, har birida qaysi sahifalar va imkoniyatlar borligi. Kirmagan odamga ham ochiq.
// Sotib olish, sinov va bekor qilish — faqat egasiga, puli Sellerbox balansidan (bot hisoblaydi).
import { tr } from '../../../domain/i18n.ts';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  MAX_STAFF, offFor, TARIFF_IDS, TARIFF_NAME, TARIFF_PAGE_NAME, tariffPrice, TERM_MONTHS,
  type Months, type Packages, type TariffPage, type Tariff, type TariffId, type TariffView,
} from '../../../domain/index.ts';
import { api, ApiError } from '../api.ts';
import { BoxMark } from '../components/Brand.tsx';
import { Icon } from '../components/Icon.tsx';
import { useToast } from '../components/Toast.tsx';
import { ConfirmDialog } from '../components/ui.tsx';
import { money, num } from '../format.ts';
import { plansWith, usePackages } from '../packages.ts';
import { useSession } from '../session.tsx';
import { useShop } from '../shop.tsx';
import { useTariff } from '../tariff.tsx';
import { dateOf, tariffMeta, tariffTitle } from '../tariffText.ts';

type Who = 'guest' | 'owner' | 'staff';
interface Asked { id: TariffId; trial: boolean }

/** Pullik obunasi hozir ishlayapti (sinov emas). */
const isPaid = (t: Tariff) => t.until !== null && !t.trial;

const FOR: Record<TariffId, string> = {
  start: tr`Ombor va foydani tartibga solish uchun.`,
  pro: tr`Savdosi o'sayotgan do'kon uchun, har kungi ishning bir qismi Sellerbox zimmasida.`,
  biznes: tr`Bir necha do'kon va jamoa bilan ishlaydiganlar uchun.`,
};

/** Sahifalar menyudagi nomi bilan. Matn — shu obunadagi farqi (admin o'zgartirgan paketdan), null — sahifa yo'q. */
function pagesIn(id: TariffId, { plans, repliesPrice }: Packages): [string, string | true | null][] {
  const p = plans[id];
  const slots = p.slots ? tr`oyiga ${num(p.slots)} ta, qiymati ${money(p.slots * plans.start.slotPrice)} so'm`
    : p.price === 0 ? tr`birinchisi bepul, keyin ${money(p.slotPrice)} so'mdan` : tr`har biri ${money(p.slotPrice)} so'mdan`;
  const staff = p.staff === null || p.staff >= MAX_STAFF ? tr`${num(MAX_STAFF)} tagacha xodim` : p.staff ? tr`${num(p.staff)} ta xodim` : null;
  const page = (id: TariffPage, has: string | true = true): [string, string | true | null] => [TARIFF_PAGE_NAME[id], p.closed.includes(id) ? null : has];
  return [
    [tr`Ombor`, true],
    page('taminot'),
    page('narx'),
    page('hisobotlar'),
    page('tolovlar'),
    [tr`Taymslotlar`, slots],
    page('sharhlar', p.replies ? tr`avtojavob hamma do'konda` : tr`avtojavob do'koniga oyiga ${money(repliesPrice)} so'm`),
    page('aksiyalar', p.promos ? tr`avtomatik qo'shish` : tr`qo'lda qo'shish`),
    [tr`Xodimlar`, staff],
    [tr`Yo'qolgan tovarlar`, p.lost ? tr`Uzumga yuborishga tayyor ariza bilan` : null],
  ];
}

export function TariffsPage() {
  const { user } = useSession();
  const { owner, shops, locked } = useShop();
  const { data, failed } = useTariff();
  const { packages, ready } = usePackages();
  const { plans } = packages;
  const [months, setMonths] = useState<Months>(1);
  const [asking, setAsking] = useState<Asked | null>(null);
  const who: Who = !user ? 'guest' : owner ? 'owner' : 'staff';
  const t = who === 'owner' ? data?.tariff : null;
  const own = who === 'owner' ? shops.filter((s) => s.uzumShopId !== null).length + locked.length : 0;
  const fits = plansWith(packages, (p) => p.shops >= own);
  const note = who === 'staff' ? tr`Obunani do'kon egasi tanlaydi.` : who === 'owner' && !t ? (data ? tr`Obunalar tez orada sotuvga chiqadi. Hozircha hammasi ochiq.` : failed ? tr`Balans bilan aloqa yo'q. Birozdan keyin sahifani yangilang.` : null) : null;

  return (
    <div className="page tariffs">
      <header>
        <h1>{tr`Obuna yangilash`}</h1>
        <p>
          {t && t.shops !== null && own > t.shops && fits ? tr`Sizda ${num(own)} ta do'kon bor. ${fits} obunasida ular birga ishlaydi.`
            : tr`Savdongiz o'sgani sari ko'proq ishni Sellerbox zimmasiga oladi.`}
        </p>
      </header>

      {/* Bitta do'konli «Start»da kartadagi "Hozirgi obunangiz" yetarli. */}
      {t && (t.until !== null || t.none || t.everything || t.exempt || locked.length > 0) && <Mine t={t} p={packages} />}
      {note && <p className="notice notice--muted">{note}</p>}

      <div className="term" role="radiogroup" aria-label={tr`Necha oyga olasiz`}>
        {TERM_MONTHS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === months} onClick={() => setMonths(m)}>
            {tr`${num(m)} oy`}{ready && offFor(packages, m) > 0 && <b>−{offFor(packages, m)}%</b>}
          </button>
        ))}
      </div>

      <div className="plans">
        {TARIFF_IDS.map((id) => (
          <section key={id} className={`plan-card${id === 'biznes' ? ' plan-card--top sb-night' : ''}`} aria-labelledby={`plan-${id}`}>
            <header>
              <BoxMark size={40} open={id === 'biznes'} />
              <h2 id={`plan-${id}`}>{TARIFF_NAME[id]}</h2>
              <p>{FOR[id]}</p>
            </header>
            <Price id={id} months={months} p={packages} ready={ready} />
            <div className="plan-card__act"><Act id={id} months={months} p={packages} view={data} who={who} onAsk={setAsking} /></div>
            <div className={`plan-card__in${ready ? '' : ' is-waiting'}`}>
              <h3>{plans[id].shops === 1 ? tr`1 ta do'kon` : tr`${num(plans[id].shops)} tagacha do'kon`}</h3>
              <ul>
                {pagesIn(id, packages).map(([name, has]) => (
                  <li key={name} className={has ? undefined : 'is-out'}>
                    <Icon name={has ? 'check' : 'minus'} size={18} />
                    <span>{name}{!has && <span className="sr-only">{tr` bu obunada yo'q`}</span>}{typeof has === 'string' && <small>{has}</small>}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>

      <Rules p={packages} />
      {asking?.trial && <TrialDialog id={asking.id} p={packages} onClose={() => setAsking(null)} />}
      {asking && !asking.trial && t && <BuyDialog id={asking.id} months={months} p={packages} t={t} view={data!} upgrade={isUpgrade(asking.id, t)} onClose={() => setAsking(null)} />}
    </div>
  );
}

function Price({ id, months, p, ready }: { id: TariffId; months: Months; p: Packages; ready: boolean }) {
  if (p.plans[id].price === 0) return <div className={`plan-card__price${ready ? '' : ' is-waiting'}`}><p><strong>{tr`Bepul`}</strong></p><small>{tr`Muddati yo'q`}</small></div>;
  const total = tariffPrice(p, id, months);
  const saved = p.plans[id].price * months - total;
  return (
    <div className={`plan-card__price${ready ? '' : ' is-waiting'}`} aria-live="polite">
      <p><strong>{money(total / months)}</strong> <span>{tr`so'm oyiga`}</span></p>
      <small>{months > 1 ? (saved > 0 ? tr`Jami ${money(total)}, ${money(saved)} so'm tejaysiz` : tr`Jami ${money(total)} so'm`) : p.off[12] > 0 ? tr`12 oyga olsangiz, oyiga ${money(tariffPrice(p, id, 12) / 12)} so'm` : tr`Avtomatik uzaymaydi`}</small>
    </div>
  );
}

const isUpgrade = (id: TariffId, t: Tariff) => isPaid(t) && TARIFF_IDS.indexOf(id) > TARIFF_IDS.indexOf(t.id);

function Act({ id, months, p, view, who, onAsk }: { id: TariffId; months: Months; p: Packages; view: TariffView | null; who: Who; onAsk: (x: Asked) => void }) {
  const look = id === 'biznes' ? 'plan-card__go' : id === 'pro' && view?.tariff?.id !== 'biznes' ? 'btn--primary' : 'btn--secondary';
  const mark = (text: ReactNode) => <p className="plan-card__now">{text}</p>;
  const { price, trialDays } = p.plans[id];
  const back = p.refundDays > 0 && <small>{tr`${p.refundDays} kun ichida bekor qilsa bo'ladi`}</small>;
  if (who === 'guest')
    return (
      <>
        <Link to="/kirish" state={{ from: price ? '/obuna' : '/' }} className={`btn ${look}`}>{!price ? tr`Bepul boshlash` : trialDays ? tr`${trialDays} kun bepul sinash` : tr`«${TARIFF_NAME[id]}» obunasini tanlash`}</Link>
        {!price ? <small>{tr`Telegram orqali kirasiz`}</small> : trialDays ? <small>{tr`Karta so'ralmaydi`}</small> : back}
      </>
    );
  const t = view?.tariff;
  if (who === 'staff' || !t || t.exempt || t.everything) return null;
  if (!price) return t.until === null ? mark(tr`Hozirgi obunangiz`) : null;
  if (t.next && !isUpgrade(id, t)) return t.next.id === id ? mark(tr`${dateOf(t.next.from)} kunidan boshlanadi`) : null;
  if (t.trialOk && trialDays)
    return (
      <>
        <button type="button" className={`btn ${look}`} onClick={() => onAsk({ id, trial: true })}>{tr`${trialDays} kun bepul sinash`}</button>
        <button type="button" className="text-link" onClick={() => onAsk({ id, trial: false })}>{tr`Hoziroq olish, ${money(tariffPrice(p, id, months))} so'm`}</button>
      </>
    );
  return (
    <>
      <button type="button" className={`btn ${look}`} onClick={() => onAsk({ id, trial: false })}>{t.id === id && isPaid(t) ? tr`Uzaytirish` : tr`«${TARIFF_NAME[id]}» obunasini olish`}</button>
      {back}
    </>
  );
}

/** Obuna yoki sinov tugaganda nima bo'ladi. */
const after = (p: Packages) => (p.plans.start.price ? tr`Keyin bitta do'kon, Ombor va Taymslotlar ochiq qoladi, ma'lumotlar o'chmaydi.`
  : p.plans.start.shops === 1 ? tr`Keyin bepul «Start» obunasida bitta do'kon ochiq qoladi, ma'lumotlar o'chmaydi.`
  : tr`Keyin bepul «Start» obunasiga o'tasiz, ma'lumotlar o'chmaydi.`);

function TrialDialog({ id, p, onClose }: { id: TariffId; p: Packages; onClose: () => void }) {
  const x = p.plans[id], name = TARIFF_NAME[id];
  const opens = [
    tr`${num(x.shops)} ta do'kon`,
    x.replies && tr`avtojavob`,
    x.promos && tr`avtomatik aksiya`,
    x.staff === null ? tr`xodimlar` : x.staff > 0 && tr`${num(x.staff)} ta xodim`,
  ].filter((line) => line !== false);
  const toast = useToast();
  return (
    <ConfirmDialog
      open
      title={tr`«${name}» obunasini ${x.trialDays} kun sinaysizmi?`}
      confirmLabel={tr`Sinovni boshlash`}
      onClose={onClose}
      onConfirm={async () => {
        await api.startTrial(id);
        toast.show({ tone: 'ok', message: tr`Sinov boshlandi: ${x.trialDays} kun «${name}» obunasidasiz` });
        onClose();
      }}
    >
      <p>{opens.length > 1 ? tr`Hozirdan boshlab ${opens.slice(0, -1).join(', ')} va ${opens.at(-1)!} ochiladi. Sinov bir marta beriladi.` : tr`Hozirdan boshlab ${opens[0]!} ochiladi. Sinov bir marta beriladi.`}</p>
      {x.slots > 0 && <p>{tr`Oylik ${num(x.slots)} ta taymslot sinovga kirmaydi, har biri ${money(p.plans.start.slotPrice)} so'm.`}</p>}
      <p>{tr`Sinov tugagach pul yechilmaydi.`} {after(p)}</p>
    </ConfirmDialog>
  );
}

function BuyDialog({ id, months, p, t, view, upgrade, onClose }: { id: TariffId; months: Months; p: Packages; t: Tariff; view: TariffView; upgrade: boolean; onClose: () => void }) {
  const toast = useToast();
  // Javob kelmay qayta bosilsa, o'sha so'rov: bot ikkinchi marta yechmaydi.
  const request = useRef(crypto.randomUUID());
  const price = tariffPrice(p, id, months);
  const back = upgrade ? t.credit : 0;
  const short = price - back - view.balance;
  const later = !upgrade && isPaid(t) ? t.until : null;
  const terms = <p>{tr`Olsangiz, `}<Link to="/oferta" target="_blank">{tr`ommaviy oferta`}</Link>{p.refundDays ? tr` shartlariga rozi bo'lasiz. ${p.refundDays} kun ichida bekor qilsangiz, ishlatilmagan kunlar puli balansingizga qaytadi.` : tr` shartlariga rozi bo'lasiz. Olingan obuna puli qaytarilmaydi.`}</p>;

  if (short > 0)
    return (
      <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="dialog" onClose={onClose} aria-labelledby="tariff-short">
        <h2 id="tariff-short" className="dialog__title">{tr`Balansda ${money(short)} so'm yetmayapti`}</h2>
        <div className="dialog__body">
          {back > 0 && <p>{tr`«${TARIFF_NAME[t.id]}» obunasining ishlatilmagan kunlari uchun ${money(back)} so'm hisobga olindi.`}</p>}
          <p>{tr`Obuna ${money(price)} so'm, balansingizda ${money(view.balance)} so'm bor. Balans Telegram botimizda to'ldiriladi, keyin shu yerga qaytib olasiz.`}</p>
          <p>{tr`Balansga tushgan pul faqat Sellerbox xizmatlariga ishlatiladi, kartaga qaytarilmaydi.`}</p>
        </div>
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>{tr`Yopish`}</button>
          {view.topUpUrl && <a href={view.topUpUrl} target="_blank" rel="noopener noreferrer" className="btn btn--primary"><Icon name="telegram" size={18} />{tr`Balansni to'ldirish`}</a>}
        </div>
      </dialog>
    );
  return (
    <ConfirmDialog
      open
      title={tr`«${TARIFF_NAME[id]}» obunasini ${num(months)} oyga olasizmi?`}
      confirmLabel={tr`${money(price)} so'mga olish`}
      onClose={onClose}
      onConfirm={async () => {
        try {
          await api.buyTariff({ id, months, price, requestId: request.current });
        } catch (e) {
          if (!(e instanceof ApiError) || !['TARIFF_WAIT', 'OFFLINE', 'TIMEOUT'].includes(e.code)) request.current = crypto.randomUUID();
          throw e;
        }
        toast.show({ tone: 'ok', message: tr`«${TARIFF_NAME[id]}» obunasi olindi` });
        onClose();
      }}
    >
      <p>
        {back > 0
          ? tr`Balansingizdan ${money(price)} so'm yechiladi, «${TARIFF_NAME[t.id]}» obunasining ishlatilmagan kunlari uchun ${money(back)} so'm qaytadi.`
          : tr`Balansingizdan ${money(price)} so'm yechiladi, ${money(view.balance - price)} so'm qoladi.`}
      </p>
      <p>{later ? tr`Obuna hozirgisi tugagach, ${dateOf(later)} kuni boshlanadi.` : t.trial ? tr`Obuna hozir boshlanadi, bepul sinov shu bilan tugaydi.` : tr`Obuna hozir boshlanadi. Tugagach avtomatik uzaymaydi.`}</p>
      {terms}
    </ConfirmDialog>
  );
}

// ---------- Hozirgi obuna ----------

function Mine({ t, p }: { t: Tariff; p: Packages }) {
  const toast = useToast();
  const { shops, locked } = useShop();
  const [canceling, setCanceling] = useState(false);
  const linked = shops.filter((s) => s.uzumShopId !== null);
  return (
    <section className="mine" aria-label={tr`Hozirgi obunangiz`}>
      <div className="mine__now">
        <p><span>{tr`Hozirgi obunangiz`}</span><strong>{tariffTitle(t)}</strong><span>{tariffMeta(t)}</span></p>
        {t.next && <p className="mine__next">{tr`Keyingisi: «${TARIFF_NAME[t.next.id]}», ${dateOf(t.next.from)} kunidan ${dateOf(t.next.until)} kunigacha`}</p>}
        {t.refund && <button type="button" className="text-link" onClick={() => setCanceling(true)}>{tr`Obunani bekor qilish`}</button>}
      </div>
      {t.shops !== null && locked.length > 0 && <Choose key={linked.map((s) => s.id).join()} limit={t.shops} open={linked} locked={locked} />}
      {t.refund && (
        <ConfirmDialog
          open={canceling}
          danger
          title={tr`Obunani bekor qilasizmi?`}
          confirmLabel={tr`Obunani bekor qilish`}
          onClose={() => setCanceling(false)}
          onConfirm={async () => {
            await api.cancelTariff(t.refund!.amount);
            toast.show({ tone: 'ok', message: tr`Obuna bekor qilindi, ${money(t.refund!.amount)} so'm balansingizga qaytdi` });
            setCanceling(false);
          }}
        >
          <p>{tr`Ishlatilmagan kunlar uchun ${money(t.refund.amount)} so'm Sellerbox balansingizga qaytadi. Ishlatgan taymslotlaringiz hisobga olingan.`}</p>
          <p>{after(p)} {tr`Bekor qilish ${dateOf(t.refund.until)} kunigacha mumkin.`}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Choose({ limit, open, locked }: { limit: number; open: { id: string; name: string }[]; locked: { id: string; name: string }[] }) {
  const toast = useToast();
  const before = open.map((s) => s.id);
  const [chosen, setChosen] = useState(before);
  const [busy, setBusy] = useState(false);
  const same = chosen.length === before.length && chosen.every((x) => before.includes(x));
  const press = (id: string) => setChosen((c) => (limit === 1 ? [id] : c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-limit)));
  async function save() {
    setBusy(true);
    try {
      await api.chooseShops(chosen);
      toast.show({ tone: 'ok', message: tr`Ochiq do'konlar almashtirildi` });
    } catch (e) {
      toast.show({ tone: 'error', message: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  }
  return (
    <div className="mine__shops">
      <p>{tr`Obunangizga ${num(limit)} ta do'kon sig'adi. Qaysilari ochiq tursin? Qolganlarining ma'lumoti o'chmaydi.`}</p>
      <div>
        {[...open, ...locked].map((s) => (
          <button key={s.id} type="button" role={limit === 1 ? 'radio' : 'checkbox'} aria-checked={chosen.includes(s.id)} onClick={() => press(s.id)}>
            {chosen.includes(s.id) && <Icon name="check" size={16} />}{s.name}
          </button>
        ))}
      </div>
      {!same && <button type="button" className="btn btn--primary btn--sm" disabled={busy || !chosen.length} onClick={() => void save()}>{tr`Saqlash`}</button>}
    </div>
  );
}

// ---------- Shartlar ----------

function Rules({ p }: { p: Packages }) {
  const list: [string, string][] = [
    [tr`Pul avtomatik yechiladimi?`, tr`Yo'q. Obunani o'zingiz uzaytirasiz. Tugashiga 3 kun qolganda Telegramda eslatamiz.`],
    [tr`Fikrim o'zgarsa-chi?`, p.refundDays
      ? tr`${p.refundDays} kun ichida bekor qilsangiz, ishlatilmagan kunlar puli Sellerbox balansingizga qaytadi. Balansdagi pul kartaga qaytarilmaydi, xizmatlarga ishlatiladi.`
      : tr`Olingan obuna puli qaytarilmaydi. Kattaroq obunaga o'tsangiz, ishlatilmagan kunlar puli hisobga olinadi.`],
    [tr`Taymslotlar tugab qolsa yoki ortib qolsa?`, tr`Tugasa, keyingisi ${money(Math.min(p.plans.pro.slotPrice, p.plans.biznes.slotPrice))} so'mdan. Pullik obunada ortib qolgani keyingi oyga bir marta o'tadi.`],
    [tr`Obuna tugasa, ma'lumotlarim o'chadimi?`, `${tr`Yo'q.`} ${after(p)}`],
  ];
  return (
    <section className="rules" aria-labelledby="rules-title">
      <h2 id="rules-title">{tr`Ko'p so'raladigan savollar`}</h2>
      <dl>{list.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
      <p><Link to="/oferta">{tr`Ommaviy ofertani o'qish`}</Link></p>
    </section>
  );
}
