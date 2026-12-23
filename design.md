# Dizayn — Slotbox

Ilovaning yagona dizayn tizimi. Har bir yangi sahifa yoki komponent shu faylga va `web/src/tokens.css` ga tayanadi.
Yangi rang yoki o'lcham kerak bo'lsa — avval `tokens.css` ga nomli token qo'shiladi, keyin ishlatiladi.

Manba: brend fayllari «10 · Slotbox chipta, binafsha va sariq» (logotip, ranglar, shriftlar).

## Janr va tuzilma
- Janr: modern-minimal (ish quroli: tez, aniq, raqamlar ko'p).
- Ilova sahifalari: Workbench — chapda menyu (kompyuter) / pastki tablar (telefon), o'ngda ish maydoni.
- Kirish sahifasi: ikki ustun — chapda binafsha brend bloki, o'ngda kirish kartasi (telefonda ustma-ust).

## Ohang
Sotuvchi o'zini katta kompaniya boshqaruv panelida his qilishi kerak: sokin neytral fon, to'q siyoh, rang — faqat ma'no uchun.
Brend ranglari (binafsha, sariq) bezak emas: sariq faqat logotipda, binafsha — faol holat va fokusda.

## Ranglar
| Token | Qayerda |
|---|---|
| `--color-paper` / `--color-surface` | sahifa foni (deyarli oq kulrang) / jadval va kartalar (oq) |
| `--color-sunken` / `--color-hover` | jadval sarlavhasi, faol menyu, segment foni / qator ustiga kelganda |
| `--color-rule` | barcha chiziqlar |
| `--color-ink` … `--color-ink-4` | matn darajalari; `ink-4` — nol qiymatlar (nollar ko'zga tashlanmaydi) |
| `--color-primary` | asosiy tugma — brend "tun" rangi (to'q siyoh) |
| `--color-accent` (#6C1DF5) | faol menyu ikonkasi, fokus halqasi, tahrirlanayotgan maydon |
| `--color-brand-yellow` | faqat logotip |
| `--color-brand-night` | kirish sahifasidagi brend bloki va "Ariza uchun tayyor hisobot" |
| `--color-inverse` | toast va pastki "Saqlash" paneli |
| `--color-ok / warn / danger / info` | holat: yetarli / tugayapti / qolmagan / yetkazishda — yumshoq fonli "badge" |

"Yetarli" holati umuman ko'rsatilmaydi — ko'z faqat muammoga tushadi. Rangli nuqtalar ishlatilmaydi.

## Shriftlar
- Matn, tugma, jadval va kartochka sarlavhalari — **Inter**: sarlavhalar 600–650, matn 400–500, raqamlar `tabular-nums`.
- **Outfit** (`--font-title`) — "Slotbox" yozuvi, menyu bandlari va sahifa nomi (`--text-title`, 600). Boshqa joyda ishlatilmaydi.
- Sarlavhalar tik, kursiv yo'q.

## Ombor sahifasi (`/mahsulotlar`)
Asosiy sahifa. Kompyuterni yaxshi bilmaydigan sotuvchi ham izohsiz tushunishi kerak: belgi o'rniga so'z, har bir sonning ustida nomi.
1. Sarlavha: "Ombor", do'kon tanlash, "N daqiqa oldin yangilandi" (bosilsa — hozir yangilaydi); o'ngda Excel menyusi va "Omborga qo'shish" (telefonda butun kenglikda, Excel sarlavha yonida).
2. To'rtta katta tugma — ham son, ham filtr: Hammasi · Uzumda tugagan · Tez tugaydi · Uzumga yo'lda. Uzumga ulanmagan do'konda — "Tugagan", yo'lda yo'q.
3. Qidiruv (surilganda tepada qoladi).
4. Jami — oddiy gap bilan: "Hammasi: omboringizda 20 dona, Uzumda 161 dona, yo'lda 0 dona." Hisobga kirmagan narsa ochiq aytiladi. O'ngda "Tartibi" (odatda avval tugayotganlari: sotilib tugaganlari tepada, sotilmayotganlari oxirida).
5. Kartochkalar alohida, ixcham (rasm 51×68, SKU'da 39×52; telefonda 48×64): rasm, nom, holat (gap bilan, faqat muammo bo'lsa), "do'kon · N ta SKU" va uchta son: Omborimda · Uzumda · Yo'lda. Nol — "0".
   - SKU'larni ochish — chapdagi yozuvsiz strelka va butun qator. O'ngda alohida tugma yo'q (e'tibordan chetda qolardi). Hamma joyda "SKU" deyiladi, "tur" emas.
   - Filtr yoki qidiruvda mos SKU'lar o'zi ochiq turadi.
   - Qalamchali son bosilsa — shu yerda yoziladi, bir nechtasini birdan; pastda izoh, "Bekor qilish" va "Saqlash" (Enter / Esc ham). Saqlangach — "Qaytarish".
6. "Uzumda" — Uzumning o'z soni (`uzumReported`), Hisobotlar va Ta'minot rejasidagi bilan bir xil. "Tez tugaydi" — Uzumdagi son 14 kun ichida tugasa (7 kungacha qizil).
7. **Excel'dan yuklash** — oyna: 3 qadamli izoh va fayl tashlash joyi (.xlsx, .csv). Fayl o'qilgach — oldindan ko'rish: nima o'zgaradi (eski qiymat chizilgan, yangisi qalin), tannarx/narx/son soni chiplarda; omborimdagi son faqat belgilansa yoziladi ("sanab tuzatish" sifatida). Mos kelmagan va noto'g'ri qatorlar yig'iladigan ro'yxatda. Qo'llangach — "Bekor qilish" bilan xabar.

## Omborga qo'shish (`/mahsulotlar/kirim`)
- Alohida sahifa, menyusiz (fokus rejimi). Chapda katalog, o'ngda **Kirim** hujjati (≥1100px — yonma-yon, hujjat yopishqoq; undan torda — pastdagi qora panel "Kirim · N ta SKU · +M dona" va "Saqlash", bosilsa hujjat pastdan ochiladi).
- Katalog: qidiruv (nom, rang, artikul) + filtr Hammasi / Kam qolgan / Qolmagan. SKU qatori bosilsa — hujjatga tushadi (1 dona) va kursor darrov son maydoniga o'tadi; qo'shilgan qator binafsha fonda, "+" o'rnida − [son] + .
- Klaviatura: qidiruvda Enter — bitta natija bo'lsa qo'shadi, bir nechta bo'lsa birinchisiga o'tadi; ↓/↑ — ro'yxat bo'ylab; son maydonida Enter — qidiruvga qaytish; Esc — hujjat / qidiruv / sahifadan chiqish.
- Hujjat qatori: nom, "Omborda: 0 → 12", son, ixtiyoriy tannarx (yozilsa SKU tannarxi yangilanadi; joriy tannarx placeholder'da), summa, olib tashlash. Pastda jami dona va summa, "Omborga qo'shish · +N dona".
- Qoralama brauzerda saqlanadi — sahifadan chiqib qaytsa yo'qolmaydi. Excel'dan to'ldirish (Artikul/Shtrix-kod + Soni [+ Tannarx]) va namuna fayl.

## Narx va foyda (`/narx`)
Alohida sahifa (menyuda Ombordan keyin, telefonda "Foyda"): Ombor ichidagi tugma e'tibordan chetda qolardi. Ro'yxat Ombordagidek, uchta son: Tannarxi · Sotuv narxi · Foyda; odatdagi tartib — avval foydasi kami. "Yetkazish" emas, **"logistika"** deyiladi.
Tugmalar: Hammasi · Zararga sotilyapti · Tannarxi yo'q. Tepada **hisob kartochkasi** (`.calc-card`): "Oxirgi 30 kunda sizga qoldi" + katta son, qatorlar (`components/Calc.tsx`, keng kartada yonma-yon, torda ustma-ust): Sotuvdan tushdi − Uzum komissiyasi − Logistika − Tovar tannarxi − Soliq. Uzun matn yo'q. Bajarilishi kerak bo'lgan ish sariq fonda, tugmasi bilan (`.calc-todo`): soliq foizi (keyin bitta qator va "O'zgartirish"), tannarxi yo'q SKU'lar. Foyda ostida "Nega?" — kartochka ichida hisob-kitob paneli (`.slip`): qatorlar, yakuniy son va manba gapi; zararda "Zararsiz sotish uchun narx kamida…". Noma'lum haq "noma'lum" deb yoziladi, taxmin qilinmaydi. Bir nechta SKU'li kartochka sarlavhasi — tugma, ichida "Nega?" bo'lmaydi.

## Yo'qolgan tovarlar (`/yoqolgan`)
- Sarlavha — javobning o'zi: "234 dona tovaringiz topilmadi". Ostida ikki tanlov: **FBO / FBS** (alohida hisob) va "Qachon yo'qolgan" (butun davr, 3 / 6 oy, 1 yil, sanadan boshlab). Davrga faqat o'sha kundan keyin yo'qolgani aniq donalar kiradi, qolgani ochiq aytiladi.
- Kartochka: taxminiy summa, bosh harakat va hisob. Sonlarda minus belgisi yo'q: qatorlar nomi o'zi tushuntiradi.
- **"Ariza uchun tayyor hisobot"** (`.report-cta`) — sahifadagi yagona to'q blok (`--color-brand-night`), o'ngda haqiqiy arizaning bir bo'lagi, qatorlari ketma-ket yoziladi, ustiga kelganda varaq ko'tariladi. Boshqa sahifada bunday blok ishlatilmaydi.
- Oyna: chapda F.I.Sh., tashkilot, INN, hisob raqami, MFO (bir marta) va yuklab olish; o'ngda tayyor varaq, yozilgan sari to'ladi (`--color-doc`, `--font-doc` — faqat shu varaqda).
- Holatlar uchta tugmada: Topilmagan · Da'vo yuborilgan · Hal bo'lgan. Belgilash darrov, "Qaytarish" bilan. Oldin hal bo'lgan da'volar — alohida oynada: eski da'vo fayli yoki sana; saqlashdan oldin nechta dona belgilanishi ko'rinadi.
- Kartochka ochilsa — SKU'lar; "Nega?" — hisob, 1 dona narxi va taxminiy vaqti. "Yo'qolgan" deb faqat Uzumning o'z sonlaridan aytiladi, shubhali dona sanalmaydi.

## Hisobotlar (`/hisobotlar`)

1. Oy (‹ Dekabr 2026 ›), do'kon tanlash, "Excelga yuklab olish" (telefonda sahifa oxirida).
2. Sarlavha — javobning o'zi: "Dekabrda 146 dona sotildi"; ostida bitta solishtirish gapi va so'm.
3. Kunlar bo'yicha ustunlar: bitta rang, tanlangan kun — matn rangida, ustun tepasida yozuv ("15-dekabr: 12 dona sotildi"); yuqorida o'ngda eng ko'p sotilgan kun. Tegish, sichqoncha va ← → ishlaydi.
4. Eng yaxshi / Eng yomon SKU'lar — rasmi bilan (3:4), har biri butun kenglikda: kompyuterda qatorda 5 kartochka, telefonda rasmli qatorlar. "N dona sotildi" (yoki "Sotilmagan"), so'm, nomi, SKU, hozir Uzumda nechta. 5 tadan, har bir ro'yxatning o'z tugmasi bilan 10. Bitta SKU ikki ro'yxatga tushmaydi.
5. Qaytarishlar: katta foiz, nimadan hisoblangani va eng ko'p qaytgan SKU'lar. Ma'lumot yo'q bo'lsa 0% emas, "hali yig'ilmagan".

Grafikdan keyin **Oylik foyda** (`.profit`): katta son, "Har 100 so'mlik sotuvdan…", qatorlar (nomi, ingichka chiziq, summa; chiziq uzunligi sotuvga nisbatan), ostida izohlar. Keyin ikki ro'yxat: eng ko'p foyda bergan va zararga sotilgan SKU'lar. Yashil va qizil faqat yakuniy foyda/zararda.

## Ta'minot rejasi (`/taminot`)
- Bitta savolga javob: Uzumga nimadan nechta jo'natish kerak. Javob — sarlavhaning o'zi: "Uzumga 144 dona jo'nating". Jadval, ko'rsatkichlar, tab va formula yo'q. Do'kon tanlash — sarlavha ostida, Ombordagidek.
- Ro'yxat: kartochka bo'yicha blok (rasm, nom, jami), ichida SKU qatorlari: nom · "3 ta qoldi, 3 kunga yetadi" (7 kungacha qizil, 14 kungacha sariq) · "Nega?" · − [son] +. Eng tez tugaydigani tepada.
- "Nega?" — hisob oddiy gap bilan. Son o'zgartirilsa — ostida "necha kunga yetadi" va "N taga qaytarish".
- Omborimda 0: kerakli son baribir ko'rsatiladi, "Omboringizda yo'q" izohi bilan; ro'yxatning yarmidan ko'pida 0 bo'lsa — panelda bitta umumiy izoh.
- Panel (≥1100 px — o'ngda, yopishqoq; undan torda — ro'yxat tepasida): "Tovar qancha vaqtga yetsin?" (2 hafta / 1 oy / 1,5 oy / 2 oy), yetib borish kuni, "Nakladnoyni qo'lda yozmang" izohi, "Nakladnoy faylini olish" (asosiy), Nusxalash, Chop etish. Tor ekranda asosiy tugma pastda doim ko'rinadi.
- **Nakladnoy fayli** — oyna, 4 qadam: faylni yuklab olish (har do'konga alohida) → Uzum kabinetida «Ta'minlashlar» → «fayldan» → tekshirib tasdiqlash. Tannarxi yo'q kartochkalarniki shu yerda so'raladi va saqlanadi; faylga kirmaydigan SKU'lar ochiq aytiladi.
- Pastda: "N ta tovarni hozir jo'natish shart emas" — ochilsa, qo'lda qo'shish mumkin.

## Oraliq va shakl
- 4 pt shkala: `--space-2xs` (4) … `--space-2xl` (48). Faqat tokenlar.
- Burchaklar kichik: 4–14 px; tugmalar 8, jadval va kartalar 10, oynalar 14.
- Bosiladigan joy kamida 44–48 px.

## Harakat
- Faqat `transform` va `opacity`; `--ease-out`, 120–200 ms. Oyna va toast pastdan 8 px ko'tarilib chiqadi.
- `prefers-reduced-motion` da harakat o'chadi.

## Moslashuv
- Ombor, telefon (< 600): uchta son rasm ostida, nomlari bilan; faqat qidiruv tepada yopishib turadi.
- Sonlar nom yonida: 760–959 px va 1060 px dan keng ekranlarda — nomga yetarli joy bo'lganda.
- 960+: chap menyu (oq, ingichka chegara bilan), pastida hisob → Profil.
- 960 gacha: pastda beshta tab, Profil — yuqori o'ng burchakdagi dumaloq tugma; sarlavha unga joy qoldiradi.
- 320 / 375 / 414 / 768 px da gorizontal surilish yo'q.

## Profil sahifasi
- Sozlamalar ko'rinishi: har bir bo'lim — chapda nomi va izohi (900px+), o'ngda karta; telefonda ustma-ust.
- Bo'limlar: Hisob (avatar, Telegram, Chiqish) · Uzum Market (holat, oxirgi yangilanish, raqamlar, do'konlar ro'yxati, hisob sanasi, API kaliti) · Ko'rinish.
- Xavfli amal ("Uzum'ni uzish") asosiy kartadan alohida, tasdiqlash oynasi bilan.

## Bildirishnomalar (Profil)
- Panel: Telegram belgisi, "Kunlik hisobot", holati ("Har kuni 09:00 da"), o'ngda yoqish/o'chirish tugmasi (`.switch`).
- Sozlamalar: yuborish vaqti (06:00–22:00, Toshkent), ogohlantirish (7/14/21/30 kun). Pastda — oxirgi yuborilgan vaqt va "Hozir yuborish".
- Xabar: "Tugadi (sotilayotgan edi)", "Uzumga jo'nating", "N kun ichida tugaydi" bo'limlari; aytadigan gap bo'lmasa, rejali xabar yuborilmaydi.
