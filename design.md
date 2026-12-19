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
- Hammasi **Inter**: sarlavhalar 600–650, matn 400–500, raqamlar `tabular-nums`.
- **Outfit** — faqat "Slotbox" yozuvida (logotip bilan).
- Sarlavhalar tik, kursiv yo'q.

## Mahsulotlar sahifasi
1. Sarlavha: nom, do'kon tanlash, "Uzum: N daqiqa oldin yangilandi"; o'ngda "Yangilash" va "Omborga qo'shish".
2. Ko'rsatkichlar: Omborimda · Yetkazishda · Uzumda sotuvda · E'tibor talab (tugayapti / qolmagan — bosilsa filtr).
3. Qidiruv + holat filtri (segmentli boshqaruv) — surilganda tepada qoladi.
4. Jadval: Mahsulot · Omborimda · **Uzum omborida** (Yo'lda · Sotuvda) · Jami; sarlavha qatori jadvalga yopishgan, ustun nomi bosilsa saralanadi.
   - Har bir joyning rangi bor (`--color-stock-own / -transit / -sale`): ustun nomi ostidagi chiziq va "Jami" ostidagi taqsimot chizig'i shu ranglarda — qoldiq qayerda turgani bir qarashda ko'rinadi.
   - Nol — "—" (ko'zga faqat bor narsa tashlanadi). "Jami" alohida ajratilgan, qolmagan — qizil, tugayapti — sariq.
   - Holat alohida ustun emas: faqat muammo bo'lsa, nom ostida ("Qolmagan", "3 ta tugayapti"). Rangli nuqtalar ishlatilmaydi.
   - Qator ustiga kelganda butun qator yoritiladi.
   - Nom ustuni eng ko'pi `--name-col` (440px), o'ngida chegara; raqamlar nomning darhol yonida, ortiqcha joy jadval oxiriga ketadi — ko'z nomdan raqamgacha uzoq yo'l bosmaydi (Uzum kabinetidagi kabi).
   - Rasm 42×56 (3:4), SKU qatorlari kartochka bilan bir xil ustunlarda.
   - **Tugaydi** ustuni: oxirgi 30 kunlik sotuv bo'yicha qoldiq necha kunga yetadi ("~6 kun", ostida "1,2/kun"). 7 kungacha — qizil, 14 kungacha — sariq. Kartochkada — eng tez tugaydigan SKU bo'yicha. Saralash: avval eng tez tugaydigani.
   - "Uzumga jo'nating" (ko'k belgi): Uzumdagi qoldiq bir haftada tugaydi, omborimda bor va yo'lda hech narsa yo'q.
   - Filtrda "14 kunda tugaydi", "E'tibor talab"da "N tez tugaydi".
5. Pastda: "N ta kartochka · M ta SKU".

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
