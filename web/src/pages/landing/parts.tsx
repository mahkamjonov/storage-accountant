// Bosh sahifadagi ishlaydigan namunalar. Sonlar o'ylab topilgan ("Misol"), haqiqiy nakladnoy yaratilmaydi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { addDays, dayMonth, lang, todayIso } from '../../../../domain/index.ts';
import { money, num } from '../../format.ts';
import { calm, type Good, type Stock } from './scene.ts';

export const Sample = () => <span className="land-sample">{tr`Misol`}</span>;
const Dona = ({ n }: { n: number }) => <>{tr`${num(n)} dona`}</>;

function Step({ good }: { good: Good }) {
  return (
    <div className="land-step">
      <button type="button" aria-label={tr`${good.name}: bittaga kamaytirish`} disabled={good.take === 0} onClick={() => good.add(-1)}><Sign /></button>
      <output className="land-num">{num(good.take)}</output>
      <button type="button" aria-label={tr`${good.name}: bittaga ko'paytirish`} disabled={good.take >= good.own} onClick={() => good.add(1)}><Sign plus /></button>
    </div>
  );
}
const Sign = ({ plus }: { plus?: boolean }) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d={plus ? 'M10 3.5V16.5M3.5 10H16.5' : 'M3.5 10H16.5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;

const Make = ({ stock }: { stock: Stock }) => <button type="button" className="land-btn" disabled={stock.total === 0} onClick={stock.press}>{stock.ready ? tr`Sonlarni o'zgartirish` : tr`Nakladnoy yaratish`}</button>;

/* ---------- Birinchi ekrandagi ro'yxat ---------- */
export function StockTable({ stock, phone }: { stock: Stock; phone: boolean }) {
  return (
    <div className="l-goods">
      <div className="l-goods__head">
        <p>{tr`Tovarlarim`} {!phone && <Sample />}</p>
        {!phone && <><span>{tr`O'z omboringizda`}</span><span className="is-uzum">{tr`Uzumda`}</span></>}
        <span>{tr`Olib borasiz`}</span>
      </div>
      <ul>
        {stock.goods.map((g) => (
          <li key={g.id}>
            <div className="l-goods__name">
              <h2>{g.name}</h2>
              {phone
                ? <p>{tr`Sizda`} <b>{num(g.own)}</b>{tr`, Uzumda`} <b className="is-uzum">{num(g.uzum)}</b></p>
                : <p className={g.take ? undefined : 'is-low'}>{g.take ? tr`Olib borsangiz, ${num(g.days)} kunga yetadi` : tr`Uzumda ${num(g.days)} kunga qoldi`}</p>}
            </div>
            {!phone && <><span className="land-num"><span className="visually-hidden">{tr`O'z omboringizda`} </span>{num(g.own)}</span><span className="land-num is-uzum"><span className="visually-hidden">{tr`Uzumda`} </span>{num(g.uzum)}</span></>}
            <Step good={g} />
          </li>
        ))}
      </ul>
      <div className="l-goods__foot">
        <p aria-live="polite">{stock.ready ? tr`Nakladnoy tayyor: ${num(stock.total)} dona` : stock.total ? tr`Jami ${num(stock.total)} dona olib borasiz` : tr`Olib boriladigan sonni tanlang`}{phone && <Sample />}</p>
        <Make stock={stock} />
      </div>
    </div>
  );
}

/* ---------- Uch joydagi yozuv ---------- */
export function ThreePlaces() {
  return (
    <div className="l-places">
      <div className="l-place l-place--note">
        <h3>{tr`Omboringizda nechta borligi daftarda`}</h3>
        <p className="l-place__hand">{tr`Krujka 40 ta`}<br />{tr`Gantel 24 ta`}<br />{tr`Guldon 18 ta mi?`}</p>
      </div>
      <div className="l-place l-place--cabinet">
        <h3>{tr`Uzumda nechta qolgani kabinetda`}</h3>
        <Row name={tr`Krujka`}>{num(6)}</Row>
        <Row name={tr`Gantel, 5 kg`}>{num(3)}</Row>
        <Row name={tr`Guldon`}>{num(2)}</Row>
      </div>
      <div className="l-place l-place--calc">
        <h3>{tr`Nechta olib borishni o'zingiz hisoblaysiz`}</h3>
        <p className="l-place__sum">20 × 0,9 − 6</p>
        <p className="l-place__sum land-num">12</p>
      </div>
    </div>
  );
}

/* ---------- Bitta ro'yxat: ombor, muddat, nakladnoy ---------- */
export function OwnStock({ stock }: { stock: Stock }) {
  return (
    <div className="l-own">
      <p className="l-own__head"><b>{tr`Omborimda nechta`}</b><Sample /></p>
      <ul>
        {stock.goods.slice(0, 3).map((g) => (
          <li key={g.id}>
            <label htmlFor={`omb-${g.id}`}>{g.name}</label>
            <input id={`omb-${g.id}`} className="land-num" inputMode="numeric" autoComplete="off" value={g.typed} onChange={(e) => g.setOwn(e.target.value)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const MONTH = 30;
export function DaysBar({ stock }: { stock: Stock }) {
  const mug = stock.goods[0]!;
  const width = Math.min(100, (mug.days / MONTH) * 100);
  return (
    <div className="l-days" style={{ '--all': `${width}%` } as CSSProperties}>
      <div className="l-days__bar" role="img" aria-label={mug.take ? tr`Uzumda 6 kunga qoldi, olib borsangiz ${num(mug.days)} kunga yetadi` : tr`Uzumda ${num(6)} kunga qoldi`}><i /><i /></div>
      <p className="l-days__marks" aria-hidden="true">
        <span>{tr`Bugun`}</span><span className="is-uzum">{tr`${num(6)}-kun`}</span>
        {mug.days >= 9 && <span className="is-all">{tr`${num(mug.days)}-kun`}</span>}
        <span className={mug.days >= 26 ? 'is-hidden' : mug.days >= 17 ? 'is-close' : undefined}>{tr`${num(MONTH)}-kun`}</span>
      </p>
      <div className="l-days__act">
        <div className="l-days__good"><b>{mug.name}</b><Step good={mug} /></div>
        <p aria-live="polite"><b>{mug.take ? tr`Olib borsangiz, ${num(mug.days)} kunga yetadi.` : tr`Uzumda ${num(6)} kunga qoldi.`}</b> {mug.take > 0 && tr`Olib bormasangiz, ${num(6)} kunda tugaydi.`} <Sample /></p>
      </div>
    </div>
  );
}

export function Sheet({ stock }: { stock: Stock }) {
  return (
    <div className={`l-sheet${stock.ready ? ' is-ready' : ''}`}>
      <p className="l-sheet__head"><b>{tr`Nakladnoy`}</b><Sample /></p>
      <ul>{stock.goods.map((g) => <li key={g.id}><span>{g.name}</span><b><Dona n={g.take} /></b></li>)}</ul>
      <p className="l-sheet__total"><span>{tr`Jami`}</span><b className="land-num"><Dona n={stock.total} /></b></p>
      <p className="l-sheet__state" aria-live="polite">{stock.ready ? tr`Tayyor, Uzumda yaratildi` : tr`Hali yaratilmagan`}</p>
    </div>
  );
}
export { Make };

/* ---------- Tunda taymslot qidirish ---------- */
const WEEK: [string, string][] = [
  [tr`Du`, tr`dushanba`], [tr`Se`, tr`seshanba`], [tr`Cho`, tr`chorshanba`], [tr`Pay`, tr`payshanba`], [tr`Ju`, tr`juma`], [tr`Sha`, tr`shanba`],
];
/** Keyingi haftaning dushanbasidan shanbasigacha. */
function nextWeek() {
  const today = todayIso();
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return WEEK.map(([short, name], i) => {
    const [, m, d] = addDays(today, ((8 - weekday) % 7 || 7) + i).split('-').map(Number);
    return { short, name, day: d!, date: dayMonth(d!, m! - 1).replace('-', '\u2011').replace(' ', '\u00a0') };
  });
}
function listed(names: string[]): string {
  const last = names.at(-1)!;
  const text = names.length > 1 ? tr`${names.slice(0, -1).join(', ')} va ${last}` : last;
  return lang() === 'ru' ? text : text[0]!.toUpperCase() + text.slice(1);
}

export function NightSearch() {
  const [week] = useState(nextWeek);
  const [days, setDays] = useState([1, 2]);
  const [looking, setLooking] = useState(false);
  useEffect(() => {
    if (!looking) return;
    const t = window.setTimeout(() => setLooking(false), calm() ? 0 : 1300);
    return () => window.clearTimeout(t);
  }, [looking, days]);
  const chosen = [...days].sort().map((i) => week[i]!);
  const first = chosen[0];
  return (
    <div className="l-night__work land-in">
      <div className="l-night__pick">
        <div className="l-night__days" role="group" aria-label={tr`Qulay kunlar, misol`}>
          {week.map((d, i) => (
            <button key={d.short} type="button" aria-pressed={days.includes(i)} aria-label={`${d.name}, ${d.date}`} onClick={() => { setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i]); setLooking(true); }}>
              {d.short}<b>{d.day}</b>
            </button>
          ))}
        </div>
        <p className="l-night__state" aria-live="polite">
          <svg className="l-night__lens" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="10" cy="10" r="6.6" /><path d="M15.2 15.2 21 21" /></svg>
          {first ? tr`${listed(chosen.map((d) => d.name))} qidirilyapti` : tr`Kamida bitta kunni belgilang`}
        </p>
      </div>
      <div className={`l-night__note${looking && first ? ' is-away' : ''}`} role="status">
        <p className="l-night__from"><b>Sellerbox</b><time>03:12</time></p>
        <p>{first ? tr`Vaqt topildi: ${first.name}, ${first.date}, soat 14:00. Nakladnoyingizga qo'yildi.` : tr`Kun belgilansa, topilgan vaqt shu yerga keladi.`}</p>
      </div>
    </div>
  );
}

/* ---------- Hamma imkoniyatlar ---------- */
function Row({ name, children, tone }: { name: string; children: ReactNode; tone?: 'uzum' | 'low' }) {
  return <p className="land-row"><span>{name}</span><b className={tone && `is-${tone}`}>{children}</b></p>;
}
const Note = ({ title, children }: { title: string; children: ReactNode }) => <><h4>{title}</h4><p className="l-feat__sub">{children}</p></>;
const sum = (n: number) => tr`${money(n)} so'm`;

/** Menyudagi har bir bo'lim, o'sha tartibda. `demo` — o'sha sahifada ko'rinadigan javobdan namuna. */
const FEATURES: { name: string; text: string; demo: ReactNode }[] = [
  { name: tr`Ombor`, text: tr`O'zingizda, Uzumda va yo'lda nechta borligi bitta ro'yxatda turadi.`, demo: <><Row name={tr`Omboringizda`}><Dona n={40} /></Row><Row name={tr`Uzumda`} tone="uzum"><Dona n={6} /></Row><Row name={tr`Yo'lda`}><Dona n={12} /></Row></> },
  { name: tr`Nakladnoy yaratish`, text: tr`Nechta olib borishni maslahat beramiz, siz tasdiqlaysiz. Uzum kabinetiga kirmaysiz.`, demo: <><Row name={tr`Krujka`}><Dona n={12} /></Row><Row name={tr`Gantel, 5 kg`}><Dona n={8} /></Row><Row name={tr`Guldon`}><Dona n={3} /></Row></> },
  { name: tr`Taymslotlar`, text: tr`Qulay kunlarni belgilaysiz. Vaqt ochilishi bilan nakladnoyingizga qo'yamiz.`, demo: <Note title={tr`Vaqt topildi`}>{tr`Payshanba, soat 14:00. Nakladnoyingizga qo'yildi.`}</Note> },
  { name: tr`Yo'qolgan tovarlar`, text: tr`Uzum qabul qilgan, lekin hisobda yo'q donani topamiz va arizasini tayyorlaymiz.`, demo: <><Row name={tr`Topshirgansiz`}><Dona n={24} /></Row><Row name={tr`Hisobda bor`}><Dona n={23} /></Row><Row name={tr`Topilmadi`} tone="low"><Dona n={1} /></Row></> },
  { name: tr`Haqiqiy tannarx`, text: tr`Har bir sotuvdan sizga qancha qolishini ko'rasiz. Zarariga ketayotgan tovar ajralib turadi.`, demo: <><Row name={tr`Sotuv narxi`}>{sum(89_000)}</Row><Row name={tr`Uzum oladi`}>{sum(22_350)}</Row><Row name={tr`Tannarx`}>{sum(42_000)}</Row><Row name={tr`Sizga qoladi`} tone="uzum">{sum(24_650)}</Row></> },
  { name: tr`Aksiyalar`, text: tr`Bir aksiya tugasa, tovar o'sha narxda keyingisiga avtomatik o'tadi.`, demo: <Note title={tr`Yangi aksiyaga o'tdi`}>{tr`Krujka, narxi o'sha: ${money(79_000)} so'm`}</Note> },
  { name: tr`Sharhlar`, text: tr`Javob ohangini bir marta tanlaysiz, qolganini Sellerbox yozadi.`, demo: <><p className="l-feat__said">{tr`Yaxshi, faqat qutisi ezilgan ekan.`}</p><p className="l-feat__reply">{tr`Uzr! Keyingisini mustahkamroq qadoqlaymiz.`}</p></> },
  { name: tr`Hisobotlar`, text: tr`Tushgan pul, sizga qolgani va oradagisi nimaga ketgani bitta sahifada.`, demo: <><Row name={tr`Dekabrda tushdi`}>{sum(31_200_000)}</Row><Row name={tr`Ketdi`}>{sum(24_900_000)}</Row><Row name={tr`Sizga qoldi`} tone="uzum">{sum(6_300_000)}</Row></> },
  { name: tr`To'lovlar kalendari`, text: tr`Uzumdan qaysi kuni qancha pul kelishini oldindan ko'rib, xaridni rejalaysiz.`, demo: <><p className="l-feat__sub">{tr`Bugun hisobingizga tushadi`}</p><p className="l-feat__big land-num">{sum(4_380_000)}</p></> },
  { name: tr`Xodimlar`, text: tr`Har bir xodimga faqat o'z ishiga kerakli bo'lim ochiladi.`, demo: <Note title={tr`Omborchi`}>{tr`Ombor va nakladnoyni ko'radi, foydani ko'rmaydi`}</Note> },
  { name: tr`Telegram xabarlari`, text: tr`Sotuv va tugayotgan tovarlar har kuni ertalab Telegramga keladi.`, demo: <Note title={tr`Kecha 38 dona sotildi`}>{tr`Krujka 6 kunga qoldi, 12 dona olib boring`}</Note> },
];
/** Karta shuncha turadi, keyin o'zi almashadi. Odam nom tanlasa yoki to'xtatsa, almashmaydi. */
const DWELL = 5500;

export function Features({ phone }: { phone: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(0);
  const [run, setRun] = useState(() => !calm());
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (phone) return;
    const io = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting), { threshold: 0.4 });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [phone]);
  useEffect(() => {
    if (phone || !run || !seen) return;
    const t = window.setTimeout(() => setNow((n) => (n + 1) % FEATURES.length), DWELL);
    return () => window.clearTimeout(t);
  }, [phone, run, seen, now]);

  if (phone)
    return (
      <ul className="l-feats-phone">
        {FEATURES.map((f, i) => (
          <li key={f.name}>
            <button type="button" aria-expanded={i === now} onClick={() => setNow(i === now ? -1 : i)}>{f.name}<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 10h14" /><path d="M10 3v14" /></svg></button>
            {i === now && <div><p>{f.text}</p><div className="l-feats-phone__stage"><div className="l-feat__card">{f.demo}<Sample /></div></div></div>}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="l-feats" ref={ref}>
      <ul className="l-feats__names">
        {FEATURES.map((f, i) => <li key={f.name}><button type="button" aria-pressed={i === now} onClick={() => { setNow(i); setRun(false); }}>{f.name}</button></li>)}
      </ul>
      <div className="l-feats__stage">
        {FEATURES.map((f, i) => (
          <article key={f.name} className={`l-feat${i === now ? ' is-now' : ''}`} aria-hidden={i !== now} aria-label={f.name}>
            <p className="l-feat__text">{f.text}</p>
            <div className="l-feat__card">{f.demo}<Sample /></div>
          </article>
        ))}
        <button type="button" className="l-feats__pause" aria-label={run ? tr`To'xtatib turish` : tr`Avtomatik almashtirish`} onClick={() => setRun(!run)}>
          <svg viewBox="0 0 18 18" width="18" height="18" fill="currentColor" aria-hidden="true"><path d={run ? 'M4 3h3.6v12H4zM10.4 3H14v12h-3.6z' : 'M5 2.5v13l10.5-6.5z'} /></svg>
        </button>
      </div>
    </div>
  );
}
