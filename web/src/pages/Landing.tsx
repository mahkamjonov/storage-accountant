// Bosh sahifa (`/`): faqat kirmagan odamga. Bitta kun osmoni: tong, kunduz, tun va yana tong.
// Asosiy gap: o'z omboridagi va Uzumdagi tovar bitta ro'yxatda, nakladnoy shu yerda yaratiladi.
// Ishlaydigan namunalar — landing/parts.tsx, ularning umumiy holati — landing/scene.ts, osmon rasmlari — landing/img (o'zimiz chizgan).
import { tr } from '../../../domain/i18n.ts';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { TARIFF_IDS, TARIFF_NAME, type Packages, type TariffId } from '../../../domain/index.ts';
import { Brand } from '../components/Brand.tsx';
import { LangPicker } from '../components/LangPicker.tsx';
import { money, num } from '../format.ts';
import { usePackages } from '../packages.ts';
import '../landing.css';
import { DaysBar, Features, Make, NightSearch, OwnStock, Sheet, StockTable, ThreePlaces } from './landing/parts.tsx';
import { PHONE, useMedia, useStock } from './landing/scene.ts';

/** Start pullik bo'lsa ham, birinchi taymslot va ko'rish bepul, lekin "bepul" deb va'da qilinmaydi. */
function Start() {
  const free = usePackages().packages.plans.start.price === 0;
  return <Link to="/kirish" state={{ from: '/' }} className="land-btn">{free ? tr`Bepul boshlash` : tr`Boshlash`}</Link>;
}

const STEPS: [string, string][] = [
  [tr`Do'koningizni ulaysiz`, tr`Uzumdagi tovarlaringizni nomi, rasmi va soni bilan o'zi oladi`],
  [tr`Omboringizdagi sonni yozasiz`, tr`yoniga Uzumdagi sonni qo'yib, qachon tugashini hisoblaydi`],
  [tr`Nechta olib borishni tanlaysiz`, tr`nakladnoyni yaratadi`],
  [tr`Qulay kunlarni belgilaysiz`, tr`bo'sh vaqtni qidirib, nakladnoyga qo'yadi`],
];

const QUESTIONS: [string, string][] = [
  [tr`Uzumga qanday ulanadi?`, tr`Kabinetingizda maxsus kalit olib, Sellerbox'ga qo'yasiz. Parol so'ralmaydi, kalit shifrlab saqlanadi.`],
  [tr`Nakladnoyni kim yaratadi?`, tr`Siz tugmani bosasiz, Sellerbox yaratadi. Buning uchun Uzumda bizga bir marta xodim huquqini berasiz va istagan payt olib tashlaysiz.`],
  [tr`O'z omborimdagi sonni qayerdan oladi?`, tr`Boshida o'zingiz yozasiz. Uzumdagi qoldiq o'zi yangilanadi, yo'ldagisi nakladnoy bo'yicha hisoblanadi.`],
  [tr`Tovarlarimni bittalab kiritamanmi?`, tr`Yo'q. Uzumdagi tovarlaringiz o'zi chiqadi. Omboringizdagi sonni ro'yxatda yozasiz yoki Excel fayldan yuklaysiz.`],
  [tr`Telefonda ishlaydimi?`, tr`Ha, telefon brauzerida ochiladi. Omborda turib ham sonni yozib qo'yasiz.`],
];

