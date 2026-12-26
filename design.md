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
Brend ranglari (binafsha, sariq) bezak emas: sariq faqat logotipda va fayl olish tugmalarida ("Nakladnoy yaratish", "Nakladnoyni olish", "Hisobotni yuklab olish"), binafsha — faol holat va fokusda.

## Ranglar
| Token | Qayerda |
|---|---|
| `--color-paper` / `--color-surface` | sahifa foni (deyarli oq kulrang) / jadval va kartalar (oq) |
| `--color-sunken` / `--color-hover` | jadval sarlavhasi, faol menyu, segment foni / qator ustiga kelganda |
| `--color-rule` | barcha chiziqlar |
| `--color-ink` … `--color-ink-4` | matn darajalari; `ink-4` — nol qiymatlar (nollar ko'zga tashlanmaydi) |
| `--color-primary` | asosiy tugma — brend "tun" rangi (to'q siyoh) |
| `--color-accent` (#6C1DF5) | faol menyu ikonkasi, fokus halqasi, tahrirlanayotgan maydon |
| `--color-brand-yellow` | logotip, "Nakladnoyni olish" va "Hisobotni yuklab olish" tugmalari |
| `--color-brand-night` | kirish sahifasidagi brend bloki va "Ariza uchun tayyor hisobot" |
| `--color-inverse` | toast |
| `--color-ok / warn / danger / info` | holat: yetarli / tugayapti / qolmagan / yetkazishda — yumshoq fonli "badge" |

"Yetarli" holati umuman ko'rsatilmaydi — ko'z faqat muammoga tushadi. Rangli nuqtalar ishlatilmaydi.

## Shriftlar
- Matn, tugma, jadval va kartochka sarlavhalari — **Inter**: sarlavhalar 600–650, matn 400–500, raqamlar `tabular-nums`.
- **Outfit** (`--font-title`) — "Slotbox" yozuvi va sahifa nomi (`--text-title`, 600). Unda kirill harflari yo'q, shuning uchun ruscha va kirillchada o'rnini Inter oladi.
- Sarlavhalar tik, kursiv yo'q.

## Ombor sahifasi (`/mahsulotlar`)
Asosiy sahifa. Kompyuterni yaxshi bilmaydigan sotuvchi ham izohsiz tushunishi kerak: belgi o'rniga so'z, har bir sonning ustida nomi.
1. Sarlavha: "Ombor", do'kon tanlash, "N daqiqa oldin yangilandi" (bosilsa — hozir yangilaydi); o'ngda Excel menyusi.
2. Doim tepada turadigan qator (`.stock-bar`, surilganda ham qoladi): qidiruv, "Nakladnoy yaratish" (Ta'minlashlar sahifasiga o'tadi) va asosiy tugma "Omborga qo'shish". Tor ekranda tugmalar qidiruv ostida yonma-yon.
3. To'rtta katta tugma — ham son, ham filtr: Hammasi · Uzumda tugagan · Tez tugaydi · Uzumga yo'lda. Uzumga ulanmagan do'konda — "Tugagan", yo'lda yo'q.
4. Jami — oddiy gap bilan: "Hammasi: omboringizda 20 dona, Uzumda 161 dona, yo'lda 0 dona." Hisobga kirmagan narsa ochiq aytiladi. O'ngda "Tartibi" (odatda avval tugayotganlari: sotilib tugaganlari tepada, sotilmayotganlari oxirida).
5. Kartochkalar alohida, ixcham (rasm 51×68, SKU'da 39×52; telefonda 48×64): rasm, nom, holat (gap bilan, faqat muammo bo'lsa), "do'kon · N ta SKU" va uchta son: Omborimda · Uzumda · Yo'lda. Nol — "0".
   - SKU'larni ochish — chapdagi yozuvsiz strelka va butun qator. O'ngda alohida tugma yo'q (e'tibordan chetda qolardi). Hamma joyda "SKU" deyiladi, "tur" emas.
   - Filtr yoki qidiruvda mos SKU'lar o'zi ochiq turadi.
   - "Omborimda" soni joyida yoziladi va o'zi saqlanadi (`.money-field`, `count`), xuddi tannarxdek: "Saqlash" ham, "Bekor qilish" ham yo'q. Bo'sh qoldirilsa avvalgi son turadi, Enter — keyingi maydon, Esc — saqlanmagani bekor. Maydondan chiqilgach xabarda "Qaytarish".
6. "Uzumda" — Uzumning o'z soni (`uzumReported`), Hisobotlar va Ta'minlashlardagi bilan bir xil. "Tez tugaydi" — Uzumdagi son 14 kun ichida tugasa (7 kungacha qizil).
7. **Excel'dan yuklash** — oyna: 3 qadamli izoh va fayl tashlash joyi (.xlsx, .csv). Fayl o'qilgach — oldindan ko'rish: nima o'zgaradi (eski qiymat chizilgan, yangisi qalin), tannarx/narx/son soni chiplarda; omborimdagi son faqat belgilansa yoziladi ("sanab tuzatish" sifatida). Mos kelmagan va noto'g'ri qatorlar yig'iladigan ro'yxatda. Qo'llangach — "Bekor qilish" bilan xabar.

## Omborga qo'shish (oyna)
- Ombor sahifasi ustida ochiladigan oyna (`.receive-dialog`), telefonda butun ekran. Alohida sahifa yo'q; eski `/mahsulotlar/kirim` havolasi shu oynani ochadi.
- Bitta ro'yxat: tepada qidiruv va Hammasi / Tugayapti / Tanlangan. "+" bosilsa, o'sha qatorning o'zida son va ixtiyoriy tannarx (joriysi placeholder'da) ochiladi.
- Pastda kelgan kuni, "Tozalash" va bitta tugma: "N donani qo'shish". Hech narsa tanlanmaganda — Excel fayl va namuna.
- Oyna yopilsa, yozilgani o'chmaydi: tugmada nechta SKU kutayotgani ko'rinadi. Saqlangach — "Qaytarish".

## Narx va foyda (`/narx`)
Bitta savol: **qaysi tovarning narxi noto'g'ri?** Alohida sahifa (menyuda Ombordan keyin, telefonda "Narx"). Umumiy foyda bu yerda yo'q — u faqat Hisobotlarda, ikki xil son bo'lmasin.
- Tepada soliq: birinchi marta savol (`.calc-todo`), keyin bitta qator va "O'zgartirish". Tugmalar: Hammasi · Zararga sotilyapti · Tannarxi yo'q.
- Ro'yxat: Tannarxi · Sotuv narxi · Foyda (so'm va narxga nisbatan %). Odatdagi tartib — avval foydasi kami. "Yetkazish" emas, **"logistika"**.
- Sotuv narxi Uzumdan olinadi va o'zgartirilmaydi; faqat Uzumda narxi yo'q SKU'da qo'lda yoziladi.
- **"Narxni sinash"** — kartochka ichida hisob (`.slip`): narx yoziladi, foyda darrov qayta hisoblanadi. Hech narsa saqlanmaydi, shu ochiq aytiladi. "Zararsiz sotish uchun narx kamida…" doim ko'rinadi. Oxirgi 30 kundagi haqiqiy o'rtacha narx boshqacha bo'lsa — aytiladi.
- **Tannarx joyida yoziladi va o'zi saqlanadi** (`.money-field`): "Saqlash" ham, "Bekor qilish" ham yo'q. SKU'niki — faqat o'shaniki; kartochkaniki — ichidagi hamma SKU'niki (yozilayotganda ustida "N ta SKU'ga"). Foyda yozish bilan o'zgaradi, Enter — tannarxi yo'q keyingisi, Esc — saqlanmagani bekor. Tannarxi yo'q kartochkada "N ta yo'q".
- Tannarx o'zgarsa — bugundan boshlab. Xabarda "Eski sotuvlarga ham" (xato tuzatish uchun) va "Qaytarish".
- Noma'lum haq "noma'lum" deb yoziladi, taxmin qilinmaydi.

