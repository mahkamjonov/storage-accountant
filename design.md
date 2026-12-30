# Dizayn — Sellerbox (avvalgi Slotbox)

Ilovaning yagona dizayn tizimi. Har bir yangi sahifa yoki komponent shu faylga va `web/src/tokens.css` ga tayanadi.
Yangi rang yoki o'lcham kerak bo'lsa — avval `tokens.css` ga nomli token qo'shiladi, keyin ishlatiladi.

Manba: `identity/` (logotip, ranglar, shriftlar, ikonkalar).

## Brend (2026-12-27 dan hamma sahifada)
- Hamma sahifa, kirish, taklif sahifasi, menyu va ilova belgisi (manifest) bitta uslubda. Ranglar `tokens.css` ning `:root` qismida; `.sb-night` — to'q yuzalar uchun. Yangi sahifa uslublari `sellerbox.css` da.
- **Nom**: matnda "Sellerbox", bot haqida "Telegram botimiz" (bot nomi alohida o'zgaradi). `PAST_SALE_REASON` ichidagi eski nom bazada saqlangan, unga tegilmaydi.
- **Ranglar**: binafsha `#6B0FC9` (asosiy tugma, faol holat), sariq `#FFDF1F`, "tun" `#24093F` (matn va menyu foni), och binafsha `#EBDDFB` (belgi va tanlangan), sahifa foni `#F6F4F9`. Kulranglar ham shu ohangda, toza kulrang yo'q.
- **Yuza**: oq, ramkasiz, `--shadow-panel` ajratadi; ro'yxat ichida faqat ingichka gorizontal chiziq.
- Gradient, nurli soya va bezak yo'q. Har bir son yonida nomi yoki birligi turadi.

## Janr va tuzilma
- Janr: modern-minimal (ish quroli: tez, aniq, raqamlar ko'p).
- Ilova sahifalari: Workbench — chapda menyu (kompyuter) / pastki tablar (telefon), o'ngda ish maydoni.
- Kirish sahifasi: ikki ustun — chapda binafsha brend bloki, o'ngda kirish kartasi (telefonda ustma-ust).

## Ohang
Sotuvchi o'zini katta kompaniya boshqaruv panelida his qilishi kerak: sokin neytral fon, to'q siyoh, rang — faqat ma'no uchun.
Brend ranglari (binafsha, sariq) bezak emas: sariq faqat logotipda, "To'ldirish"da va to'q blokdagi bosh tugmada ("Nakladnoy yaratish", "Nakladnoyni olish", "Hisobotni yuklab olish", "Avtomatik qo'shishni yoqish"), binafsha — faol holat va fokusda.

## Ranglar
| Token | Qayerda |
|---|---|
| `--color-paper` / `--color-surface` | sahifa foni (deyarli oq kulrang) / jadval va kartalar (oq) |
| `--color-sunken` / `--color-hover` | ichki och blok / qator ustiga kelganda |
| `--color-track` | bo'lim tugmalari (segment) foni; tanlangani oq |
| `--color-rule` | barcha chiziqlar |
| `--color-ink` … `--color-ink-4` | matn darajalari; `ink-4` — nol qiymatlar (nollar ko'zga tashlanmaydi) |
| `--color-primary` | asosiy tugma — binafsha |
| `--color-accent` (#6B0FC9) | tanlangan holat, fokus halqasi, tahrirlanayotgan maydon |
| `--color-brand-yellow` | logotip, "Nakladnoyni olish" va "Hisobotni yuklab olish" tugmalari |
| `--color-brand-night` | kirish sahifasidagi brend bloki va "Ariza uchun tayyor hisobot" |
| `--color-inverse` | toast |
| `--color-ok / warn / danger / info` | holat: yetarli / tugayapti / qolmagan / yetkazishda — yumshoq fonli "badge" |

"Yetarli" holati umuman ko'rsatilmaydi — ko'z faqat muammoga tushadi. Rangli nuqtalar ishlatilmaydi.

## Shriftlar
- Matn, tugma, jadval va kartochka sarlavhalari — **Inter**: sarlavhalar 600–650, matn 400–500, raqamlar `tabular-nums`.
- **Commissioner** (`--font-display`, 780, FLAR 100, VOLM 100) — sahifa nomi va sahifadagi bitta katta son. Kirillchada ham shu.
- Sarlavhalar tik, kursiv yo'q.

## Ombor sahifasi (`/mahsulotlar`)
Asosiy sahifa. Kompyuterni yaxshi bilmaydigan sotuvchi ham izohsiz tushunishi kerak: belgi o'rniga so'z, har bir sonning ustida nomi.
1. Sarlavha: "Ombor", do'kon tanlash, "N daqiqa oldin yangilandi" (bosilsa — hozir yangilaydi); o'ngda Excel menyusi.
2. Doim tepada turadigan qator (`.stock-bar`, surilganda ham qoladi): qidiruv, "Nakladnoy yaratish" (Ta'minlashlar sahifasiga o'tadi), "Uzumdan tashqari sotuv" va asosiy tugma "Omborga qo'shish". Tor ekranda tugmalar qidiruv ostida yonma-yon.
3. **Jami** (`.stock-total`): katta son, "dona, jami tovaringiz", yonida ulushlar chizig'i va izohi: Omborimda · Uzumda · Yo'lda. Filtr yoki qidiruvda "dona, ko'rinib turgani". Kartochkadagi sonlar yig'indisiga doim teng.
4. **Ro'yxat bitta oq yuzada** (`.stock-body`). Tepasida filtrlar: Hammasi · Uzumda tugagan · Tez tugaydi · Uzumga yo'lda (ulanmagan do'konda "Tugagan", yo'lda yo'q). 1300 px dan keng ekranda yorliq, undan torda to'rtta tugma (telefonda 2×2). O'ngda yoki ostida "Tartibi".
5. Qatorlar (rasm 52×66, SKU'da 42×54, **SKU rasmi doim ko'rinadi**): rasm, nom, "do'kon · N ta SKU", holat belgisi (faqat muammo bo'lsa; tugagani qizil, tez tugaydigani sariq, ikkalasi bo'lsa ikkita belgi) va uchta son: Omborimda · Uzumda · Yo'lda. Nol — "0".
   - SKU'larni ochish — butun qator, strelka "N ta SKU" yonida. Ochilgan SKU'lar och fonli blokda. Hamma joyda "SKU" deyiladi, "tur" emas.
   - Filtr yoki qidiruvda mos SKU'lar o'zi ochiq turadi.
   - "Omborimda" soni joyida yoziladi va o'zi saqlanadi (`.money-field`, `count`), xuddi tannarxdek: "Saqlash" ham, "Bekor qilish" ham yo'q. Bo'sh qoldirilsa avvalgi son turadi, Enter — keyingi maydon, Esc — saqlanmagani bekor. Maydondan chiqilgach xabarda "Qaytarish".
6. "Uzumda" — Uzumning o'z soni (`uzumReported`), Tovarlar tahlili va Ta'minlashlardagi bilan bir xil. "Tez tugaydi" — Uzumdagi son 14 kun ichida tugasa (7 kungacha qizil).
7. **Excel'dan yuklash** — oyna: 3 qadamli izoh va fayl tashlash joyi (.xlsx, .csv). Fayl o'qilgach — oldindan ko'rish: nima o'zgaradi (eski qiymat chizilgan, yangisi qalin), tannarx/narx/son soni chiplarda; omborimdagi son faqat belgilansa yoziladi ("sanab tuzatish" sifatida). Mos kelmagan va noto'g'ri qatorlar yig'iladigan ro'yxatda. Qo'llangach — "Bekor qilish" bilan xabar.

## Uzumdan tashqari sotuv (oyna) va Tovar tarixi
- Nomi doim **"Uzumdan tashqari sotuv"** ("Boshqa joyda sotdim" rad etilgan). Oynasi "Omborga qo'shish" bilan bir xil (`.receive-dialog.outside`): faqat omborda bor SKU'lar, soni, 1 dona narxi (shart), qayerda sotildi, kuni. Ombordan ayiriladi, puli va foydasi Moliyaga qo'shiladi (soliq va YATT limiti ham shu tushumdan); Uzum sotuv tezligi, jo'natish tavsiyasi, komissiya va buyurtmalarga ta'sir qilmaydi.
- **Tovar tarixi** SKU bosilganda chiqadi (son bosilganda emas: u joyida yoziladi). Yon oyna, telefonda pastdan. Ikki bo'lim: Omborimda · Uzumda. Har yozuvda nima bo'lgani, sababi (nakladnoy, buyurtma, qayerda va necha pulga), + yoki − va shundan keyin nechta bo'lgani. Hisob aniq chiqmasa bu son aytilmaydi. Faqat qo'lda yozilgani bekor qilinadi, avval nechta bo'lishi aytiladi.

## Omborga qo'shish (oyna)
- Ombor sahifasi ustida ochiladigan oyna (`.receive-dialog`), telefonda butun ekran. Alohida sahifa yo'q; eski `/mahsulotlar/kirim` havolasi shu oynani ochadi.
- Bitta ro'yxat: tepada qidiruv va Hammasi / Tugayapti / Tanlangan. "+" bosilsa, o'sha qatorning o'zida son va ixtiyoriy tannarx (joriysi placeholder'da) ochiladi.
- Pastda kelgan kuni, "Tozalash" va bitta tugma: "N donani qo'shish". Hech narsa tanlanmaganda — Excel fayl va namuna.
- Oyna yopilsa, yozilgani o'chmaydi: tugmada nechta SKU kutayotgani ko'rinadi. Saqlangach — "Qaytarish".

## Haqiqiy tannarx (`/narx`)
Bitta savol: **qaysi tovarning narxi noto'g'ri?** Alohida sahifa (menyuda Ombordan keyin, telefonda "Narx"). Umumiy foyda bu yerda yo'q — u faqat Moliyada, ikki xil son bo'lmasin.
- Sarlavha ostida qisqa tushuntirish (`.cost-lead`): Uzumdagi tannarx xato bo'lishi mumkin, haqiqiysi yozilsa hisob aniqroq. Ustun nomi ham "Haqiqiy tannarx" (ruscha "Моя себестоимость": uzunroq nom menyu va ustunga sig'maydi).
- Undan keyin soliq: birinchi marta savol (`.calc-todo`), keyin bitta qator va "O'zgartirish". Tugmalar: Hammasi · Zararga sotilyapti · Tannarxini tekshiring (Uzumdan olingan) · Tannarxi yo'q.
- **Har SKU'da hisob ko'rinib turadi va qo'shilib chiqadi**: Sotuv narxi − Uzum oladi − Haqiqiy tannarx = Sizga qoladi. "Uzum oladi" — komissiya va logistika (soliq bo'lsa nomi "Uzum va soliq"); bosilsa qatorma-qator ochiladi (`.slip`): foizi, "zararsiz" narx, oxirgi 30 kundagi haqiqiy narx, qayerdan olingani. Telefonda 2 × 2, 600px dan bitta qator. "Yetkazish" emas, **"logistika"**.
- **Taxminiy tannarx "zarar" demaydi.** Tannarx Uzumdan olingan bo'lsa: sariq "Tannarxini tekshiring", yakuniy son sariq, ostida "taxminan". Qizil faqat sotuvchining o'z tannarxida. Uzumdagisi to'g'ri bo'lsa, "To'g'ri" bir bosishda tasdiqlaydi.
- Bir nechta SKU'li kartochkada oraliq ("−60 … 11 ming") yo'q: ish gap bilan aytiladi ("3 ta SKU tannarxini tekshiring, 2 tasiga kiriting"). Hamma tannarx aniq bo'lsagina "9 055 dan 15 475 gacha" chiqadi.
- Bitta gap bir marta: SKU qatorida zarar yorlig'i yo'q, uni yakuniy sonning o'zi aytadi. Son o'rniga "yo'q" yozilmaydi, nima qilish kerakligi yoziladi ("Tannarxni kiriting").
- Tartib — avval foydasi kami; taxminiy va noma'lumlari oxirida, ko'p sotilgani oldin.
- Uzumdagi narx qalamcha bilan o'zgaradi (narx oynasi). Uzumda narxi yo'q SKU'da qo'lda yoziladi va ochilgan hisobda boshqa narxni sinab ko'rish mumkin.
- **Tannarx joyida yoziladi va o'zi saqlanadi** (`.money-field`): "Saqlash" ham, "Bekor qilish" ham yo'q. SKU'niki — faqat o'shaniki; kartochkaniki — ichidagi hamma SKU'niki (yozilayotganda ustida "N ta SKU'ga"). Hisob yozish bilan o'zgaradi, Enter — tannarxi kiritilmagan keyingisi, Esc — saqlanmagani bekor.
- Tannarx o'zgarsa — bugundan boshlab. Xabarda "Eski sotuvlarga ham" (xato tuzatish uchun) va "Qaytarish".
- Noma'lum haq "noma'lum" deb yoziladi, taxmin qilinmaydi.

## Yo'qolgan tovarlar (`/yoqolgan`)
- Ro'yxat Ombor va Haqiqiy tannarx bilan bir xil: bitta oq yuza (`.stock-body`), tepasida bo'limlari.
- Sarlavha — javobning o'zi: "234 dona tovaringiz topilmadi". Ostida **FBO / FBS** (alohida hisob; FBS'da yo'qolgani bo'lmasa, tanlov ko'rinmaydi) va "Qachon yo'qolgan" (butun davr, 3 / 6 oy, 1 yil, sanadan boshlab). Davrga faqat o'sha kundan keyin yo'qolgani aniq donalar kiradi, qolgani ochiq aytiladi.
- Kartochka: taxminiy summa, bosh harakat va hisob. Sonlarda minus belgisi yo'q: qatorlar nomi o'zi tushuntiradi. Narxi yo'q dona bo'lsa, summaning tagida ochiq aytiladi ("Bu 24 donadan 12 tasi uchun"), "Narxini kiritish" esa shu kartochkada ochiladi (`PriceList`): yozilgani o'zi saqlanadi, summa va arizaga tushadi. Uzumning o'z narxi chiqsa, u ustun.
- Ariza yuklab olingach, keyingi kirishda sariq qatorda "Arizani Uzumga yubordingizmi?" (30 kungacha). "Ha" — faqat o'sha fayldagi donalar "Da'vo yuborilgan"ga o'tadi, kartochkada yuborilgan kuni turadi. Uzum javobini bilmaymiz, shuning uchun "javob yo'q" deb yozilmaydi.
- **"Ariza uchun tayyor hisobot"** (`.report-cta`) — sahifadagi yagona to'q blok (`--color-brand-night`), o'ngda haqiqiy arizaning bir bo'lagi, qatorlari ketma-ket yoziladi, ustiga kelganda varaq ko'tariladi. Bunday blok boshqa sahifada yo'q.
- Oyna: chapda F.I.Sh., tashkilot, INN, hisob raqami, MFO (bir marta) va yuklab olish; o'ngda tayyor varaq, yozilgan sari to'ladi (`--color-doc`, `--font-doc` — faqat shu varaqda).
- Holatlar uchta tugmada: Topilmagan · Da'vo yuborilgan · Hal bo'lgan. Belgilash darrov, "Qaytarish" bilan. Oldin hal bo'lgan da'volar — alohida oynada: eski da'vo fayli yoki sana; saqlashdan oldin nechta dona belgilanishi ko'rinadi.
- Kartochka ochilsa — SKU'lar; "Nega?" — hisob, 1 dona narxi va taxminiy vaqti. "Yo'qolgan" deb faqat Uzumning o'z sonlaridan aytiladi, shubhali dona sanalmaydi.

## Moliya (`/moliya`)

Bitta savol: **pulim qayerda va menga qancha qoldi?** Namuna: `identity/mablaglar/mablaglar-2.html`, hisob: `domain/money.ts`.

- Tepada uchta karta: Umumiy balans (binafsha, bugungi holat, hamma do'kon), Sof foyda, Tushum. Har biri bosilsa, yondan oyna ochiladi: nima degani va nimadan yig'ilgan.
- Doira va ro'yxat: qismlar yig'indisi doim tushumga aniq teng. Tannarxi yozilmagan sotuv alohida qism, foydaga qo'shilmaydi. Yig'ilmagan son 0 emas, "yig'ilmoqda".
- Har qism doim o'z rangida (`--color-part-*`). Taxminiy foyda (tannarxi Uzumdan) sariq, yashil yoki qizil emas.
- Kunlar grafigi bitta: ustun tushum, uning pastki qismi sof foyda (bitta o'lchovda, ikkiga almashtirgich yo'q). Zarar nol chizig'idan pastda.
- Pullik saqlash ikkiga bo'linadi: Qaytarishni saqlash va Tovarni saqlash.
- Buyurtmalar faqat FBO, FBS, DBS bo'yicha, "Hammasi" yo'q.
- Atamalar bitta joyda: `web/src/pages/money/terms.ts`.

## Tovarlar tahlili (`/tahlil`, eski `/hisobotlar` shu yerga o'tadi)
Dizayn: `identity/tovarlar-tahlili`. Uch savol: qaysi tovar foyda beryapti, foyda nega o'zgardi, tovarlar nega qaytyapti.
1. Sarlavha ostida bir gap: sahifa nima haqida. Do'kon tanlash, Excel (hamma SKU'lar).
2. **Tovarlaringiz holati**: doim oxirgi 30 kun. Chapda guruhlar, birinchisi va ochig'i "Hamma tovarlar" (foydasi bo'yicha), keyin Tugagan va tugayotgan · Foydasi kam · Sekin sotilayotgan · Ko'p qaytarilgan · Tannarxi aniq emas. Bo'sh guruh ko'rinmaydi. Guruh nomi — tovarning holati, buyruq emas. Rad etilgan: "Nima qilish kerak", "Sotilmay yotibdi" (tushunarsiz, notabiiy).
3. **Oldingi davr bilan solishtirish**: muddat faqat shu qismga. "Sof foyda … kamaydi" va sabablari; yig'indisi Moliyadagi farqqa so'migacha teng (`domain/goods.ts`). Sabab bosilsa, o'ngda qaysi tovar yoki xarajatdan ekani. Oldingi davr to'liq bo'lmasa solishtirilmaydi, sababi yoziladi.
4. **Tovarlar nega qaytarilgan**: foiz, sabablar, o'ngda tovarlar; sabab bosilsa — shu sabab bilan qaytganlari va maslahat.
- Taxminiy (tannarxi Uzumdan) hisobda qizil, yashil va "zarar" so'zi yo'q: "≈" va sariq.
- Atamalar bitta joyda: `web/src/pages/goods/states.ts`.

## Muddat va kun tanlash
- Hamma sahifada bitta: `components/PeriodPicker.tsx` (muddat), `DayField` (bitta kun, `components/Calendar.tsx`). Brauzerning o'z ro'yxati va sana maydoni ishlatilmaydi.
- Tugma ostida oyna (`Pop`), telefonda pastdan chiqadi. Tepada tayyor muddatlar, ostida "Oylar" (yil va 12 oy) yoki "Kunlar" (birinchi va oxirgi kun bosiladi). Tanlangan zahoti yopiladi, fokus tugmaga qaytadi. Ma'lumoti yo'q oy va kelajak bosilmaydi.

## Uzumdagi narx oynasi
"Haqiqiy tannarx"da Uzum narxi yonidagi qalamcha oyna ochadi: bitta katta son, − va +, sirpang'ich, ostida bitta sotuvdan qoladigan pul. Saqlansa narx Uzumda o'zgaradi. Uzum rad etsa, uning o'z sababi ko'rsatiladi.

## Nakladnoy yaratish (`/taminot/vaqt`, `/taminot/:do'kon/:raqam`)
- Faqat bot serveri ulangan bo'lsa ishlaydi; bo'lmasa Excel fayl yo'li o'zgarmaydi.
- **"Qachon olib borasiz?" surilmaydi**: hammasi bitta ekranda. Kun balandligi ekran balandligidan hisoblanadi (`--cell`, `--rest`), soatlar ustma-ust, bitta ustunda (oltitadan oshsa ikkinchi ustun). Telefonda hisob pastki panelga yig'iladi.
- **Hamma kun bir xil ko'rinadi**: faqat son, rang, belgi yoki "bo'sh" yozuvi yo'q, ajralib turadigani faqat tanlangani. Bo'sh vaqt bormi yoki taymslotni biz qidiramizmi, o'ngdagi blokda aytiladi (`.pick__state`: yashil belgi yoki lupa). "Band" so'zi va "3 ta vaqt" kabi sanoq yozilmaydi.
- Kalendar eniga cho'zilmaydi (ko'pi bilan 448px): qator ko'z bilan oson o'qiladi. Soatlar yoki uch qadam uning o'ngida, telefonda ostida. O'chiq ko'rinadigani faqat o'tgan kunlar.
- Bitta yaxlit kalendar, 5 hafta, shu haftadan boshlab (oylarga bo'linmaydi, eng yaqin vaqtlar kartalari yo'q: kalendarni takrorlardi). Eng yaqin ochiq vaqt oldindan tanlangan. Tanlangan kun bo'yicha: soatlar yoki uch qadam (nakladnoy yaratiladi → qidiramiz → band qilib yozamiz). Qidiruvga bir nechta kun belgilanadi; oxirgisi olib tashlansa, eng yaqin ochiq vaqtga qaytadi.
- **Vaqti bor nakladnoyda** "Vaqtni o'zgartirish": bo'sh kun ham, qidiriladigan kun ham bosiladi. Qidiruv boshlangach **eski vaqt saytda hech qayerda yozilmaydi** (nakladnoy, ro'yxat, Taymslotlar): odam qidiruv boshlanmagan deb o'ylardi. Uzumda esa u joy topilguncha turadi; qidiruv to'xtatilsa yoki topmasa, yana ko'rinadi; hozirgi vaqtga 12 soat qolganda qidiruv to'xtaydi. Hozirgi vaqtning o'zi taklif qilinmaydi, oldindan hech narsa tanlanmaydi.
- O'ngdagi blok Ta'minlashlardagi to'q nakladnoy blokining davomi: rasmlar, jami, qayerga, qachon, taymslot narxi "joy topilsa" degan izoh bilan, sariq tugma.
- Uslub nomlari `.when-cal`, `.when-day`. `.cal`, `.month`, `.day` — To'lovlar kalendariniki.
- Nakladnoy sahifasi: tepada to'q blokda (`.visit.sb-night`) vaqt va manzil (nusxalash tugmasi yo'q), ostida ikki ish (nakleyka, dalolatnoma; har birida binafsha tugma va "Tayyor" belgisi) va ichidagi tovarlar ("33 dona" birligi bilan). "Qutiga joylang" ko'rsatmasi yo'q (kerak emas). Vaqti tanlanmagan bo'lsa, sariq tugma "Vaqt tanlash". Kompyuterda bitta ekranga sig'adi.
- Ruxsat oynasi faqat do'konda bizning xodim yo'q bo'lsa chiqadi. Narx, bepul taymslot va balans botdan olinadi.

