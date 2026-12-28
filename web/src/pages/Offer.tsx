// Ommaviy oferta: kirmagan odamga ham ochiq. Ijrochi rekvizitlari legal.ts'da; to'ldirilmaguncha matn loyiha deb belgilanadi.
import { tr } from '../../../domain/i18n.ts';
import { Link } from 'react-router-dom';
import { MAX_STAFF, TARIFF_IDS, TARIFF_NAME, TARIFF_PAGE_NAME, tariffPrice, type Packages, type TariffId } from '../../../domain/index.ts';
import { SkeletonList } from '../components/ui.tsx';
import { money, num } from '../format.ts';
import { usePackages } from '../packages.ts';
import { OFFER_DATE, OPERATOR } from '../legal.ts';
import { dateOf } from '../tariffText.ts';

/** Obunaning tarkibi: faqat paketda bor narsalar yoziladi. */
function contents(id: TariffId, p: Packages): string {
  const x = p.plans[id];
  const staff = x.staff === null ? MAX_STAFF : Math.min(x.staff, MAX_STAFF);
  const list = [
    x.shops === 1 ? tr`${num(1)} ta do'kon` : tr`${num(x.shops)} tagacha do'kon`,
    x.slots > 0 && tr`oyiga ${num(x.slots)} ta taymslot`,
    x.replies && tr`avtojavob`,
    x.promos && tr`aksiyaga avtomatik qo'shish`,
    staff > 0 && tr`${num(staff)} tagacha xodim`,
    x.lost && tr`«Yo'qolgan tovarlar» sahifasi`,
  ].filter((line) => line !== false).join(', ');
  const shut = x.closed.map((page) => `«${TARIFF_PAGE_NAME[page]}»`).join(', ');
  const text = x.price ? tr`«${TARIFF_NAME[id]}» bir oyga ${money(x.price)} so'm: ${list}.` : tr`«${TARIFF_NAME[id]}» bepul: ${list}.`;
  return shut ? `${text} ${tr`Unda yopiq sahifalar: ${shut}.`}` : text;
}