## Yo'qolgan tovarlar (`/yoqolgan`)
- Sarlavha — javobning o'zi: "234 dona tovaringiz topilmadi". Ostida ikki tanlov: **FBO / FBS** (alohida hisob) va "Qachon yo'qolgan" (butun davr, 3 / 6 oy, 1 yil, sanadan boshlab). Davrga faqat o'sha kundan keyin yo'qolgani aniq donalar kiradi, qolgani ochiq aytiladi.
- Kartochka: taxminiy summa, bosh harakat va hisob. Sonlarda minus belgisi yo'q: qatorlar nomi o'zi tushuntiradi.
- **"Ariza uchun tayyor hisobot"** (`.report-cta`) — sahifadagi yagona to'q blok (`--color-brand-night`), o'ngda haqiqiy arizaning bir bo'lagi, qatorlari ketma-ket yoziladi, ustiga kelganda varaq ko'tariladi. Bunday blok boshqa sahifada yo'q.
- Oyna: chapda F.I.Sh., tashkilot, INN, hisob raqami, MFO (bir marta) va yuklab olish; o'ngda tayyor varaq, yozilgan sari to'ladi (`--color-doc`, `--font-doc` — faqat shu varaqda).
- Holatlar uchta tugmada: Topilmagan · Da'vo yuborilgan · Hal bo'lgan. Belgilash darrov, "Qaytarish" bilan. Oldin hal bo'lgan da'volar — alohida oynada: eski da'vo fayli yoki sana; saqlashdan oldin nechta dona belgilanishi ko'rinadi.
- Kartochka ochilsa — SKU'lar; "Nega?" — hisob, 1 dona narxi va taxminiy vaqti. "Yo'qolgan" deb faqat Uzumning o'z sonlaridan aytiladi, shubhali dona sanalmaydi.

