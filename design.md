# Dizayn — Slotbox

Ilovaning yagona dizayn tizimi. Har bir yangi sahifa yoki komponent shu faylga va `web/src/tokens.css` ga tayanadi.
Yangi rang yoki o'lcham kerak bo'lsa — avval `tokens.css` ga nomli token qo'shiladi, keyin ishlatiladi.

Manba: brend fayllari «10 · Slotbox chipta, binafsha va sariq» (logotip, ranglar, shriftlar).

## Janr va tuzilma
- Janr: modern-minimal (ish quroli: tez, aniq, raqamlar ko'p).
- Ilova sahifalari: Workbench — chapda menyu (kompyuter) / pastki tablar (telefon), o'ngda ish maydoni.
- Kirish sahifasi: ikki ustun — chapda binafsha brend bloki, o'ngda kirish kartasi (telefonda ustma-ust).

## Ranglar
| Token | Qiymat | Qayerda |
|---|---|---|
| `--color-primary` | #6C1DF5 binafsha | asosiy tugmalar, tanlangan toifa, faol tab, fokus |
| `--color-accent` | #FFE600 sariq | logotip, tanlangan toifa soni, faol menyu belgisi, tun panelidagi asosiy amal, avatar |
| `--color-night` | #1F0B52 tun | kompyuterdagi menyu, toast, "Omborga qo'shish" pastki paneli |
| `--color-paper` | #F7F3FF | sahifa foni |
| `--color-sunken` / `--color-primary-soft` | #EFE7FF | tanlangan qator, ichki fon |
| `--color-rule` | #DDD2F5 | chiziqlar, chegaralar |
| `--color-ink-2` | #4B3F7A | ikkinchi darajali matn |

Sariq — kam ishlatiladigan "signal" rang: matn rangi sifatida oq fonda ishlatilmaydi (o'qilmaydi), faqat fon yoki belgi sifatida, ustida tun rangidagi matn bilan.
Holat ranglari: `--color-warn` (tugayapti, yo'lda), `--color-danger` (qolmagan, xato), `--color-ok` (ulangan).
Qorong'i ko'rinish — o'sha tokenlarning tungi qiymatlari (`tokens.css`).

## Shriftlar
- Sarlavhalar, logotip yozuvi: **Outfit** (600–700), tik (kursiv yo'q).
- Matn, mahsulot nomlari, raqamlar: **Inter**, raqamlar bir xil kenglikda (`tabular-nums`).
- Mahsulot nomlari kirillda ham bo'ladi — shuning uchun ular Inter'da (Outfit'da kirill yo'q).

## Oraliq va shakl
- 4 pt shkala: `--space-2xs` (4) … `--space-2xl` (48). Faqat tokenlar.
- Burchaklar: 10 / 14 / 20 / 28 px; tugmalar 14, kartalar 20, oynalar 28, "pill" — toifalar va do'kon tugmasi.
- Bosiladigan joy kamida 44–48 px.

## Harakat
- Faqat `transform` va `opacity`; `--ease-out`, 120–200 ms. Oyna va toast pastdan 8 px ko'tarilib chiqadi.
- `prefers-reduced-motion` da harakat o'chadi.

## Moslashuv
- Telefon (< 600): raqamlar nom ostida, yorliqlari bilan; qidiruv va toifalar tepada yopishib turadi.
- 600+: raqamlar nom bilan bir chiziqdan boshlanadi.
- Jadval (raqamlar nom yonida): 880–959 px va 1180 px dan keng ekranlarda — nomga yetarli joy bo'lganda.
- 960+: chap menyu (tun rangida), pastida hisob → Profil.
- 320 / 375 / 414 / 768 px da gorizontal surilish yo'q.