## Taymslotlar (`/taymslotlar`)
- Oq guruhlar (`.slot-group`), shu tartibda: "Topildi" (yangi topilgani, ko'rib chiqilguncha), "Qidirilmoqda", ostida yonma-yon "Vaqti tanlanmagan" (qidiruvi topmay tugagani tepada, tugmasi bilan) va "Vaqti tayyor" (yaqini oldin). Qator nakladnoy sahifasini ochadi, orqaga tugmasi shu yerga qaytaradi.
- **Qidiruv belgisi — harakatdagi lupa** (`HuntLens`, sana katagi o'rnida): binafsha halqa, sariq dasta, silliq aylanadi. Sahifadagi yagona harakat shu. Topilgach o'rniga odatiy sana katagi chiqadi. Yonida "5 soniya oldin tekshirildi" — botning haqiqiy yozuvi. Harakat kamaytirilgan bo'lsa, lupa qimirlamaydi. Rad etilgan: bosqichli kuzatuv, soatlar jadvali ("oshib ketdi"), sana ko'taradigan quti ("tushunarsiz").
- Menyuda "Taymslotlar" yonida dumaloq son: och binafsha — nechta qidirilmoqda, yashil — nechta topildi. Yashili sahifa ko'rilgach o'chadi; telefonda bittasi ko'rinadi, topilgani ustun.
- **Son bilan sahifa bir xil narsani aytadi.** Menyudagi son hamma do'konniki. Bitta do'kon tanlangan bo'lsa, sarlavha ostida qolgani yoziladi: "ecodom do'konida ham 1 ta qidirilmoqda · Ko'rish" (`.slot-elsewhere`, ko'pi bilan 3 ta do'kon). Do'kon tanlash oynasida ham har do'kon ostida nechta ekani turadi. Topilgani har do'kon bo'yicha alohida ko'rilgan bo'ladi.
- So'rov har 20 soniyada, faqat Taymslotlar va Ta'minlashlarda, qidiruv ketayotganda, oyna ochiq va odam 10 daqiqa ichida nimadir qilgan bo'lsa (`searches.tsx`). Boshqa sahifalarda ochilganda va oynaga qaytilganda. Uzumga so'rov ketmaydi.

## Menyu
- To'rt guruh, nomi yozilmaydi (kerak emas deyilgan), orasida ingichka chiziq; ko'p ochiladigani tepada: Tovar (Ombor, Ta'minlashlar, Taymslotlar — tartibi o'zgarmaydi) · Pul va foyda (Moliya, Tovarlar tahlili, Haqiqiy tannarx, To'lovlar kalendari) · Savdo (Aksiyalar, Sharhlar, Yo'qolgan tovarlar). Yon panelda faqat har kungi ish: hisobga tegishlisi profil menyusida.
- "Tun" fonida, guruhlar orasida ochiq joy (chiziq yo'q, Uzum kabinetidagidek). Nomlar Inter 400; faol band ham qalin emas: binafsha fon, oq yozuv, sariq ikonka. To'rtinchi guruh: Xodimlar (faqat egasiga). Qatorlar siqilmaydi: orasi 4px, guruhlar orasi 14px, balandligi ekranga qarab 30–44px (`--row`, `--fix`), aylantirish chiqmaydi. Sariq tugma bitta: obuna taklifi turganda uniki, bo'lmasa "To'ldirish". "Yana" oynasida ham shu guruhlar.

## Yon paneldagi obuna taklifi (`Upsell`)
- Ixcham to'q karta (228px da 156px baland): o'ng yuqori burchagidan sariqdan binafshaga o'tadigan nur, logotip va yonida obuna nomi (sariq belgi), bitta gap (ikki qatorgacha), bitta oq tugma. Butun karta /obuna ga olib boradi. Kursor kelganda faqat nur biroz kengayadi.
- Matn odamning holatidan: sinov ishlatilmagan — "Sharhlarga siz emas, biz javob yozamiz"; sinov tugagan — shu va oylik narx; sinovda — nima to'xtab qolishi va necha kun qolgani; Pro — o'zining topilmagan tovarlari soni, bo'lmasa Biznesda nechta do'kon ishlashi; tugashiga 5 kun — uzaytirish. Biznes, VIP va "Hammasi ochiq" odamga chiqmaydi (admin yangi sotuvchinikini ko'radi), xodimga ham.
- **Shu ko'rinish obunaga undaydigan hamma joyda** (`.lit`, ranglari `--color-lit-*`, `components/Lit.tsx`): yopiq sahifa va Yo'qolgan tovarlar (`LitOffer`), sig'magan do'konlar eslatmasi va xodimlar soni to'lgani (`.lit-line`), Aksiyalardagi taklif obunada yopiq bo'lsa, Obuna sahifasida Biznes, bosh sahifada Pro. Boshqa ishga (saqlash, yaratish) ishlatilmaydi: shunda bu nur har doim obuna degani. Matn nurning sariq joyiga tushmaydi.
- Sonlar faqat sotuvdagi obunalardan va sotuvchining hisobidan. Shoshirish, chizilgan narx, o'ylab topilgan natija yo'q; sinovga kirmaydigan taymslot va'da qilinmaydi.
- Menyu undan muhim: ekran pasaysa avval balans ism ostiga o'tadi, keyin (880px dan past) gap yo'qoladi: logotip, obuna nomi va tugma qoladi (90px). Telefonda "Yana" oynasining oxirida.

## Do'kon ulash (`/dokonlar`, profil menyusidan)
- Sellerbox raqamini sotuvchining do'koniga menejer qilib qo'shish (Uzum kaliti EMAS). Tepada do'konlar: nomi, ID (kalitdan ma'lum, yozilmaydi), Ulangan / Ulanmagan. Ulanmagani bo'lsa, ostida to'rt qadam va bitta tugma.
- Uzum API kaliti Profilda (`/profil#uzum`). Kaliti yo'q egasiga birinchi kirishda ilova o'rniga bitta qadam chiqadi (`FirstKey`): kalit maydoni, til, yordam, chiqish, xodim bo'lsa boshqa hisobga o'tish.

## Profil menyusi (`ProfileMenu`)
- Ism bosilganda sahifa emas, menyu ochiladi: kompyuterda ism ustida (312 px), telefonda pastdan. Ism ostida obuna nomi, xodimda kim uchun ishlayotgani.
- Tartibi: kim (ism, Telegram) · hisoblar (bir nechta bo'lsa) · Obuna, Balansni to'ldirish, Do'kon ulash, Uzum API kaliti, Telegram hisoboti (faqat egasiga) · **Til va Ko'rinish shu yerda bir bosishda almashadi** · Bog'lanish, Taklif qoldirish, Chiqish. Shu bo'limlar yon panelda va "Yana"da takrorlanmaydi.
- Yorug' oyna, pastga qarab salgina binafsha (`--color-pm-end`); ustiga borilgan qator oq va yumshoq soyali.

## Tillar
- O'zbekcha (lotin), o'zbekcha (kirill), ruscha. Kirishda, profil menyusida va Profilda tanlanadi (`LangPicker`).
- Yangi matn doim tr`...` ichida, to'liq gap bo'lib yoziladi: ruschada so'z tartibi va son shakli boshqa, bo'laklardan gap yig'ilmaydi.
- Ruscha matn 20–30% uzunroq: yangi blok uchala tilda 320 px da tekshiriladi.

## Balans (`Wallet`)
- Egasiga har sahifada ko'rinadi: kompyuterda chap menyu pastida, Profil ustida; telefonda yuqori qatorda (`.topbar`), Profil tugmasi yonida. Nakladnoy yaratish oynalarida telefonda yashirin.
- Butun blok bitta havola: botda to'ldirish oynasi ochiladi. Xodimga ko'rinmaydi.

## Obuna yangilash (`/obuna`) va Oferta (`/oferta`)
- **Odatiy narx sahifasi**: Start, Pro, Biznes yonma-yon, tepasida muddat (1, 3, 12 oy). Ehtiyoj hisoblagichi va taqqoslash jadvali rad etilgan ("juda murakkab"). Har kartada kimga, narx, bitta tugma, do'konlar soni va menyudagi nomi bilan sahifalar; farqi nom ostida, yo'g'i chiziqcha bilan. Narx va sonlar faqat `domain/tariff.ts` dan.
- **Biznesga undash qo'pol emas**: "Eng ommabop", chizilgan narx, shoshirish yo'q. Kartasi "tun" fonida, qutisi ochiq, sariq tugma faqat unda; taymslotlar qiymati haqiqiy narx bilan; do'koni ko'p odamga sarlavha ostida qaysi obuna sig'dirishi aytiladi.
- **"Yo'qolgan tovarlar" faqat Biznesda.** Boshqasida menyuda turadi: topilmagan soni ko'rinadi, ro'yxat va ariza o'rnida bitta "tun" blok (`.lost-closed`). Belgilar o'chmaydi. Server ham yopadi.
- Odamga ko'rinadigan so'z — "obuna" ("tarif", "paket" emas); kodda `tariff`.
- Kirmagan odamga ham ochiq (`PublicShell`: logotip, til, Kirish). Balansdagi pul qaytarilmasligi to'lashdan oldin aytiladi.
- Sig'magan do'kon yopiladi, o'chmaydi: hamma sahifa tepasida ixcham to'q eslatma (`.locked-note`), u Obunaga olib boradi. Qaysi do'kon ochiq qolishini odam tanlamaydi: birinchi ulanganlari qoladi (almashtirib, bitta obunada ko'p do'kon yuritilmasin). Chegara Uzum kaliti ulanishi bilan qo'yiladi, "Do'kon ulash"da yopiq do'kon raqamga ulanmaydi.
- Oferta: 720 px ustun, oddiy matn. Ijrochi `web/src/legal.ts` da; yozilmaguncha "loyiha" deb turadi.

## Sharhlar (`/sharhlar`)
- Uch bo'lim: **Avtojavob** (birinchi ochiladi) · Javobsiz (yonida soni) · Nimadan norozi. Ochiq bo'lim manzilda (`?bolim=`).
- **Xulosa bo'limlar tepasida ham turadi** (`VoiceLead`): och binafsha blok, chapda topilgan gap, soni va "Shikoyatlarni o'qish", o'ngda (kompyuterda) xaridorning o'z gapi. Faqat bo'lim nomi bo'lib turganda ko'pchilik o'tkazib yuborardi. "Nimadan norozi" ochiqligida yashirin.
- **Uch bo'limda bitta tartib** (`.reviews-split`, 1100px dan): chapda ro'yxat, o'ngda tanlangani. Avtojavob: do'konlar | tayyor javoblar. Javobsiz: sharhlar | ochiq sharh va javob maydoni (ekranda qotib turadi). Nimadan norozi: sabablar | xaridorlar so'zi, ostida baho | bahosi past tovarlar. Torroq ekranda ustma-ust, javob qator ichida ochiladi.
- **Nimadan norozi** (`pages/reviews/Voice.tsx`, hisob `domain/voice.ts`): javob sarlavhaning o'zi, "Xaridorlar ko'proq o'lchamidan norozi". Sabab bosilsa — xaridorlarning o'z gapi, sababchi so'z belgilangan (`.voice__mark`), va bitta maslahat. Faqat sharhlarda bor so'z sanaladi: 1–3 baho matni va «Kamchiliklari». Sun'iy intellekt va taxmin yo'q, hisob brauzerda.
- "Bahosi past tovarlar"ga faqat 3 ta va undan ko'p sharhi, 4,3 dan past o'rtachasi va kamida 2 ta past bahosi (1–3) bor tovar chiqadi; o'zgarish faqat ikkala davrda 10 tadan sharh bo'lsa.
- Shikoyat ostida ham, past baholi tovar ichida ham "Javob yozish" bor (`ReplyForm`), lekin faqat Javobsiz ro'yxatidagi sharhda: bot boshqasini qabul qilmaydi. Tovar bosilsa, past baholi sharhlari shu yerda ochiladi.
- **Javobsiz**: past baholilari (1–3) tepada, keyin yangisi; javob qatorning o'zida yoziladi, tayyor matn oldindan qo'yiladi. Ctrl+Enter yuboradi va keyingi sharh ochiladi.
- **Yoqish tugmasi doim nom yonida**: chapda `.switch`, keyin do'kon nomi. Belgi faqat yoqilganida (`.badge--ok`) va puli to'langan, lekin o'chiq bo'lsa (`.badge--warn`). Qatorning ikki chetiga ajratilmaydi.
- **Avtojavob**: botdagi xizmatning o'zi, sozlama, narx va balans bitta. Har do'kon alohida qator, `.switch` bilan yoqiladi; yechiladigan summa tasdiqlash oynasida va tugmada. Ostida tayyor javoblar. Yulduz rangi `--color-star`, faqat Sharhlarda.

## Aksiyalar (`/aksiyalar`)
- Faqat egasiga. Bitta do'kon ko'rinadi; bir nechta bo'lsa, tepada do'kon nomlari (`.promo-shops`).
- **Avtomatik qo'shish tepada** (`pages/promos/AutoPanel.tsx`): yoqilgan bo'lsa bitta oq blok: surgich, holat bir gap, ostida cheklovlar bir gap ("O'zgartirish") va "Tarix" oynasi. Rasm-sxema va reklama yo'q.
- **O'chiq bo'lsa, to'q blok va sariq tugma** (`AutoOffer`): sarlavhada qaysi kuni nechta tovar aksiyadan chiqishi, ostida chapda "Avtomatik qo'shishni yoqish" (o'ng chekkada ko'rinmay qolgan edi). O'ngda, kompyuterda, aynan shu tovarlarning rasmlari (5 ta, ortig'i "+3"); aksiyada tovar bo'lmasa, aksiyalar muqovasi. Oq blokdagi binafsha tugma tanlangan do'kon bilan aralashib, ko'rinmay qolgan edi. Telefonda aksiya ichida shu taklif bitta ixcham qator.
- **Qo'shilmagan tovarlar yashirilmaydi**: "N ta tovar qo'shilmadi" ro'yxati ochiq turadi, har birida belgi, sababi, "Narx qo'yish" va o'chirish tugmasi. Kutayotgan va o'chirilganlari yig'ilgan. Belgi rangi: yashil — aksiyada, binafsha — kutyapti, qizil — qo'shilmadi, kulrang — avtomatik emas.
- **Narx oynasida saqlash tugmasi jim o'chib qolmaydi**: xato SKU bo'lsa, nechtaligi yoziladi va tugma o'sha qatorga olib boradi. "Hamma SKU'ga bir xil narx" Uzum chegarasidan oshsa, o'sha SKU'larga eng yuqori narxi qo'yiladi.
- **Muqova** (`Cover.tsx`, 282×170): Uzumning o'z rasmi, ro'yxatda kichik, aksiya ichida katta. Rasm bo'lmasa foiz belgisi.
- Chapda aksiyalar (Hozirgi, Keyingi), o'ngda tanlangani: Aksiyada · Qo'shish mumkin. Telefonda ro'yxat, bosilsa aksiyaning o'zi ochiladi (`?aksiya=`). Vaqt chizig'i yo'q, muddat so'z bilan.
- **"Qo'shish mumkin" faqat qo'shsa bo'ladiganlari**: Uzum soniga aksiyadagilar ham kiradi, server ayirib beradi. Mos tovari yo'q aksiya ro'yxatda xiraroq va pastroq.
- **Chegirma rostini aytadi**: hamma SKU'da bir xil bo'lsa chizilgan narx va foiz, har xil bo'lsa "9 ta SKU −1%, 2 tasi −72%"; eng kattasi yolg'iz yozilmaydi.
- **Foyda to'liq bo'lmasa, aytiladi**: soliq tanlanmagan yoki tannarx Uzumdan bo'lsa, ro'yxat ustida bir gap va tuzatadigan havola; taxminiysi sariq, "taxminan".
- Tovar qatori: aksiya narxi, chegirma va bitta sotuvdan qoladigan pul (qalin); "Narx" va "Olib tashlash".
- **Narx oynasi** (`pages/promos/PriceDialog.tsx`): qo'shish ham, o'zgartirish ham shu. Bitta SKU'da katta son, ko'pida ro'yxat va "Hamma SKU'ga bir xil narx". Hamma SKU'da takrorlanadigan so'z tepada bir marta, qatorda farqi (rangi); chegarasi bir xil SKU'lar bitta guruhda. Uzum ruxsat bergan eng yuqori narx yozilgan, chegaradan chiqsa yuborilmaydi. O'zgartirishda "Qaytarish", olib tashlashda tasdiqlash oynasi.
- Avtomatik qo'shganda narx o'zgarmaydi. Uzum arzonroq so'rasa yoki sotuvchining foyda va qoldiq chegarasidan o'tmasa, qo'shilmaydi, sababi chiqadi.

## Taklif qoldirish va Bog'lanish
- Hammaga (xodimga ham) ochiq; profil menyusida. Asosiy bo'lim emas.
- Taklif: turi va bitta matn; Telegramda adminlarga boradi, javobi botdan keladi. Xato bo'lsa matn o'chmaydi.
- Bog'lanish: har qator bitta havola. "Kontaktlarni o'zgartirish" faqat bot adminiga ko'rinadi.

## Xodimlar (`/xodimlar`)
- Faqat egasiga. Oyna: ismi, do'konlar, bo'limlar (har birining ostida nima ochilishi). Keyin bir martalik havola: "Nusxalash" va "Telegramda yuborish".
- Xodimga ochilmagan bo'lim menyuda ko'rinmaydi. Tannarx yopiq bo'lsa, ustuni ham yo'q. Server ham yopadi (`server/http/staffRules.ts`).
- `/taklif/...` — menyusiz bitta karta: kim qo'shyapti, qaysi do'kon, nimalar ochiladi, "Qo'shilish".

## Ta'minlashlar (`/taminot`)
- Faqat hamma ochiq nakladnoylar (`supply/SupplyList.tsx`), **hamma do'konniki birga**, yangisi tepada, soni yozilgan, hech biri yashirilmaydi. Ro'yxat ustida to'q blok (`.make.sb-night`) va sariq "Nakladnoy yaratish": sahifaning asosiy ishi shu, sarlavha yonidagi oddiy tugma ro'yxat orasida ko'rinmay qolgan. Blokda nechta SKU'dan nechta dona kerakligi yoziladi. Vaqti yo'q qatorda "Vaqt tanlash" yoki "Davom ettirish".
- "Nakladnoyni bekor qilish" nakladnoy sahifasidagi to'q blok ichida, boshqa tugmalar yonida. Sahifa pastida ham, sarlavha yonida ham emas.
- Nakladnoydagi tovarlar: mahsulot nomi sarlavha, soni **faqat SKU yonida** (ikkalasida yozilsa, ikki marta sanalgandek ko'rinadi). Rasm ham faqat SKU'da.

## Nakladnoy yaratish: jo'natish ro'yxati (`/taminot/yangi`)
- Tugma bosilganda ochiladi (Telegram xabaridagi `/taminot?tovar=` ham shu yerga o'tadi). Bitta savolga javob: Uzumga nimadan nechta jo'natish kerak. Chapda bitta yaxlit ro'yxat (`plan/PlanTable.tsx`, `plan.css`), o'ngda qotib turadigan blok (`.desk__side`). Eng tez tugaydigani tepada (7 kungacha qizil, 14 kungacha sariq).
- **O'ngdagi blok**: "Tovar qancha vaqtga yetsin?" to'rtta katta tugmada (yashirin ro'yxat emas), ostida alohida nakladnoy bloki. Telefonda muddat sahifa tepasida, nakladnoy bloki tablar ustidagi to'q qator.
- Ustunlar: Tovar · Omborimda · Uzumda · Jo'natiladi. Holat ("Tugagan", "3 kunga yetadi") nom ostida belgi bo'lib turadi, son yozilsa yonida **"Jo'natsangiz, 36 kunga yetadi"**. Yo'ldagi son "Uzumda" ostida, yetmagani "Omborimda" ostida. Nomlar Ombor sahifasidagidek **har qatorda**, sonning ustida; alohida ustun sarlavhasi yo'q. Surilganda qidiruv tepada qoladi.
- **Son bo'sh turadi, o'zidan-o'zi yozilmaydi.** Bo'sh maydonda "Nechta?" (0 emas: yozilgan songa o'xshardi). Ostida och binafsha tugma "Tavsiya 8 dona": bosilsa yoziladi. Ko'pi uchun qidiruv ostidagi doimiy qatorda (`.plan-fill`) nima bo'lishi gap bilan aytiladi: "1 oyga yetishi uchun 63 ta SKU'dan jami 1 296 dona jo'natish kerak" va "Sonlarni avtomatik yozish"; yozilgach "Sonlarni tozalash". Ikkalasida ham "Bekor qilish". Yagona istisno — Telegram xabaridan kelganda: u yerda "tayyorlab qo'ydik" deyilgan, shuning uchun son yozilgan holda ochiladi.
- Filtr: Hammasi (odatiy) · Kerak · Omborda yetmaydi. Muddat almashsa yozilgan son o'chmaydi, faqat tavsiya o'zgaradi. Yo'l kuni sozlanmaydi, hisobda doim 5 kun (`DEFAULT_PLAN.lead`).
- **Klaviatura va skaner** (`plan/useBarcode.ts`): Enter va ↑ ↓ — keyingi son, Esc — bekor. Skaner kodi kursor qayerda bo'lsa ham ushlanadi va o'sha SKU'ning soniga olib boradi.
- Omborimdagidan ko'p yozilsa: sariq maydon va ostida "Omboringizda 8 ta bor". To'xtatib qo'ymaydi: omborimdagi son ko'pincha kiritilmagan. Ro'yxatning yarmidan ko'pida 0 bo'lsa — tepada bitta umumiy izoh.
- "?" — hisob oddiy gap bilan, o'zi boshqa son yozgan bo'lsa u necha kunga yetishi ham.
- **Nakladnoy bloki** (`.plan-sum.sb-night`): saytning eng kuchli ishi, shuning uchun sahifadagi yagona to'q yuza va yagona sariq tugma. Sarlavhasi — va'da: "Nakladnoyni shu yerda yarating. Uzum kabinetiga kirish shart emas." Son yozilgani sari tovar rasmlari shu yerda yig'iladi, tugmadagi quti (`BoxMark`) ochiladi. Tugma doim yorqin: son yozilmagan bo'lsa birinchi son maydoniga olib boradi va nima qilishni aytadi. Excel faqat son yozilganda, sokin. Yaltirash, gradient va cheksiz harakat yo'q.
- **Nakladnoy fayli** — oyna, 4 qadam: faylni yuklab olish (har do'konga alohida) → Uzum kabinetida «Ta'minlashlar» → «fayldan» → tekshirib tasdiqlash. Tannarxi yo'q kartochkalarniki shu yerda so'raladi va saqlanadi; faylga kirmaydigan SKU'lar ochiq aytiladi.

## Bosh sahifa (`/`, faqat kirmagan odamga)
- Asosiy gap bitta: **o'z omboridagi va Uzumdagi tovar bitta ro'yxatda, nakladnoy ham shu yerda yaratiladi**. Birinchi ekranda ishlaydigan ro'yxat turadi. Keyin tartib: muammo (uch joydagi yozuv) → bitta ro'yxat (ombor, muddat, nakladnoy) → tunda taymslot → imkoniyatlar → qanday ishlaydi → narxlar → savollar → tong.
- **Uslub: bitta kun osmoni.** Tepada kunduz, o'rtada tun, oxirida tong (`pages/landing/img`, o'zimiz chizgan). Orasida oq qog'oz va juda yirik yozuv. 3D buyum, mahsulot surati, stok foto, yassi multfilm chizma, yaltirash yo'q. Rasm va yozuv ustma-ust kelsa, avval yozuvning o'qilishi.
- Shrift: Onest (faqat shu sahifada, `--font-land`), Caveat faqat daftar kartasida. Ranglar `--color-land-*`: sariq — olib boriladigan son, belgilangan so'z va Pro tugmasi; binafsha — faqat Uzumdagi son va logotip; asosiy tugma to'q.
- **Bitta holat** (`landing/scene.ts`, `useStock`): sahifaning istalgan joyida son o'zgarsa, hamma ro'yxat, muddat chizig'i va nakladnoy ham o'zgaradi.
- Harakat kam va ma'noli: yo'lak uzayadi, nakladnoy to'g'rilanadi, lupa sekin qidiradi, topilgan vaqt xabari keladi, imkoniyatlar 5,5 soniyada almashadi (odam nom bossa to'xtaydi). Matn va bo'limlar suzib chiqmaydi. `prefers-reduced-motion`da harakat yo'q.
- **Imkoniyatlar** (`Features`): menyudagi hamma bo'lim o'z nomi bilan; telefonda ochiladigan ro'yxat. Yangi bo'lim qo'shilsa, shu ro'yxatga ham qo'shiladi.
- Sonlar o'ylab topilgan, har namunada "Misol" yozuvi bor va har sonning yonida tovar nomi yoki birligi turadi; haqiqiy nakladnoy yaratilmaydi. Soxta mijoz sharhi, foydalanuvchi soni va foyda va'dasi yo'q. Bo'lim ustidagi mayda yozuv, yotiq (italic) sarlavha va raqamlangan sarlavha yo'q.
- Tarif narxi va tarkibi `usePackages()` dan: admin o'zgartirsa, sahifa ham o'zgaradi. Tundagi sanalar doim keyingi hafta.
- Yorug' va tungi ko'rinishda bir xil. 700 px gacha telefon joylashuvi, 1000 px gacha bitta ustun.

## Boshqaruv (`/boshqaruv`, faqat Sellerbox adminlariga)
- Ikki bo'lim: "Obuna paketlari" va "VIP". Menyuda faqat adminga ko'rinadi (`TariffView.admin`), huquqni har so'rovda bot tekshiradi.
- Paketlar uch kartada, uchalasida ham bir xil maydonlar: narx (Start'da 0 — bepul), bepul sinov kuni, do'konlar, xodimlar, taymslot soni va narxi, ochiq sahifalar. Ombor va Taymslotlar doim ochiq. Sahifa yopilsa, ichidagi avtomatik ish ham o'chadi.
- Obunada yopiq sahifa menyuda qoladi, ichida qaysi obunada borligi aytiladi (`Closed.tsx`); ma'lumotini server ham bermaydi (`pageOf`).
- Son joyida yoziladi. Saqlash bloki faqat biror narsa o'zgarganda, pastda o'rtada; saqlashdan oldin eski va yangi qiymat ko'rsatiladi. Olingan obunalar eski shartida qoladi.
- VIP: qidirib topiladi (ism, @username, ID, do'kon), muddat va izoh bilan beriladi. Odamning o'zida obunasi o'rnida "VIP" yozuvi turadi.
- Hech bir sahifa paket narxini yoki tarkibini koddan yozmaydi: `usePackages()`, obuna nomlari ro'yxati — `plansWith()`.

## Oraliq va shakl
- 4 pt shkala: `--space-2xs` (4) … `--space-2xl` (48). Faqat tokenlar.
- Burchaklar: tugma va maydon 11, ichki blok 14, katta yuza 18 px.
- Bosiladigan joy kamida 44–48 px.

## Harakat
- Faqat `transform` va `opacity`; `--ease-out`, 120–200 ms. Oyna va toast pastdan 8 px ko'tarilib chiqadi.
- `prefers-reduced-motion` da harakat o'chadi.

## Moslashuv
- Ombor, telefon (< 600): uchta son rasm ostida, nomlari bilan; faqat qidiruv tepada yopishib turadi.
- Sonlar nom yonida: 760–959 px va 1060 px dan keng ekranlarda — nomga yetarli joy bo'lganda.
- 960+: chap menyu (256 px), pastida balans va ism → profil menyusi.
- 960 gacha: pastda to'rtta tab va "Yana" (qolgan bo'limlar pastdan chiqadigan oynada). Odamga ochiq bo'lim beshtadan oshmasa, hammasi tabda. Tepada `.topbar`: logotip, balans, Profil; surilganda qolmaydi.
- 320 / 375 / 414 / 768 px da gorizontal surilish yo'q.

## To'lovlar kalendari
- Eng tepada butun kenglikda "Uzum pulni qanchada bir o'tkazadi?" tanlovi, ostida ikki ustun (960+): chapda tanlangan to'lov, o'ngda oy. Telefonda ustma-ust; 430 px dan torda tanlov ikki qator.
- **Kutilayotgan pul yashil** (`--color-ok-day` / `--color-ok-ink`), o'tkazilgani kulrang; tanlangani to'liq yashil yoki to'liq kulrang. Bugun — ingichka hoshiya. Oy nomi ostida shu oyning ikki yig'indisi: "Kutilmoqda" va "O'tkazilgan".
- Taxminiy summa oldida doim "≈"; aniq summa belgisiz. Izoh bitta, ikki gapdan oshmaydi. 480 px dan torda "11,8" va "mln" ikki qatorda.

## Profil sahifasi
- Ikki ustun (960+): chapda ish — Uzum Market va Telegram hisoboti; o'ngda shaxsiy — hisob kartasi, Til, Ko'rinish. Telefonda ustma-ust.
- Uzum Market: holat, oxirgi yangilanish, do'konlar ro'yxati, hisob sanasi, API kaliti. Uzish — tasdiqlash oynasi bilan.
- Telegram hisoboti hammaga o'zi boradi, yoqish-o'chirish yo'q. Faqat vaqti (06:00–22:00, Toshkent) va necha kun oldin ogohlantirish tanlanadi, "Hozir yuborish" bor.
- Hisobot foydalanuvchining tilida; aytadigan gap bo'lmasa, rejali xabar yuborilmaydi.