## Hisobotlar (`/hisobotlar`)
Bitta savol: **qancha topdim va nega?**
1. Do'kon tanlash, "Excelga yuklab olish" (telefonda sahifa oxirida).
2. **Muddat** (`PeriodPicker`): 7 kun · 30 kun · Oy · 3 oy · Yil · Hammasi · Sana tanlash — hammasi ko'rinib turadi (telefonda 2 qator), yonida ‹ davr ›. Tanlov manzilda saqlanadi.
3. Javob: "1–23-dekabr: sizga qoldi" + katta son, bitta solishtirish gapi (aniq sanalar bilan), Sotildi · Sotuv summasi · Foyda ulushi. Solishtirib bo'lmasa — sababi aytiladi. Tannarx yo'q bo'lsa katta son — sotilgan dona.
4. **Pul qayerga ketdi**: nomi, ingichka chiziq, summa; minus belgisi yo'q. Yashil va qizil faqat yakuniy foyda/zararda.
5. Grafik: 31 kungacha kunlar, 124 kungacha haftalar, undan ko'pi oylar. Tegish, sichqoncha va ← → ishlaydi.
6. **SKU'lar** — bitta ro'yxat: Ko'p foyda · Zarar · Ko'p sotilgan · Sotilmagan. Rasmi bilan, 5 tadan, tugma bilan 20 tagacha.
7. Qaytarishlar (`.returns`): chapda foiz va "Nega qaytgan" (sabablar, bitta rangli ustunchalar; sababi aytilmagani kulrang va oxirida), o'ngda SKU'lar. Sabab bosilsa — shu sabab bilan qaytgan SKU'lar va bitta maslahat. O'rtachadan 1,5 marta ko'p qaytgani (kamida 10 dona olingan, 3 tasi qaytgan) qizil yozuv bilan. Ma'lumot yo'q bo'lsa 0% emas, "hali yig'ilmagan".

## Uzumdagi narx oynasi
"Narx va foyda"da Uzum narxi yonidagi qalamcha oyna ochadi: bitta katta son, − va +, sirpang'ich, ostida bitta sotuvdan qoladigan pul. Saqlansa narx Uzumda o'zgaradi. Uzum rad etsa, uning o'z sababi ko'rsatiladi.