/** Kartadagi matn: faqat paketda bor narsa, narxi va sinovi admin qo'yganicha. */
const WHO: Record<TariffId, string> = { start: tr`Endi boshlayotgan sotuvchiga`, pro: tr`Savdosi har kuni bor do'konlarga`, biznes: tr`Jamoasi va bir nechta do'koni borlarga` };
function planText(id: TariffId, p: Packages): { per: string; has: (string | false)[]; act: string } {
  const x = p.plans[id];
  const has = [
    x.shops === 1 ? tr`${num(1)} ta do'kon` : tr`${num(x.shops)} tagacha do'kon`,
    // Birinchi kartada asosiy ish ham aytiladi, qolganlarida — farqi.
    id === 'start' && (x.closed.includes('taminot') ? tr`Ombor hisobi` : x.closed.includes('narx') ? tr`Ombor va nakladnoy` : tr`Ombor, nakladnoy va foyda hisobi`),
    x.slots > 0 ? tr`Oyiga ${num(x.slots)} ta taymslot ichida` : id === 'start' && tr`Birinchi taymslot bepul, keyingisi ${money(x.slotPrice)} so'mdan`,
    x.replies ? tr`Sharhlarga avtojavob` : id === 'start' && !x.closed.includes('sharhlar') && tr`Avtojavob oyiga ${money(p.repliesPrice)} so'm`,
    x.promos && tr`Aksiyadan aksiyaga avtomatik o'tish`,
    x.staff !== 0 && tr`Xodimlar uchun alohida kirish`,
    x.lost && tr`Yo'qolgan tovarlar va tayyor ariza`,
  ];
  if (!x.price) return { per: tr`muddati cheklanmagan`, act: tr`Bepul boshlash`, has };
  return x.trialDays
    ? { per: tr`so'm oyiga, ${num(x.trialDays)} kun bepul sinov`, act: tr`${num(x.trialDays)} kun sinab ko'rish`, has }
    : { per: tr`so'm oyiga`, act: tr`«${TARIFF_NAME[id]}» obunasini tanlash`, has };
}

const LINKS: [string, string][] = [['imkoniyatlar', tr`Imkoniyatlar`], ['qanday', tr`Qanday ishlaydi`], ['narxlar', tr`Narxlar`], ['savollar', tr`Savollar`]];
const Links = () => LINKS.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>);

