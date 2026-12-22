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
| `--color-brand-night` | kirish sahifasidagi brend bloki |
| `--color-inverse` | toast va pastki "Saqlash" paneli |
| `--color-ok / warn / danger / info` | holat: yetarli / tugayapti / qolmagan / yetkazishda — yumshoq fonli "badge" |

"Yetarli" holati umuman ko'rsatilmaydi — ko'z faqat muammoga tushadi. Rangli nuqtalar ishlatilmaydi.

## Shriftlar
- Matn, tugma, jadval va kartochka sarlavhalari — **Inter**: sarlavhalar 600–650, matn 400–500, raqamlar `tabular-nums`.
- **Outfit** (`--font-title`) — "Slotbox" yozuvi, menyu bandlari va sahifa nomi (`--text-title`, 600). Boshqa joyda ishlatilmaydi.
- Sarlavhalar tik, kursiv yo'q.

## Mahsulotlar sahifasi
1. Sarlavha: nom, do'kon tanlash, "Uzum: N daqiqa oldin yangilandi"; o'ngda "Yangilash", **Excel** menyusi (Excel'ga yuklab olish · Excel'dan yuklash) va "Omborga qo'shish" (qoralamada SKU bo'lsa — soni belgi ichida).
2. Ko'rsatkichlar (4): Omborimda · Uzumda sotuvda (+ yo'lda) · Qoldiq qiymati (tannarx bo'yicha; tannarxsiz SKU bo'lsa — bosiladigan sariq belgi) · Foyda · 30 kun (sotilgan dona × bir donadan foyda).
3. Qidiruv; ostida chapda ko'rinish (**Qoldiq** | **Narx va foyda**), o'ngda holat filtri. Surilganda tepada qoladi. Ko'rinish eslab qolinadi.
4. Jadval — ustunlar ko'rinishga qarab (`--n`):
   - Qoldiq: Mahsulot · Omborimda · **Uzum omborida** (Yo'lda · Sotuvda).
   - Narx va foyda: Mahsulot · **Bir dona, so'm** (Tannarx · Narx · Foyda) · Qoldiq qiymati. Tannarx va narx katakning o'zida tahrirlanadi (bosish → yozish → Enter); bo'sh bo'lsa "+ Kiritish". Bir nechta SKU'li kartochkada — oraliq ("85–120 ming"). Zarar — qizil.
   - "Jami", "Tugaydi" ustunlari va "Uzumga jo'nating" belgisi yo'q: ko'zni chalg'itardi, nimani jo'natish — Ta'minot rejasida. Nom ostida faqat holat: "~5 kunga yetadi" (7 kungacha qizil, 14 kungacha sariq), "Qolmagan", "3 ta tugayapti".
   - Nol — "—". Rangli nuqtalar ishlatilmaydi. Ustun nomi ostidagi chiziq — joy rangi.
   - Nom ustuni eng ko'pi `--name-col`, raqamlar darhol yonida; rasm 42×56.
5. **Excel'dan yuklash** — oyna: 3 qadamli izoh va fayl tashlash joyi (.xlsx, .csv). Fayl o'qilgach — oldindan ko'rish: nima o'zgaradi (eski qiymat chizilgan, yangisi qalin), tannarx/narx/son soni chiplarda; omborimdagi son faqat belgilansa yoziladi ("sanab tuzatish" sifatida). Mos kelmagan va noto'g'ri qatorlar yig'iladigan ro'yxatda. Qo'llangach — "Bekor qilish" bilan xabar.
6. Pastda: "N ta kartochka · M ta SKU".

## Omborga qo'shish (`/mahsulotlar/kirim`)
- Alohida sahifa, menyusiz (fokus rejimi). Chapda katalog, o'ngda **Kirim** hujjati (≥1100px — yonma-yon, hujjat yopishqoq; undan torda — pastdagi qora panel "Kirim · N ta SKU · +M dona" va "Saqlash", bosilsa hujjat pastdan ochiladi).
- Katalog: qidiruv (nom, rang, artikul) + filtr Hammasi / Kam qolgan / Qolmagan. SKU qatori bosilsa — hujjatga tushadi (1 dona) va kursor darrov son maydoniga o'tadi; qo'shilgan qator binafsha fonda, "+" o'rnida − [son] + .
- Klaviatura: qidiruvda Enter — bitta natija bo'lsa qo'shadi, bir nechta bo'lsa birinchisiga o'tadi; ↓/↑ — ro'yxat bo'ylab; son maydonida Enter — qidiruvga qaytish; Esc — hujjat / qidiruv / sahifadan chiqish.
- Hujjat qatori: nom, "Omborda: 0 → 12", son, ixtiyoriy tannarx (yozilsa SKU tannarxi yangilanadi; joriy tannarx placeholder'da), summa, olib tashlash. Pastda jami dona va summa, "Omborga qo'shish · +N dona".
- Qoralama brauzerda saqlanadi — sahifadan chiqib qaytsa yo'qolmaydi. Excel'dan to'ldirish (Artikul/Shtrix-kod + Soni [+ Tannarx]) va namuna fayl.

## Hisobotlar (`/hisobotlar`)
1. Oy (‹ Dekabr 2026 ›), do'kon tanlash, "Excelga yuklab olish" (telefonda sahifa oxirida).
2. Sarlavha — javobning o'zi: "Dekabrda 146 dona sotildi"; ostida bitta solishtirish gapi va so'm.
3. Kunlar bo'yicha ustunlar: bitta rang, tanlangan kun — matn rangida, soni yuqorida o'ngda. Tegish, sichqoncha va ← → ishlaydi.
4. Eng yaxshi / Eng yomon SKU'lar yonma-yon, 5 tadan (tugma bilan 10). Bitta SKU ikki ro'yxatga tushmaydi.
5. Qaytarishlar: katta foiz, nimadan hisoblangani va eng ko'p qaytgan SKU'lar. Ma'lumot yo'q bo'lsa 0% emas, "hali yig'ilmagan".

## Ta'minot rejasi (`/taminot`)
- Bitta savolga javob: Uzumga nimadan nechta jo'natish kerak. Javob — sarlavhaning o'zi: "Uzumga 144 dona jo'nating". Jadval, ko'rsatkichlar, tab va formula yo'q.
- Ro'yxat: kartochka bo'yicha blok (rasm, nom, jami), ichida SKU qatorlari: nom · "3 ta qoldi, 3 kunga yetadi" (7 kungacha qizil, 14 kungacha sariq) · "Nega?" · − [son] +. Eng tez tugaydigani tepada.
- "Nega?" — hisob oddiy gap bilan. Son o'zgartirilsa — ostida "necha kunga yetadi" va "N taga qaytarish".
- Omborimda 0: kerakli son baribir ko'rsatiladi, "Omboringizda yo'q" izohi bilan; ro'yxatning yarmidan ko'pida 0 bo'lsa — panelda bitta umumiy izoh.
- Panel (≥1100 px — o'ngda, yopishqoq; undan torda — ro'yxat tepasida): "Tovar qancha vaqtga yetsin?" (2 hafta / 1 oy / 1,5 oy / 2 oy), yetib borish kuni, "Ro'yxatni yuklab olish" (asosiy), Nusxalash, Chop etish. Tor ekranda asosiy tugma pastda doim ko'rinadi.
- Pastda: "N ta tovarni hozir jo'natish shart emas" — ochilsa, qo'lda qo'shish mumkin.

## Oraliq va shakl
- 4 pt shkala: `--space-2xs` (4) … `--space-2xl` (48). Faqat tokenlar.
- Burchaklar kichik: 4–14 px; tugmalar 8, jadval va kartalar 10, oynalar 14.
- Bosiladigan joy kamida 44–48 px.

## Harakat
- Faqat `transform` va `opacity`; `--ease-out`, 120–200 ms. Oyna va toast pastdan 8 px ko'tarilib chiqadi.
- `prefers-reduced-motion` da harakat o'chadi.

## Moslashuv
- Telefon (< 600): raqamlar nom ostida, yorliqlari bilan; qidiruv va toifalar tepada yopishib turadi.
- 600+: raqamlar nom bilan bir chiziqdan boshlanadi.
- Jadval (raqamlar nom yonida): 880–959 px va 1180 px dan keng ekranlarda — nomga yetarli joy bo'lganda.
- 960+: chap menyu (oq, ingichka chegara bilan), pastida hisob → Profil.
- 320 / 375 / 414 / 768 px da gorizontal surilish yo'q.

## Profil sahifasi
- Sozlamalar ko'rinishi: har bir bo'lim — chapda nomi va izohi (900px+), o'ngda karta; telefonda ustma-ust.
- Bo'limlar: Hisob (avatar, Telegram, Chiqish) · Uzum Market (holat, oxirgi yangilanish, raqamlar, do'konlar ro'yxati, hisob sanasi, API kaliti) · Ko'rinish.
- Xavfli amal ("Uzum'ni uzish") asosiy kartadan alohida, tasdiqlash oynasi bilan.

## Bildirishnomalar (Profil)
- Panel: Telegram belgisi, "Kunlik hisobot", holati ("Har kuni 09:00 da"), o'ngda yoqish/o'chirish tugmasi (`.switch`).
- Sozlamalar: yuborish vaqti (06:00–22:00, Toshkent), ogohlantirish (7/14/21/30 kun). Pastda — oxirgi yuborilgan vaqt va "Hozir yuborish".
- Xabar: "Tugadi (sotilayotgan edi)", "Uzumga jo'nating", "N kun ichida tugaydi" bo'limlari; aytadigan gap bo'lmasa, rejali xabar yuborilmaydi.