## Nakladnoy yaratish (`/taminot/vaqt`, `/taminot/:do'kon/:raqam`)
- Faqat bot serveri ulangan bo'lsa ishlaydi; bo'lmasa Excel fayl yo'li o'zgarmaydi.
- **"Qachon olib borasiz?" surilmaydi**: hammasi bitta ekranda. Kun balandligi ekran balandligidan hisoblanadi (`--cell`, `--rest`), soatlar bitta qatorda. Telefonda hisob pastki panelga yig'iladi.
- Bo'sh kun soatlarini ochadi. Binafsha kun band: bosilsa taymslot qidirishga qo'shiladi. Alohida bo'lim yo'q.
- Nakladnoy sahifasi: vaqt va manzil, uchta ish (nakleyka, dalolatnoma, quti), ichidagi tovarlar. Kompyuterda bitta ekranga sig'adi.
- Ruxsat oynasi faqat do'konda Slotbox xodimi yo'q bo'lsa chiqadi. Narx, bepul taymslot va balans botdan olinadi.

## Taymslotlar (`/taymslotlar`)
- Faqat vaqti yo'q nakladnoylar: "Taymslot qidirilmoqda" va "Vaqti tanlanmagan" (qidiruvi topmay tugagani tepada). Qator bosilsa nakladnoy sahifasi ochiladi, orqaga tugmasi shu yerga qaytaradi.
- Qidiruv ketayotganda oynaga qaytilsa, ro'yxat yangilanadi. Doimiy so'rov yo'q.

## Menyu
- Uchta guruh, orasida bo'sh joy, sarlavhasiz: tovar (Ombor, Ta'minlashlar, Taymslotlar, Yo'qolgan tovarlar) · pul (Narx va foyda, Aksiyalar, Sharhlar, Hisobotlar) · qolgani (Xodimlar, Bog'lanish, Taklif qoldirish).
- Nomlar Inter 400, siyoh rangida; faol band ham qalin emas, u fon va rang bilan ajraladi. "Yana" oynasida ham shu guruhlar.

## Tillar
- O'zbekcha (lotin), o'zbekcha (kirill), ruscha. Kirishda va Profilda tanlanadi (`LangPicker`).
- Yangi matn doim tr`...` ichida, to'liq gap bo'lib yoziladi: ruschada so'z tartibi va son shakli boshqa, bo'laklardan gap yig'ilmaydi.
- Ruscha matn 20–30% uzunroq: yangi blok uchala tilda 320 px da tekshiriladi.

## Balans (`Wallet`)
- Egasiga har sahifada ko'rinadi: kompyuterda chap menyu pastida, Profil ustida; telefonda sahifa tepasida, Profil tugmasi yonida. Nakladnoy yaratish oynalarida telefonda yashirin.
- Butun blok bitta havola: botda to'ldirish oynasi ochiladi. Xodimga ko'rinmaydi.

## Sharhlar (`/sharhlar`)
- Uch bo'lim: **Avtojavob** (birinchi ochiladi) · Javobsiz · Xulosa.
- **Xulosa** (`pages/reviews/Voice.tsx`, hisob `domain/voice.ts`): javob sarlavhaning o'zi, "Xaridorlar ko'proq o'lchamidan norozi". Sabab bosilsa — xaridorlarning o'z gapi, sababchi so'z belgilangan (`.voice__mark`), va bitta maslahat. Faqat sharhlarda bor so'z sanaladi: 1–3 baho matni va «Kamchiliklari». Sun'iy intellekt va taxmin yo'q, hisob brauzerda.
- "Bahosi past tovarlar"ga faqat 3 ta va undan ko'p sharhi, 4,3 dan past o'rtachasi va kamida 2 ta past bahosi (1–3) bor tovar chiqadi; o'zgarish faqat ikkala davrda 10 tadan sharh bo'lsa.
- **Javobsiz**: javob qatorning o'zida yoziladi, tayyor matn oldindan qo'yiladi. Ctrl+Enter yuboradi va keyingi sharh ochiladi.
- **Yoqish tugmasi doim nom yonida**: chapda `.switch`, keyin do'kon nomi va holat belgisi (`.badge--ok` / `.badge--muted`). Qatorning ikki chetiga ajratilmaydi.
- **Avtojavob**: botdagi xizmatning o'zi, sozlama, narx va balans bitta. Har do'kon alohida qator, `.switch` bilan yoqiladi; yechiladigan summa tasdiqlash oynasida va tugmada. Ostida tayyor javoblar. Yulduz rangi `--color-star`, faqat Sharhlarda.