export function LandingPage() {
  const phone = useMedia(PHONE);
  const stock = useStock(phone ? 3 : 4);
  const { packages, ready } = usePackages();
  useEffect(() => {
    document.documentElement.classList.add('has-landing');
    return () => document.documentElement.classList.remove('has-landing');
  }, []);
  return (
    <div className="land">
      <header className="l-day">
        <nav className="land-nav" aria-label="Sellerbox">
          <Link to="/" className="land-nav__brand" aria-label="Sellerbox"><Brand height={31} /></Link>
          <div className="land-nav__links"><Links /></div>
          <LangPicker compact />
          <Link to="/kirish" state={{ from: '/' }} className="land-nav__in">{tr`Kirish`}</Link>
        </nav>
        <div className="l-day__text">
          <h1>{tr`O'z omboringiz va Uzum`} <mark>{tr`bitta ro'yxatda`}</mark></h1>
          <p>{tr`Nechta olib borishni shu yerda yozasiz, nakladnoy ham shu yerda yaratiladi. Uzum kabinetiga kirmaysiz.`}</p>
          <Start />
        </div>
        <div className="l-day__goods"><StockTable stock={stock} phone={phone} /></div>
      </header>

      <main>
        <section className="land-in l-problem">
          <div>
            <h2>{tr`Odatda ${num(1)} dona nakladnoy uchun ${num(3)} ta joyga qaraysiz`}</h2>
            <p className="land-lead">{tr`Keyin hammasini kabinetga yana bir marta terasiz.`}</p>
          </div>
          <ThreePlaces />
        </section>

        <section className="l-value">
          <div className="land-in l-value__head">
            <h2>{tr`Sellerbox'da uchalasi bitta ro'yxat`}</h2>
            <p className="land-lead">{tr`Omboringizni bir marta kiritasiz. Keyin nima va nechta olib borish shu ro'yxatda hal bo'ladi.`}</p>
          </div>
          <div className="l-value__panel l-value__panel--own">
            <div>
              <h3>{tr`Omboringizni saytga ko'chirasiz`}</h3>
              <p className="land-lead">{tr`Tovarlaringiz nomi va rasmi bilan Uzumdan o'zi keladi. Siz faqat omboringizda nechta borligini yozasiz yoki Excel'dan yuklaysiz.`}</p>
            </div>
            <OwnStock stock={stock} />
          </div>
          <div className="land-in l-value__days">
            <div className="l-value__two">
              <h3>{tr`Nechta olib borish ko'rinib turadi`}</h3>
              <p className="land-lead">{tr`Uzumdagi qoldiq necha kunga yetishini sotuv tezligidan hisoblaymiz. Kerakli sonni o'zingiz tanlaysiz.`}</p>
            </div>
            <DaysBar stock={stock} />
          </div>
          <div className="l-value__panel l-value__panel--make">
            <div>
              <h3>{tr`Nakladnoy shu yerda yaratiladi`}</h3>
              <p className="land-lead">{tr`Tugmani bosasiz, sonlar ro'yxatdan nakladnoyga o'zi o'tadi. Kabinetda qaytadan yozmaysiz.`}</p>
              <Make stock={stock} />
            </div>
            <Sheet stock={stock} />
          </div>
        </section>

        <section className="l-night">
          <div className="land-in l-night__text">
            <h2>{tr`Siz uxlaysiz, biz taymslot qidiramiz`}</h2>
            <p>{tr`Uzum omboriga borishga bo'sh vaqt yo'qmi? Qulay kunlarni belgilang. Vaqt ochilishi bilan nakladnoyingizga qo'yamiz. Topilmasa, pul olmaymiz.`}</p>
          </div>
          <NightSearch />
        </section>

        <section className="land-in l-features" id="imkoniyatlar">
          <h2>{tr`Sellerbox nimalar qiladi`}</h2>
          <Features phone={phone} />
        </section>

        <section className="land-in l-steps" id="qanday">
          <h2>{tr`To'rtta ish sizdan, qolgani Sellerbox'dan`}</h2>
          <ol>{STEPS.map(([you, we]) => <li key={you}><h3>{you}</h3><p><b>Sellerbox</b> {we}</p></li>)}</ol>
        </section>

        <section className="l-price" id="narxlar">
          <div className="land-in l-price__head">
            <h2>{packages.plans.start.price ? tr`Savdongizga mos obunani tanlang` : packages.plans.start.shops === 1 ? tr`Bitta do'kon bilan bepul boshlang` : tr`Bepul boshlang`}</h2>
            <p className="land-lead">{tr`Do'konlaringiz ko'paysa, tarifni o'zgartirasiz.`}</p>
          </div>
          <ul className="land-in l-price__list">
            {TARIFF_IDS.map((id) => {
              const x = planText(id, packages);
              return (
                <li key={id} className={id === 'pro' ? 'is-main lit' : undefined}>
                  <h3>{TARIFF_NAME[id]}</h3>
                  <p className="l-price__who">{WHO[id]}</p>
                  <p className={`l-price__sum land-num${ready ? '' : ' is-hidden'}`}>{!packages.plans[id].price ? tr`Bepul` : money(packages.plans[id].price)}</p>
                  <p>{x.per}</p>
                  <ul>{x.has.map((line) => line && <li key={line}>{line}</li>)}</ul>
                  <Link to="/kirish" state={{ from: packages.plans[id].price ? '/obuna' : '/' }} className={`land-btn${id === 'pro' ? ' lit__go' : ''}`}>{x.act}</Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="land-in l-ask" id="savollar">
          <h2>{tr`Parolingiz o'zingizda qoladi`}</h2>
          <dl>{QUESTIONS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
        </section>
      </main>

      <div className="l-dawn">
        <section>
          <h2>{tr`Ertangi nakladnoyni shu yerda yarating`}</h2>
          <p>{tr`Do'koningizni ulang va omboringizni bugun saytga ko'chiring.`}</p>
          <Start />
        </section>
        <footer className="land-foot">
          <div><Brand height={31} /><p>{tr`Sellerbox mustaqil xizmat, Uzum Market kompaniyasiga tegishli emas.`}</p></div>
          <nav aria-label={tr`Sahifa oxiri`}><Links /><Link to="/oferta">{tr`Ommaviy oferta`}</Link></nav>
        </footer>
      </div>
    </div>
  );
}