function sections(p: Packages): [string, string[]][] {
  const { start } = p.plans;
  const paid = TARIFF_IDS.filter((id) => p.plans[id].price > 0);
  const each = (say: (id: TariffId) => string, ids = paid) => ids.map((id) => `«${TARIFF_NAME[id]}» ${say(id)}`).join(', ');
  const cheaper = ([3, 12] as const).filter((m) => p.off[m] > 0).map((m) => tr`${num(m)} oyga olinsa ${num(p.off[m])}% arzon: ${each((id) => tr`${money(tariffPrice(p, id, m))} so'm`)}.`);
  const trials = paid.filter((id) => p.plans[id].trialDays > 0);
  const fall = start.price ? tr`Obunasiz qolgan buyurtmachiga bitta do'kon, Ombor va Taymslotlar ochiq turadi.` : tr`Buyurtmachi bepul «Start» obunasiga o'tadi.`;
  return [
    [tr`Umumiy qoidalar`, [
      tr`Bu hujjat Sellerbox xizmatidan foydalanish bo'yicha ommaviy taklif (oferta). Ijrochi — Sellerbox xizmatini ko'rsatuvchi, buyurtmachi — xizmatdan foydalanadigan sotuvchi.`,
      tr`Buyurtmachi saytga kirsa, balansini to'ldirsa yoki obuna olsa, shu shartlarni qabul qilgan hisoblanadi.`,
      tr`Sellerbox mustaqil xizmat. U Uzum Market bilan bog'liq emas va uning nomidan ish yuritmaydi.`,
    ]],
    [tr`Xizmat nimadan iborat`, [
      tr`Sellerbox sotuvchiga tovar qoldig'i, foyda va hisobotlarni ko'rsatadi, nakladnoy yaratishga, taymslot topishga, sharhlarga javob yozishga va aksiyalarga tovar qo'shishga yordam beradi.`,
      tr`Hisob-kitoblar Uzum Market bergan ma'lumot va buyurtmachi kiritgan tannarx asosida chiqadi. Ular ma'lumot uchun, soliq yoki buxgalteriya hujjati emas.`,
    ]],
    [tr`Obunalar va narxlar`, [
      ...TARIFF_IDS.map((id) => contents(id, p)),
      tr`Birinchi taymslot tekin. Obunadagi sondan ortiq har bir taymslot: ${each((id) => tr`${money(p.plans[id].slotPrice)} so'm`, [...TARIFF_IDS])}. Obunasiz ${money(start.slotPrice)} so'm.`,
      tr`Obunasiga kirmagan avtojavob bir do'konga bir oyga ${money(p.repliesPrice)} so'm.`,
      ...(cheaper.length ? [cheaper.join(' ')] : []),
      tr`Ijrochi narxlarni o'zgartirishi mumkin. Yangi narx to'langan obunaga ta'sir qilmaydi.`,
    ]],
    [tr`To'lov`, [
      tr`Hamma to'lov Sellerbox balansidan yechiladi. Balans Telegram botda ko'rsatilgan usulda to'ldiriladi.`,
      tr`Obuna puli buyurtmachi saytda tasdiqlaganda bir marta yechiladi. Obuna avtomatik uzaymaydi.`,
      tr`Alohida taymslot puli faqat vaqt band qilinganda yechiladi. Joy topilmasa, pul yechilmaydi.`,
      tr`Alohida to'lanadigan avtojavob, balansda pul yetsa, har oy uzayadi. Buyurtmachi uni istalgan payt o'chiradi.`,
    ]],
    ...(trials.length ? [[tr`Bepul sinov`, [
      tr`Bepul sinash mumkin: ${each((id) => tr`${num(p.plans[id].trialDays)} kun`, trials)}. Sinov bir odamga va bir do'konga bir marta beriladi.`,
      `${tr`Oylik taymslotlar sinovga kirmaydi. Sinov tugagach pul yechilmaydi.`} ${fall}`,
    ]]] as [string, string[]][] : []),
    [tr`Bekor qilish va pulni qaytarish`, [
      ...(p.refundDays ? [
        tr`Buyurtmachi obunani olgan kunidan boshlab ${num(p.refundDays)} kun ichida saytda bekor qilishi mumkin. Shundan keyin obuna puli qaytarilmaydi. Pul Sellerbox balansiga qaytadi.`,
        tr`Qaytariladigan summa ishlatilmagan kunlar puli bo'ladi. U obuna narxidan ishlatilgan taymslotlar (har biri ${money(start.slotPrice)} so'm) ayirilganidan ko'p bo'lmaydi va 100 so'mgacha pastga yaxlitlanadi.`,
      ] : [tr`Olingan obuna bekor qilinmaydi va uning puli qaytarilmaydi.`]),
      tr`Balansdagi pul Sellerbox xizmatlariga ishlatiladi, kartaga yoki naqd qaytarilmaydi. Qonun boshqacha talab qilgan holatlar bundan mustasno.`,
      tr`Kattaroq obunaga o'tilsa, avvalgi obunaning ishlatilmagan kunlari puli balansga qaytadi va yangi obunaga hisobga olinadi.`,
    ]],
    [tr`Obuna tugaganda`, [
      `${tr`Ijrochi obuna tugashidan 3 kun oldin Telegramda xabar yuboradi, uzaytirilmasa, obuna tugaydi.`} ${fall}`,
      tr`Obunaga sig'magan do'konlar yopiladi, ma'lumoti o'chirilmaydi. Qaysi do'kon ochiq qolishini buyurtmachi tanlaydi.`,
      tr`Pullik obunada ishlatilmagan taymslotlar keyingi oyga bir marta o'tadi, obuna tugasa yonib ketadi.`,
    ]],
    [tr`Buyurtmachining majburiyatlari`, [
      tr`Buyurtmachi faqat o'ziga tegishli yoki boshqarishga huquqi bor do'konlarni ulaydi va xodimlariga bergan ruxsatlar uchun o'zi javob beradi.`,
      tr`Buyurtmachi nakladnoy, vaqt, narx va javoblarni tasdiqlashdan oldin tekshiradi. Uzum Market qoidalariga rioya qilish uning zimmasida.`,
    ]],
    [tr`Javobgarlik`, [
      tr`Taymslot topilishi Uzum Marketdagi bo'sh joyga bog'liq, shuning uchun ijrochi uni kafolatlamaydi.`,
      tr`Ijrochi Uzum Market, Telegram yoki internet ishlamay qolgani sababli yuzaga kelgan uzilishlar uchun javob bermaydi.`,
      tr`Ijrochining aybi bilan pul noto'g'ri yechilgan bo'lsa, u to'liq qaytariladi. Buning uchun Telegram botga yozish kifoya.`,
    ]],
    [tr`Shaxsiy ma'lumotlar`, [
      tr`Ijrochi buyurtmachining Telegram ismi va raqamini (ID), do'konlari, tovarlari, sotuvlari hamda o'zi kiritgan ma'lumotlarni saqlaydi. Ular faqat xizmat ko'rsatish uchun ishlatiladi.`,
      tr`Uzum API kaliti va ariza rekvizitlari shifrlangan holda saqlanadi. Uzum kabinetining paroli so'ralmaydi.`,
      tr`Buyurtmachi botga yozib, ma'lumotlarini o'chirishni so'rashi mumkin. Qonun saqlashni talab qiladigan yozuvlar bundan mustasno.`,
    ]],
    [tr`Shartlarni o'zgartirish va nizolar`, [
      tr`Ijrochi ofertani o'zgartirishi mumkin. Yangi matn shu sahifada sanasi bilan chiqadi va to'langan obunaning shartlarini yomonlashtirmaydi.`,
      tr`Nizolar avval yozishma orqali hal qilinadi. Kelishib bo'lmasa, O'zbekiston Respublikasi qonunlari bo'yicha sudda ko'riladi.`,
    ]],
  ];
}

export function OfferPage() {
  const { packages, ready } = usePackages();
  if (!ready) return <SkeletonList rows={6} />;
  return (
    <article className="page offer">
      <header>
        <h1>{tr`Ommaviy oferta`}</h1>
        <p>{tr`${dateOf(Date.parse(`${OFFER_DATE}T00:00:00Z`), 0)} tahriri`}</p>
      </header>
      {!OPERATOR && <p className="notice offer__draft">{tr`Bu matn hali loyiha: ijrochining nomi va rekvizitlari yozilgach kuchga kiradi.`}</p>}
      {sections(packages).map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          {list.map((p) => <p key={p}>{p}</p>)}
        </section>
      ))}
      <section>
        <h2>{tr`Ijrochi`}</h2>
        {OPERATOR ? (
          <dl>
            <div><dt>{tr`Nomi`}</dt><dd>{OPERATOR.name}</dd></div>
            <div><dt>{tr`INN`}</dt><dd>{OPERATOR.inn}</dd></div>
            <div><dt>{tr`Manzil`}</dt><dd>{OPERATOR.address}</dd></div>
            <div><dt>{tr`Bank rekvizitlari`}</dt><dd>{OPERATOR.bank}</dd></div>
          </dl>
        ) : <p>{tr`Rekvizitlar hali yozilmagan.`}</p>}
      </section>
      <p><Link to="/obuna">{tr`Obunalarga qaytish`}</Link></p>
    </article>
  );
}