## Aksiyalar (`/aksiyalar`)
- Faqat egasiga. Bitta do'kon ko'rinadi; bir nechta bo'lsa, tepada do'kon nomlari (`.promo-shops`).
- **Avtomatik qo'shish tepada** (`pages/promos/AutoPanel.tsx`): bitta oq blok. Yoqish tugmasi, holat bir gap, ostida cheklovlar bir gap ("O'zgartirish") va "Tarix" oynasi. Rasm-sxema va reklama yo'q.
- **Qo'shilmagan tovarlar yashirilmaydi**: "N ta tovar qo'shilmadi" ro'yxati ochiq turadi, har birida belgi, sababi, "Narx qo'yish" va o'chirish tugmasi. Kutayotgan va o'chirilganlari yig'ilgan. Belgi rangi: yashil — aksiyada, binafsha — kutyapti, qizil — qo'shilmadi, kulrang — avtomatik emas.
- **Narx oynasida saqlash tugmasi jim o'chib qolmaydi**: xato SKU bo'lsa, nechtaligi yoziladi va tugma o'sha qatorga olib boradi. "Hamma SKU'ga bir xil narx" Uzum chegarasidan oshsa, o'sha SKU'larga eng yuqori narxi qo'yiladi.
- **Muqova** (`Cover.tsx`, 282×170): Uzumning o'z rasmi, ro'yxatda kichik, aksiya ichida katta. Rasm bo'lmasa foiz belgisi.
- Chapda aksiyalar (Hozirgi, Keyingi), o'ngda tanlangani: Aksiyada · Qo'shish mumkin. Telefonda ro'yxat, bosilsa aksiyaning o'zi ochiladi (`?aksiya=`). Vaqt chizig'i yo'q, muddat so'z bilan.
- Tovar qatori: aksiya narxi, chizilgan odatdagi narx, foiz va bitta sotuvdan qoladigan pul; "Narx" va "Olib tashlash".
- **Narx oynasi** (`pages/promos/PriceDialog.tsx`): qo'shish ham, o'zgartirish ham shu. Bitta SKU'da katta son, ko'pida ro'yxat va "Hamma SKU'ga bir xil narx". Uzum ruxsat bergan eng yuqori narx yozilgan, chegaradan chiqsa yuborilmaydi. O'zgartirishda "Qaytarish", olib tashlashda tasdiqlash oynasi.
- Avtomatik qo'shganda narx o'zgarmaydi. Uzum arzonroq so'rasa yoki sotuvchining foyda va qoldiq chegarasidan o'tmasa, qo'shilmaydi, sababi chiqadi.

## Taklif qoldirish va Bog'lanish
- Hammaga (xodimga ham) ochiq; menyuda pastda, telefonda "Yana"da, kichikroq. Asosiy bo'lim emas.
- Taklif: turi va bitta matn; Telegramda adminlarga boradi, javobi botdan keladi. Xato bo'lsa matn o'chmaydi.
- Bog'lanish: har qator bitta havola. "Kontaktlarni o'zgartirish" faqat bot adminiga ko'rinadi.

## Xodimlar (`/xodimlar`)
- Faqat egasiga. Oyna: ismi, do'konlar, bo'limlar (har birining ostida nima ochilishi). Keyin bir martalik havola: "Nusxalash" va "Telegramda yuborish".
- Xodimga ochilmagan bo'lim menyuda ko'rinmaydi. Tannarx yopiq bo'lsa, ustuni ham yo'q. Server ham yopadi (`server/http/staffRules.ts`).
- `/taklif/...` — menyusiz bitta karta: kim qo'shyapti, qaysi do'kon, nimalar ochiladi, "Qo'shilish".

## Ta'minlashlar (`/taminot`)
- Bitta savolga javob: Uzumga nimadan nechta jo'natish kerak. Chapda bitta yaxlit ro'yxat (`plan/PlanTable.tsx`, `plan.css`), o'ngda qotib turadigan blok (`.desk__side`). Eng tez tugaydigani tepada (7 kungacha qizil, 14 kungacha sariq).
- **O'ngdagi blok**: "Tovar qancha vaqtga yetsin?" to'rtta katta tugmada (yashirin ro'yxat emas), mashina, jami, "Nakladnoy yaratish", Excel. Telefonda muddat sahifa tepasida, jami va tugma tablar ustida; mashina ko'rinmaydi.
- Ustunlar: Tovar · Omborimda · Uzumda · Jo'natiladi. Yo'ldagi son va holat "Uzumda" ostida, yetmagani "Omborimda" ostida. Nomlar Ombor sahifasidagidek **har qatorda**, sonning ustida; alohida ustun sarlavhasi yo'q. Surilganda qidiruv tepada qoladi.
- **Son bo'sh turadi, o'zidan-o'zi yozilmaydi.** Ostida "Tavsiya 8 dona": bosilsa yoziladi. Ko'pi uchun "Hammasiga tavsiyani yozish" va "Sonlarni tozalash", ikkalasida ham "Bekor qilish". Yagona istisno — Telegram xabaridan kelganda: u yerda "tayyorlab qo'ydik" deyilgan, shuning uchun son yozilgan holda ochiladi.
- Filtr: Kerak · Omborda yetmaydi · Hammasi. Muddat almashsa yozilgan son o'chmaydi, faqat tavsiya o'zgaradi. Yo'l kuni sozlanmaydi, hisobda doim 5 kun (`DEFAULT_PLAN.lead`).
- **Klaviatura va skaner** (`plan/useBarcode.ts`): Enter va ↑ ↓ — keyingi son, Esc — bekor. Skaner kodi kursor qayerda bo'lsa ham ushlanadi va o'sha SKU'ning soniga olib boradi.
- Omborimdagidan ko'p yozilsa: sariq maydon va ostida "Omboringizda 8 ta bor". To'xtatib qo'ymaydi: omborimdagi son ko'pincha kiritilmagan. Ro'yxatning yarmidan ko'pida 0 bo'lsa — tepada bitta umumiy izoh.
- "?" — hisob oddiy gap bilan, o'zi boshqa son yozgan bo'lsa u necha kunga yetishi ham.
- **Mashina** (`plan/Truck.tsx`, `truck.css`): ustida haqiqiy son; hali son yozilmagan bo'lsa turadi, yozilsa yuradi. Har bir harakatlanuvchi bo'lak alohida qatlam, faqat `transform`/`opacity`. SVG `mask` va SVG ichidagi animatsiya ishlatilmaydi.
- **Nakladnoy fayli** — oyna, 4 qadam: faylni yuklab olish (har do'konga alohida) → Uzum kabinetida «Ta'minlashlar» → «fayldan» → tekshirib tasdiqlash. Tannarxi yo'q kartochkalarniki shu yerda so'raladi va saqlanadi; faylga kirmaydigan SKU'lar ochiq aytiladi.
- "Nakladnoylaringiz"da ikkitasi ko'rinadi, qolgani tugma bilan: jadval pastga surilib ketmasin.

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
- 960 gacha: pastda to'rtta tab va "Yana" (qolgan bo'limlar pastdan chiqadigan oynada). Odamga ochiq bo'lim beshtadan oshmasa, hammasi tabda. Profil — yuqori o'ng burchakdagi dumaloq tugma; sarlavha unga joy qoldiradi.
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
