# Slotbox — ombor hisobi

Uzum Market sotuvchisi uchun ombor hisobi. Har bir harakat alohida yozuv bo'lib saqlanadi, qoldiqni esa ilova o'zi hisoblaydi. Qoldiq hech qachon qo'lda tahrirlanmaydi va bazada alohida saqlanmaydi.

- **Kirish — Telegram orqali**: "Telegram orqali kirish" → Slotbox botida (@slotboxuz_bot) "✅ Kirish" → sayt o'zi ochiladi. Login va parol yo'q.
- **Har kim faqat o'z do'konlarini ko'radi.** Uzum'ni har kim o'zi ulaydi: Profil → "Uzum'ni ulash" → o'z Uzum API kaliti. Bir Uzum do'koni ikki odamning kaliti bilan ochilsa — ikkalasi ham o'sha do'konni ko'radi.

- **Sotuvchi faqat "Omborga qo'shish"ni bosadi.** Kartochkani tanlaydi va uning barcha rang/o'lchamlari uchun sonlarni bitta ekranda yozadi. Ombordagi sonni to'g'rilash — har bir qator oxiridagi "⋮" menyusida **Sonini tahrirlash**: son shu joyning o'zida maydonga aylanadi, Enter yoki "Saqlash" bilan yoziladi.
- **Asosiy sahifa — Ombor**: har bir mahsulot va SKU'dan nechta borligi (Omborimda / Uzumda / Yo'lda) yoki narxi va foydasi. Tepadagi katta tugmalar ham son, ham filtr: Hammasi, Uzumda tugagan, Tez tugaydi, Uzumga yo'lda (narx ko'rinishida — Tannarxi yo'q). Kartochka bosilsa SKU'lari ochiladi; "Omborimda" soni shu yerning o'zida yoziladi va o'zi saqlanadi. Tepada doim qidiruv, "Nakladnoy yaratish" va "Omborga qo'shish" turadi. Sarlavha ostida do'kon tanlanadi: yuqorida marketplace logolari (Uzum; Ozon va Wildberries — tez orada), ostida o'sha marketplace do'konlari yoki "Barcha do'konlar". Marketplace'ga ulanmagan do'konlar (masalan, "Mening do'konim") ro'yxatda ko'rinmaydi, ma'lumoti o'chmaydi.
- **Ko'rinish**: Profilda Avto / Yorug' / Qorong'i. Dizayn — Slotbox brendi: binafsha va sariq, sahifa nomlari Outfit, qolgan hamma matn Inter shriftida. Ranglar va o'lchamlar `web/src/tokens.css` da, qoidalar — `design.md` da. Ilova ikonkalari `web/public/icon.svg` dan `node scripts/make-icons.mjs` bilan yasaladi.
- **Tillar**: o'zbekcha (lotin va kirill) va ruscha, kirishda yoki profil menyusida tanlanadi. Qanday ishlashi — pastda, "Tillar".
- **Qulaylik**: Ombor ro'yxati surilganda qidiruv tepada qoladi. Kompyuterda chapda menyu, pastida ism: bosilsa profil menyusi ochiladi (obuna, xodimlar, Uzum kaliti, til, ko'rinish, yordam, chiqish); telefonda pastki tablar, profil menyusi yuqori o'ng burchakda.
- **Uzumdan tashqari sotuv**: Instagram, bozor yoki tanishlarga sotilgani shu tugma bilan yoziladi (`POST /api/movements/batch`, `type: sold`, `channel`, har qatorda `price`). Omborimdan ayiriladi, Moliyada tushum va foydaga qo'shiladi (`MoneyReport.outside`).
- **Tovar tarixi**: Omborda SKU bosilsa, soni nima, qachon va nega o'zgargani chiqadi (`web/src/pages/products/History.tsx`).
- **Yo'lda**: Uzumda ta'minlash yaratilib nakladnoy yozilganda, undagi sonlar Uzum nakladnoyni qabul qilguncha "Yo'lda" turadi; qabul qilingach "Uzumda"ga o'tadi. Ombor sahifasida ko'rinadi.
- **Qolganini Uzum o'zi beradi**: Uzumga jo'natish (nakladnoy), sotuvlar (FBO — Uzum omboridan, **FBS — omborimdan**) va qaytarishlar avtomatik yoziladi.
- **Har bir do'kon alohida**: Uzumdagi har bir do'kon ilovada alohida; kartochkalar, qoldiq va tarix aralashmaydi. Do'kon Ombor sarlavhasi ostida almashtiriladi.
- **Mahsulot = kartochka, ichida SKU'lar** — xuddi Uzumdagidek: "Hoodie" kartochkasi, ichida Qora M, Qora L, Oq M ... Har bir SKU'ning o'z kodi va o'z qoldig'i bor.
- Telefon uchun qilingan, kompyuterda ham qulay. PWA sifatida telefonga o'rnatsa bo'ladi.
- Yozuvlar o'chirilmaydi. Xato bo'lsa, yozuv **bekor qilinadi**: qoldiqqa ta'sir qilmaydi, lekin bazada saqlanib qoladi.
- Qoldiq manfiy bo'lolmaydi: ko'p kiritilsa yoki bekor qilish qoldiqni manfiy qilsa, ilova sababini tushuntirib, to'xtatadi.

## Lokal ishga tushirish

Kerak: **Node.js 22.13 yoki yangiroq** (24 tavsiya etiladi). Boshqa hech narsa kerak emas. Baza Node.js'ga o'rnatilgan SQLite (`node:sqlite`), u `data/ombor.db` faylida saqlanadi.

```bash
npm install
```

```bash
npm run seed
```

```bash
npm run dev
```

Brauzerda **http://localhost:5173** manzilini oching.

**Lokal kompyuterda kirish.** Lokal serverga Slotbox boti ulana olmaydi, shuning uchun botsiz kirish bor: `.env` fayliga o'z Telegram ID'ingizni yozing — `DEV_LOGIN_TELEGRAM_ID=123456789` (faqat raqam). Kirish sahifasida **"Lokal kirish"** tugmasi chiqadi. Bu tugma faqat lokal kompyuterda ishlaydi: Netlify'da va `NODE_ENV=production` bo'lsa hech qachon yoqilmaydi.

Eski lokal bazadagi do'konlar birinchi ishga tushishda shu ID'li foydalanuvchiga biriktiriladi (yoki `OWNER_TELEGRAM_ID` berilgan bo'lsa — unga).

`npm run seed` buyrug'i bazaga 4 ta namunaviy kartochka (variantlari bilan) va bir nechta harakat qo'shadi (baza bo'sh bo'lsagina). "Hoodie oversize — Qora · L" varianti qabul mezonidagi stsenariy: keldi 100 → jo'natdim 30 → sotildi 5 → qaytdi 2, natija 72 / 23 / 95.

Oldingi versiyadagi baza avtomatik yangi tuzilmaga o'tkaziladi: har bir eski mahsulot bitta variantli kartochkaga aylanadi, barcha harakatlar o'z joyida qoladi.

### Sozlamalar (`.env`)

Sozlamalarni o'zgartirish uchun `.env.example` faylidan nusxa olib, `.env` nomi bilan saqlang:

```bash
cp .env.example .env
```

| O'zgaruvchi | Ma'nosi | Standart |
|---|---|---|
| `DEV_LOGIN_TELEGRAM_ID` | Faqat lokal: botsiz kirish (shu Telegram ID'li foydalanuvchi sifatida) | — |
| `OWNER_TELEGRAM_ID` | Egasining Telegram ID'si: eski do'konlar unga biriktiriladi | lokal SQLite'da — `DEV_LOGIN_TELEGRAM_ID` |
| `TELEGRAM_BOT_USERNAME` | Kirishni tasdiqlaydigan bot | `slotboxuz_bot` |
| `SLOTBOX_LINK_SECRET` | Bot bilan umumiy maxfiy kalit (bot tasdig'ining imzosi) | — |
| `SLOTBOX_BOT_URL` | Bot serverining https manzili: saytda nakladnoy yaratish va taymslot qidirish. Bo'sh — nakladnoy Excel fayl orqali | — |
| `TELEGRAM_BOT_TOKEN` | Kunlik Telegram hisoboti uchun o'sha Slotbox botining tokeni. Ilova faqat xabar yuboradi (`sendMessage`), botning o'z dasturiga xalaqit bermaydi | — (xabarni bot yuboradi) |
| `APP_URL` | Xabardagi "Slotbox'da ochish" havolasi uchun sayt manzili | Netlify'da — `URL` |
| `SESSION_SECRET`, `ENCRYPTION_KEY` | Sessiya imzosi va Uzum kalitlarini shifrlash kaliti | lokal: `DATA_DIR` ichida o'zi yaratiladi |
| `APP_PORT` | Server porti | `8787` |
| `DATA_DIR` | Baza fayli, sessiya va shifrlash kalitlari papkasi | `data` |
| `DATABASE_URL` | Postgres manzili (masalan, Neon). Berilsa — Postgres ishlatiladi | — |
| `DB_DRIVER` | Adapterni majburlash: `sqlite` yoki `postgres` | `DATABASE_URL` bo'lsa `postgres`, aks holda `sqlite` |
| `SECURE_COOKIES` | HTTPS orqali ishlatilsa `1` | `0` |
| `UZUM_API_KEY` | Eski: bir marta egasining Uzum kaliti sifatida shifrlab saqlanadi, keyin kerak emas | — |
| `UZUM_SHOP_IDS` | Eski: faqat shu do'konlar (vergul bilan); o'tishda egasining kalitiga yoziladi | — |
| `UZUM_SYNC_MINUTES` | Uzumdan avtomatik yangilash oralig'i, daqiqa (`0` — faqat qo'lda) | `15` |

> Lokal kompyuter `DATABASE_URL` orqali Netlify bilan umumiy bazaga ulansa, `.env`da `ENCRYPTION_KEY` Netlify'dagi bilan bir xil bo'lishi shart (aks holda server ishga tushmaydi) va eski do'konlar faqat `OWNER_TELEGRAM_ID`ga biriktiriladi.

### Telefonda ochish

Kompyuter va telefon bir Wi‑Fi tarmog'ida bo'lsa, `npm run dev` chiqargan `Network:` manzilini (masalan, `http://192.168.1.5:5173`) telefonda oching.

Telefonga ilova sifatida o'rnatish (PWA) uchun sayt **HTTPS** orqali ochilgan bo'lishi kerak (brauzer talabi). Server internetga joylashtirilgach, brauzer menyusidan "Bosh ekranga qo'shish" tugmasini bosing.

### Tayyor (production) rejim

```bash
npm run build
```

```bash
npm start
```

Endi ilova va API bitta serverda: **http://localhost:8787**.

### Netlify'ga joylash (24/7)

Netlify'da ilova shunday ishlaydi:
- **Interfeys** — statik sayt (`web/dist`).
- **API** — Netlify Function (`netlify/functions/api.mts`), lokal serverdagi xuddi shu kod.
- **Baza** — Postgres. Netlify'da doimiy disk yo'q, shuning uchun SQLite ishlamaydi. Bepul variant — [Neon](https://neon.tech); istalgan Postgres ham bo'ladi (`DATABASE_URL`).
- **Uzum yangilash** — rejali funksiya (`netlify/functions/uzum-sync.mts`) har 20 daqiqada ishga tushadi (tezroq kerak bo'lsa — "Hozir yangilash"). Netlify funksiyalari vaqt bilan cheklangan, shuning uchun yangilash bosqichlarga bo'lingan: vaqt tugasa, keyingi safar to'xtagan joyidan davom etadi. "Hozir yangilash" tugmasi ham shunday ishlaydi. Rejali funksiya ishni fon funksiyasiga (`worker.mts`, 15 daqiqagacha) topshiradi, u bir nechta sotuvchini parallel yangilaydi; fon funksiyasi ishlamasa, o'zi qisqaroq bajaradi. Kunlik hisobotlar ham shunday.
- **Cheklovlar** — bitta foydalanuvchi daqiqasiga 300 tagacha so'rov yubora oladi, og'ir amallarda (Uzum kaliti, yangilash, taklif) kamroq; so'rov hajmi 1 MB gacha (`server/http/app.ts`). Hisoblagich har bir funksiya nusxasida alohida.

#### Bir martalik sozlash

1. **Saytni yarating**: [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub** → `storage-accountant` repozitoriyasini tanlang. Build sozlamalari `netlify.toml`dan avtomatik olinadi — hech narsani o'zgartirmang.
2. **Bazani oching (bepul)**: Netlify'ning o'z bazasi faqat pullik rejalarda, shuning uchun bepul Postgres'ni [neon.tech](https://neon.tech) da oching: **Sign up** → **Create project** (region: Europe, masalan Frankfurt) → **Connect** tugmasi → **Connection pooling** yoqilgan holda ulanish manzilini (`postgresql://...`) nusxalang. Jadvallar birinchi so'rovda avtomatik yaratiladi.
3. **Sozlamalarni kiriting**: **Site configuration → Environment variables**:

| O'zgaruvchi | Qiymat |
|---|---|
| `DATABASE_URL` | Neon'dan nusxalangan ulanish manzili (`postgresql://...`) |
| `SESSION_SECRET` | Kamida 32 belgili tasodifiy qator (masalan, [1password.com/password-generator](https://1password.com/password-generator) dan) |
| `ENCRYPTION_KEY` | Foydalanuvchilarning Uzum kalitlarini bazada shifrlash kaliti: kamida 32 belgili **boshqa** tasodifiy qator. **Keyin o'zgartirmang** — o'zgarsa, saqlangan kalitlar ochilmaydi va har kim kalitini qayta kiritadi |
| `SLOTBOX_LINK_SECRET` | Slotbox boti bilan umumiy maxfiy kalit — botdagi bilan aynan bir xil |
| `SLOTBOX_BOT_URL` | Ixtiyoriy: bot serverining https manzili (nakladnoyni saytda yaratish) |
| `OWNER_TELEGRAM_ID` | Egasining Telegram ID'si (faqat raqam). Bazadagi eski do'konlar birinchi ishga tushishda shu odamga biriktiriladi |
| `TELEGRAM_BOT_USERNAME` | `slotboxuz_bot` (berilmasa ham shu) |
| `UZUM_API_KEY` | Ixtiyoriy, eski: berilgan bo'lsa, bir marta egasining kaliti sifatida shifrlab saqlanadi. Keyin o'chirib qo'ysa bo'ladi |
| `TELEGRAM_BOT_TOKEN` | Ixtiyoriy: kunlik Telegram hisoboti uchun Slotbox botining tokeni (@BotFather → bot → API Token). Berilmasa, xabarni bot serverining o'zi yuboradi (`SLOTBOX_BOT_URL`, `report` amali). Hisobot Uzum kaliti bor har kimga o'zi boradi, har soatda `netlify/functions/notify.mts` orqali tekshiriladi — har kim o'zi tanlagan soatda, kuniga bir marta oladi. Tezkor xabarlar (tovar tugayapti, zararga sotilyapti, nakladnoy holati o'zgardi) Uzumdan yangilash tugagach yuboriladi, 8:00–22:00 (`server/services/alerts.ts`) |

Birinchi beshtasi (`DATABASE_URL` … `OWNER_TELEGRAM_ID`) bo'lmasa, API ishga tushmaydi va qaysi biri yetishmayotganini aytadi — ularni **yangi versiyani joylashdan oldin** kiriting.

4. **Qayta joylang**: **Deploys → Trigger deploy → Deploy site**. Tayyor: `https://<sayt-nomi>.netlify.app`.
5. Saytga **Telegram orqali** kiring → **Profil** → **Uzum'ni ulash** (yoki eski `UZUM_API_KEY` bo'lsa — u allaqachon ulangan) → **Yangilash**. Kartochkalar SKU'lari bilan o'zi qo'shiladi → keyin omborimdagi sonlarni **Sanab tuzatish** bilan kiriting.

Shundan keyin GitHub'dagi `main` tarmog'iga har bir push saytni avtomatik yangilaydi.

> Kompyuterdagi lokal ma'lumotlar (SQLite) Netlify'ga ko'chmaydi — Netlify'da baza bo'sh boshlanadi. Mahsulotlar Uzumdan o'zi qo'shiladi.

#### Tekin rejaga sig'adimi

Ha, odatdagi foydalanishda: funksiya chaqiruvlari (har 20 daqiqada yangilash ≈ 2 200/oy + interfeys so'rovlari) Netlify'ning bepul limiti ichida. Neon'ning bepul rejasida hajm 0,5 GB (bu ilova uchun yillarga yetadi) va **hisoblash vaqti oyiga 100 soat**. Baza 5 daqiqa ishlatilmasa uxlaydi va vaqt sarflamaydi — shuning uchun yangilash har 20 daqiqada (≈ 50 soat/oy). Jadvalni tezlashtirmang: har 5 daqiqada yangilash bazani doim uyg'oq ushlaydi va limit oy o'rtasida tugaydi. Sarfni Neon'ning **Usage** sahifasida kuzating. Netlify o'z limitlarini o'zgartirishi mumkin — **Usage** sahifasida kuzatib boring.

### Testlar

```bash
npm test
```

- `domain/stock.test.ts` — qoldiq hisoblash logikasi (sof funksiyalar), qabul mezonidagi stsenariy ham shu yerda.
- `server/services/inventory.test.ts` — biznes oqimlari. **Bir xil testlar har bir saqlash adapteri uchun** (xotira, SQLite va Postgres) ishga tushadi. Postgres testlari PGlite bilan — tashqi server kerak emas.
- `server/integrations/uzum/sync.test.ts` — Uzum sinxronlash soxta Uzum API bilan: nakladnoy → omborimdan ayirish, takrorlanmaslik, bekor qilish, son o'zgarishi, kutilayotgan yozuv, avtomatik import.
- `server/http/app.test.ts` — API: Telegram orqali kirish (imzo, eski `ts`, muddati o'tgan/ishlatilgan/noma'lum kod, brauzer cookie'sisiz tasdiq hech kimni kiritmaydi, bir martalik), har bir yo'lda foydalanuvchilar bir-birining ma'lumotini ko'rmasligi va o'zgartira olmasligi, xato javoblari.
- `server/storage/repository.test.ts` — foydalanuvchilar, a'zolik, kirish so'rovlari, Uzum kalitlari — har bir adapterda.
- `server/services/multiUserMigration.test.ts` — eski ma'lumotning egaga o'tishi (hech narsa yo'qolmaydi, bir marta), eski SQLite fayl va Postgres sxemasini yangilash.
- `server/auth/secretBox.test.ts` — Uzum kalitlarini shifrlash (AES-256-GCM).

## Tuzilma

```
domain/                 Sof logika — baza, server va brauzerga bog'liq emas
  types.ts              Kartochka, Variant, Harakat, Qoldiq turlari
  variants.ts           Xususiyatlardan variantlar yasash, artikul taklif qilish
  stock.ts              Harakat ta'siri va qoldiq hisoblash
  rules.ts              Qoidalar: manfiy qoldiq, bekor qilish, sanab tuzatish
  messages.ts           Foydalanuvchiga ko'rinadigan matnlar (o'zbekcha)
  uzum.ts               Uzum hodisalari va katalog turlari
server/
  storage/repository.ts Saqlash qatlami interfeysi (shartnoma)
  storage/sqlite/       SQLite adapteri (lokal kompyuterda)
  storage/postgres/     Postgres adapteri (Netlify / Neon); drayverlar: pg (server), PGlite (testlar)
  storage/memory/       Xotiradagi adapter (testlar va namuna uchun)
  auth/                 Telegram orqali kirish (telegramLogin), foydalanuvchilar, sessiya, kalitlarni shifrlash (secretBox)
  services/inventory.ts Biznes oqimlari — faqat Repository interfeysini biladi
  services/userInventory.ts  Foydalanuvchi nomidan: har bir o'qish/yozish faqat uning do'konlari bilan
  services/multiUserMigration.ts  Ko'p foydalanuvchiga bir martalik o'tish (eski do'konlar egaga)
  integrations/uzum/    Uzum: API mijozi (client), javoblarni o'girish (mapping — sof), sinxronlash (sync)
  uzum-check.ts         Uzum ulanishini tekshirish skripti (faqat o'qiydi)
  http/app.ts           API yo'llari
  container.ts          Qaysi adapter/provayder ishlatilishi faqat shu yerda hal qilinadi
web/                    Interfeys (React + Vite), PWA fayllari web/public ichida
netlify/functions/      Netlify: api.mts (API), uzum-sync.mts (har 20 daqiqada), notify.mts (har soatda), worker.mts (ikkalasining fon ishi)
netlify.toml            Netlify build va yo'naltirish sozlamalari
```

Qatlamlar bir-birini shunday ko'radi:

```
web  →  HTTP API  →  UserInventory  →  InventoryService  →  Repository (interfeys)  ←  SqliteRepository / PostgresRepository
                             ↓
                    domain (sof funksiyalar)
```

Interfeys ham serverdagi bilan bir xil `domain` funksiyalarini ishlatadi: natijani oldindan ko'rsatish ("Omborda: 72 → 42") va xato xabarlari serverdagi tekshiruv bilan bir xil bo'ladi. Server baribir har bir yozuvni qaytadan tekshiradi.

## Boshqa bazaga o'tish: yangi adapter yozish

Ilovaning qolgan qismi bazani bilmaydi, faqat `server/storage/repository.ts` dagi `Repository` interfeysiga murojaat qiladi. Postgres adapteri aynan shu yo'l bilan qo'shilgan — ilovaning boshqa hech bir qismi o'zgarmadi. Yangi baza (masalan, MySQL) uchun:

1. **Adapter yozing**: `server/storage/<baza>/...Repository.ts` faylida `Repository` interfeysini amalga oshiring. Namunalar: eng qisqasi — `server/storage/memory/memoryRepository.ts`, SQL — `server/storage/postgres/postgresRepository.ts` va `server/storage/sqlite/sqliteRepository.ts`.
2. **Qoidalarga amal qiling**:
   - `insertMovement` faqat yangi yozuv qo'shadi; yozuvlar o'zgartirilmaydi va o'chirilmaydi. Yagona o'zgarish — `voidMovement` (`voided_at` ni belgilash).
   - Qoldiq ustunini **qo'shmang**: qoldiq har doim harakatlardan hisoblanadi.
   - Artikul (`code`) katta-kichik harfsiz takrorlanmas bo'lsin — solishtirish `domain/variants.ts` dagi `normalizeCode` bilan. `uzumSkuId` ham takrorlanmas.
   - `saveUzumEvent` — `externalRef` bo'yicha "qo'shish yoki yangilash".
   - `listMovements` tartibi: `date` bo'yicha kamayish, keyin `createdAt` bo'yicha kamayish.
   - `transaction(fn)` — `fn` ichidagi o'qish va yozish bir butun bajarilsin va yozuvchi tranzaksiyalar navbat bilan ketsin (Postgres adapterida `BEGIN … COMMIT` va `pg_advisory_xact_lock`). Shu tufayli bir nechta so'rov (yoki bir nechta Netlify funksiyasi) bir vaqtda kelsa ham qoldiq manfiy bo'lmaydi.
3. **Ulang**: `server/container.ts` dagi `createRepository()` ga yangi `case` qo'shing va `DB_DRIVER` sozlamasida uni tanlang.
4. **Tekshiring**: `server/testing.ts` dagi `adapters` ro'yxatiga yangi adapterni qo'shing va `npm test` ni ishga tushiring. Servis va Uzum sinxronlash testlarining hammasi yangi adapterda ham ishlaydi — barchasi o'tsa, adapter tayyor.

Boshqa hech qaysi fayl (servis, API, interfeys) o'zgarmaydi.

## Avtorizatsiya

Kirish — Telegram orqali, Slotbox boti (@slotboxuz_bot, alohida loyiha) tasdiqlaydi. Bot bilan kelishuv (o'zgartirmang — bot shunga qurilgan):

1. Brauzer `POST /api/auth/telegram/start` → `{ code, botUrl, expiresAt }`. Kod — 24 tasodifiy bayt (32 belgi, base64url), 5 daqiqa amal qiladi, bir martalik. Alohida maxfiy qator faqat shu brauzerning HttpOnly cookie'siga yoziladi — kirishni faqat shu brauzer yakunlay oladi. So'rovlar bazada saqlanadi (Netlify'da xotira yo'q).
2. Odam `https://t.me/slotboxuz_bot?start=login_<kod>` ni ochadi, botda "✅ Kirish"ni bosadi.
3. Bot `POST /api/auth/telegram/confirm` yuboradi, `X-Slotbox-Signature: sha256=<HMAC-SHA256(SLOTBOX_LINK_SECRET, xom tana)>`. Tana: `code`, `telegram_id`, `first_name`, `last_name`, `username`, `language`, `ts`. Tekshiriladi: imzo (doimiy vaqtda), `ts` serverdan 120 soniyadan ko'p farq qilmasin, kod mavjud, muddati o'tmagan va hali tasdiqlanmagan. Javoblar: `200 {"ok":true}`, `401 bad_signature` (imzo noto'g'ri yoki `ts` eski), `400 bad_request`, `410 expired` (noma'lum, muddati o'tgan yoki ishlatilgan kod).
4. Brauzer har 2 soniyada `GET /api/auth/telegram/status` so'raydi (cookie bilan) → `pending` / `ok` / `expired`. `ok` bo'lsa — oddiy sessiya cookie'si beriladi (`server/auth/session.ts`) va so'rov o'chiriladi.

Foydalanuvchilar `users` jadvalida (Telegram ID bo'yicha bitta). Ma'lumotlar avvalgidek do'kon bo'yicha, kim qaysi do'konga kirishi — `shop_members` jadvalida. Kirgandan keyingi har bir API yo'li `server/services/userInventory.ts` orqali ishlaydi: boshqaning do'koni, kartochkasi, varianti yoki yozuvi so'ralsa — "topilmadi" (borligi ham oshkor qilinmaydi). Qo'lda ochilgan do'kon (masalan, "Mening do'konim") ochgan odamniki.

**Do'kon ulash** (`/dokonlar`, profil menyusida): Sellerbox raqamini Uzum kabinetida do'konga menejer qilib qo'shish; holati `GET /supply/access` (bot `access`), do'kon ID'si kalitdan olinadi. Uzum API kaliti alohida: kaliti yo'q egasiga birinchi kirishda faqat kalit ekrani chiqadi (`needsKey`, `web/src/pages/FirstKey.tsx`).

**Xodimlar.** Egasi `/xodimlar` da do'kon va bo'limlarni tanlab, bir martalik havola oladi (`/taklif/<token>`, 7 kun, bazada faqat xeshi). Odam o'z Telegrami bilan kirib qabul qiladi (`staff` jadvali). Shundan keyin so'rovlari egasining hisobida bajariladi: `server/services/staff.ts` hisobni aniqlaydi (`x-account` sarlavhasi), `server/http/staffRules.ts` esa ruxsatni tekshiradi. Yangi API yo'li xodimga yopiq, ochish uchun shu ro'yxatga qo'shiladi. Tannarx faqat "Haqiqiy tannarx" yoki "Ta'minlashlar" ochiq xodimga boradi.

Ko'p foydalanuvchiga o'tish avtomatik va bir marta (`server/services/multiUserMigration.ts`): faqat yangi jadvallar qo'shiladi, hech narsa o'chirilmaydi; eski do'konlarning hammasi `OWNER_TELEGRAM_ID` egasiga biriktiriladi, `UZUM_API_KEY` berilgan bo'lsa — u egasining kaliti sifatida shifrlab saqlanadi.

## Uzum Market bilan bog'lanish

### Ulash

1. Uzum sotuvchi kabinetida **Sozlamalar → API kalitlari** bo'limidan kalit yarating. Kalitni hech kimga yubormang.
2. Saytda: **Profil → Uzum'ni ulash** → kalitni qo'ying → **Ulash**. Server kalitni Uzum'da tekshiradi, do'konlaringizni o'qiydi va sizni ularga a'zo qiladi. Kalit bazada shifrlangan holda saqlanadi (AES-256-GCM, `ENCRYPTION_KEY`), brauzerga hech qachon qaytarilmaydi va logga yozilmaydi. Uzum kalitni keyinroq rad etsa, Profilda yangi kalit so'raladi.
3. (Ixtiyoriy) Kalitni kompyuterda tekshirish: `.env`ga `UZUM_API_KEY=kalitingiz` yozib, quyidagini ishga tushiring. Bu buyruq faqat o'qiydi, hech narsa yozmaydi:

```bash
npm run uzum:tekshir
```

Windows PowerShell "running scripts is disabled" desa, `npm` o'rniga `npm.cmd` yozing:

```powershell
npm.cmd run uzum:tekshir
```

4. Ilova ishga tushganda va har 15 daqiqada (Netlify'da — har 20 daqiqada) har bir ulangan kalit bilan navbatma-navbat Uzumdan yangilaydi. Profildagi **Yangilash** tugmasi bilan qo'lda ham yangilash mumkin.
5. Har bir Uzum do'koni ilovada alohida do'kon bo'lib paydo bo'ladi, kartochkalari esa rang, o'lcham, kodlari va Uzumdagi qoldig'i bilan **o'zi qo'shiladi** — hech narsa bosish shart emas. Keyin omborimdagi sonlarni "Sanab tuzatish" bilan kiriting.

### Do'konlar

- Uzumdagi har bir do'kon (`GET /v1/shops`) ilovada alohida do'kon bo'ladi. Mahsulotlar, qoldiq, tarix va Uzum yozuvlari do'kon bo'yicha alohida yuritiladi.
- Kod (artikul) faqat bitta do'kon ichida takrorlanmas — ikki do'konda bir xil kod bo'lishi mumkin, ular aralashmaydi.
- Uzumga bog'lanmagan do'kon ham bo'lishi mumkin (masalan, eski versiyadan qolgan "Asosiy do'kon"). Unda jo'natish va sotuv qo'lda kiritiladi.
- Tanlangan do'kon telefonda eslab qolinadi.

### Nima avtomatik yoziladi

| Uzumda | Ilovada | Uzum API |
|---|---|---|
| Yetkazib berish nakladnoyi (FBO) yaratildi | **Uzumga jo'natdim**: omborim −, Uzum + (nakladnoydagi son) | `GET /v1/invoice` |
| Nakladnoy bekor qilindi | Yozuv bekor qilinadi (tarixda qoladi) | o'sha |
| Nakladnoydagi son o'zgardi | Eski yozuv bekor qilinib, yangisi yoziladi | o'sha |
| Sotuv (FBO) | **Sotildi**: Uzum − sof son (`amount` bekor qilingan va qaytganlarsiz keladi) | `GET /v1/finance/orders` |
| FBS/DBS buyurtma yaratildi | **Sotildi (FBS)**: **omborim −** (tovarni o'zingiz jo'natasiz) | `GET /v2/fbs/orders` (har bir holat bo'yicha) |
| FBS buyurtma bekor qilindi yoki qaytarildi | Yozuv bekor qilinadi — tovar omborga qaytadi | o'sha |
| Qaytarish nakladnoyi yakunlandi (tovar sizga topshirildi) | **Qaytdi**: omborim +, Uzum − | `GET /v1/return` |
| Katalog: SKU, artikul, Uzumdagi qoldiq | Avtomatik import va "Uzum bilan farq" | `GET /v1/product/shop/{shopId}` |

Uzumdagi har bir hujjat qatori takrorlanmas kalit bilan saqlanadi, shuning uchun qayta yangilashda ikki marta yozilmaydi. Sotuv kaliti "buyurtma + SKU kodi": FBS buyurtma sotuvlar ro'yxatida ham ko'rinsa, bir marta — omborimdan — hisoblanadi. Avtomatik yozuvlar bazada **Uzum** belgisi va hujjat raqami bilan saqlanadi.

### Bitta "Omborim"

Avval sinab ko'rilgan "bir nechta ombor" olib tashlandi: Uzumga jo'natilganda yoki FBS sotilganda qaysi ombordan ayirish kerakligi noma'lum edi. Bazadagi eski ustunlar (`warehouse_id`, `to_warehouse_id`) va eski "ko'chirish" yozuvlari o'chirilmagan — tarixda "(eski)" belgisi bilan ko'rinadi, qoldiqqa ta'sir qilmaydi.

### Excel: eksport va import

Ombor → **Excel**: barcha SKU'lar (do'kon, mahsulot, SKU, artikul, shtrix-kod, omborimda, Uzumga yo'lda, Uzumda sotuvda, tannarx, narx, foyda, qoldiq qiymati, 30 kunlik sotuv, ID) `.xlsx` faylga. Shu faylda Tannarx, Narx yoki Omborimda ustunini o'zgartirib qayta yuklasa — oldindan ko'rsatiladi, keyin yoziladi (son — "sanab tuzatish" sifatida, bekor qilish mumkin). SKU ID, artikul yoki shtrix-kod bo'yicha taniladi; .xlsx va .csv o'qiladi (eski .xls — yo'q). Kutubxonasiz: `web/src/xlsx.ts`.

### To'lovlar kalendari

`/tolovlar` — Uzum sotuv pulini qaysi kuni va taxminan qancha o'tkazadi. Hisob: `domain/payouts.ts`, API: `GET/PUT /api/reports/payouts`. Asosi — xaridor tovarni olgan kun (`uzum_events.issued_on`, oddiy yangilashda o'zi to'ladi), Uzumga qo'shimcha so'rov ketmaydi. Jadval (har kuni, har hafta, 2 haftada, har oy) yechish haqidan aniqlanadi yoki sotuvchi tanlaydi. Haftalik jadvalda o'tgan to'lov yechish haqidan aniq chiqadi (haq — summaning 1%), keyingilari taxminiy: sotuv − oxirgi to'lovdan beri yozilgan saqlash, reklama va boshqa haqlar − yechish haqi.

### Birinchi ochilish tezligi

`web/index.html` dagi skript dastur yuklanishini kutmay `GET /api/boot?p=…` bilan birinchi ekran ma'lumotini bitta so'rovda oladi (faqat `BOOT` ro'yxatidagi o'qishlar, har biri o'z ruxsat tekshiruvidan o'tadi), `web/src/boot.ts` javobni egasiga beradi. Sahifalar alohida fayllarda (`web/src/pages.ts`), dastur va shriftlar oldindan so'raladi (`vite.config.ts`). Service worker saqlangan qobiqni darrov ochadi, orqada yangisini oladi va versiya o'zgargan bo'lsa sahifani bir marta yangilaydi.

### Moliya va Tovarlar tahlili

`/moliya` va `/tahlil` (eski `/hisobotlar` shu yerga o'tadi) — istalgan muddatdagi foyda va sotuv: 7/30 kun, oy, 3 oy, yil, hammasi yoki ikki sana orasi. Hisob: `domain/report.ts`, `domain/money.ts`, `domain/goods.ts`, API: `GET /api/reports/sales?to=YYYY-MM-DD[&from=YYYY-MM-DD][&all=1]` (`from` berilmasa — birinchi sotuvdan). Slotbox ulanishidan oldingi sotuv va xarajatlar ham Uzumdan yig'iladi (`integrations/uzum/past.ts`): oddiy yangilashda va sahifa ochilganda o'zi (`POST /api/reports/collect`). Ular faqat hisobot, komissiya va prognoz uchun — qoldiq va harakatlarga tegmaydi.

**Foyda** (`domain/profit.ts`): sotuv − tovar tannarxi − Uzum komissiyasi − logistika − saqlash − reklama − boshqa Uzum xizmatlari − soliq. Komissiya va logistika har bir sotuvdan (`/v1/finance/orders`: `commission`, `logisticDeliveryFee`), qolgan xarajatlar `/v1/finance/expenses`dan (`uzum_expenses` jadvali, summa = `paymentPrice × amount`). U yerdagi `logistics-volume` yozuvlari olinmaydi — bu o'sha logistika haqining o'zi. Tannarxi yo'q SKU qo'shilmaydi va soni aytiladi; xarajatlar hali yig'ilmagan bo'lsa, 0 emas, "yig'ilmoqda" deyiladi. Do'konga bo'linmagan xarajat (pul yechib olish haqi) faqat "Barcha do'konlar"da ayiriladi. Tannarx — sotilgan kundagisi: tannarx o'zgarganda eskisi `costs.<do'kon>` sozlamasida sanasi bilan saqlanadi (`costAt`, `nextCostHistory`). `costForAll` bilan saqlansa, oldingi sotuvlar ham yangi tannarxda hisoblanadi. Bu imkoniyatdan oldingi o'zgarishlar saqlanmagan.

- **Sotildi** — buyurtma sanasi bo'yicha sof son; qoldiqqa yozilmagan (kutayotgan) sotuvlar ham kiradi. Sotuvchi o'zi bekor qilgan yozuv kirmaydi, qo'lda kiritilgan "Sotildi" kiradi (summasi yo'q).
- **So'm** — `sellPrice × amount`. "Sizga" — `sellerProfit`: komissiya va logistikadan keyin, tannarx ayirilmagan.
- **Qaytarishlar foizi** — xaridorga berilgan (`dateIssued` bor) donalardan nechtasi qaytgani. Olishdan oldin bekor qilingan buyurtma qaytarish emas.
- **Qaytish sabablari** — `returnCause` (`uzum_events.return_causes`, JSON). Oldin yig'ilgan sotuvlar yangilanishlarda bir marta qayta o'qiladi (`PAST_VERSION`, `HISTORY_VERSION`); qoldiqqa tegmaydi.
- **Solishtirish** (`previousPeriod`) — oy boshidan boshlangan davr oldingi oy(lar)ning shu kunlari bilan, yil o'tgan yil bilan, boshqasi oldingi xuddi shuncha kun bilan. Oldingi davr ma'lumoti to'liq bo'lmasa, solishtirilmaydi.
- Bu ma'lumotlar `uzum_events` ning yangi ustunlarida; eski sotuvlarga keyingi yangilashlarda o'zi to'ldiriladi (`history` bosqichi). To'lguncha sahifa "hali yig'ilmagan" deydi.
- Kunlar Toshkent vaqti bilan (Netlify'da ham).

### Yo'qolgan tovarlar

`/yoqolgan` — Uzumda izsiz yo'qolgan tovarlar, FBO va FBS alohida.

- **FBO** — qabul qilingan (hamma nakladnoylar) − sotilgan (Uzumning o'z soni, yo'ldagilari ichida; FBS'siz) − sotuvchiga qaytgan − brak − hozir sotuvda.
- **FBS** — xaridor qaytargan − sotuvchiga berilgan (FBS qaytarish hujjatlari).
- Ikkalasida ham yaqinda qaytgan (45 kun) va shu mahsulotning boshqa SKU'siga yozilib ketgan dona yo'qolgan deb sanalmaydi.
- **Qachon yo'qolgan** — Uzum aytmaydi. Kunlik hujjat qoldig'idan har bir dona uchun "shu kundan oldin yo'qolgan bo'lishi mumkin emas" chegarasi chiqadi (`lostSince`), davr shu bo'yicha tanlanadi. Keyingi hisoblarda yangi yo'qolgani oldingi hisob kuniga bog'lanadi.
- **Summa** (`domain/lost.ts`) — Uzum qoidasi: haqiqiy narx − komissiya. Narx: oxirgi 30 kundagi o'rtacha sotuv narxi, bo'lmasa 90 kundagi, bo'lmasa oxirgi sotuv (hamma sotuv tarixidan), hech sotilmagan bo'lsa hozirgi narx. Da'vo kamida 500 000 so'm.
- **Hal bo'lgan da'volar** — Uzum API'da to'langan da'vo haqida yozuv yo'q, sotuvchi eski da'vo fayli yoki sana bilan ko'rsatadi; belgilangan dona qayta sanalmaydi.
- **Yig'ish** (`server/integrations/uzum/lost.ts`) — yangilashning oxirgi `lost` bosqichi, kuniga bir marta; vaqt tugasa, keyingi safar davom etadi. Natija va belgilar `settings`da (`uzum.lost.*`, `uzum.lostClaims.*`), yangi jadval yo'q, qoldiqqa tegmaydi.
- **Ariza** (`web/src/pages/lost/claimFile.ts`) — Uzum shabloni `web/public/davo-shabloni.docx` brauzerda to'ldiriladi. Rekvizitlar (`server/services/requisites.ts`) `user.requisites.*` da shifrlangan holda (AES-256-GCM, egasiga bog'langan).
- API: `GET /api/lost[?all=1]`, `POST /api/lost/scan`, `PUT /api/lost/claims`, `GET|PUT /api/settings/requisites`.

### Nakladnoyni saytda yaratish

Uzumning rasmiy API'sida nakladnoy yaratish va vaqt tanlash yo'q, shuning uchun buni Slotbox boti bajaradi: sotuvchi bot raqamini kabinetida xodim qilib qo'shadi, parol so'ralmaydi. Sayt botga imzolangan so'rov yuboradi (`server/integrations/slotbox/bot.ts`), qoidalar `server/services/supply.ts` da. Sayt faqat foydalanuvchining o'z API kaliti ochadigan do'konlarga ruxsat beradi. Javob kechiksa, o'sha `requestId` qayta yuboriladi, ikkinchi nakladnoy yaratilmaydi. Yaratilgan nakladnoy darrov hisobga yoziladi. Nakleyka va narx rasmiy API orqali.

### Balans

Slotbox balansi botda turadi, sayt uni faqat ko'rsatadi (`GET /api/balance`, faqat egasiga). "To'ldirish" `t.me/<bot>?start=balans` ni ochadi, bot shu yerdan summa tanlash oynasini chiqaradi.

### Sharhlar

`/sharhlar` — botdagi avtojavob xizmatining o'zi (`server/services/reviews.ts` → bot): sozlama, oylik narx va balans bitta. Pul faqat foydalanuvchi ekranda ko'rgan summa bo'lsa yechiladi. Uzum javob yozishni faqat «Menejer» rolidagi xodimga ochadi. Yoqish va o'chirish faqat egasida.

"Xulosa" bo'limi oxirgi 200 tagacha sharhdan (`reviews_recent`, botda 30 daqiqa keshlanadi) brauzerda hisoblanadi: `domain/voice.ts`. Mavzular kalit so'zlar bilan topiladi (o'zbekcha lotin va kirill, ruscha), yangi so'z qo'shilsa `voice.test.ts` ga ham misol qo'shing.

### Aksiyalar

`/aksiyalar` — aksiya tugagach tovarlarni keyingisiga bot o'tkazadi (`timeslot_bot/monitor/promos.py`, har soatda). Faqat yoqilgan do'konda, faqat aksiyada bo'lgan tovarlar, har SKU oldingi aksiyadagi narxi bilan. Uzum bundan arzon narx so'rasa yoki eski narx noma'lum bo'lsa, tovar o'tkazilmaydi va sababi ko'rsatiladi (`server/services/promos.ts`). Tovarni qo'shish, aksiyadagi narxini o'zgartirish va olib tashlash ham shu sahifada: sayt bot orqali Uzumga yuboradi (`promo_sale`, `promo_skus`, `promo_put`, `promo_out`), narx chegarasini bot yuborishdan oldin Uzumdan qayta tekshiradi. Saytning o'z bazasida yangi jadval yo'q.

Avtomatik qo'shish qoidalari: nomi sanalarsiz bir xil va orasi 70 kundan kam bo'lgan aksiyalar takrorlanadigan hisoblanadi; bunday aksiyadagi tovar shu aksiyaning keyingi davrasini 7 kungacha kutadi, keyin har qanday mos aksiyaga o'tadi. Sotuvchi ikkita chegara qo'yadi (`PUT /api/promos/:shopId/limits`): bitta sotuvdan qoladigan foyda (boshida 0, ya'ni zarar bo'lmasin) va Uzumdagi qoldiq (boshida 1 dona). Buning uchun sayt tannarx, komissiya, logistika, soliq va qoldiqni botga yuboradi (`promo_guards`: yoqilganda, chegara o'zgarganda va yangilashdan keyin 3 soatda bir marta). Tannarxi noma'lum bo'lsa, foyda, 12 soatdan eski bo'lsa, qoldiq tekshirilmaydi. Har bir qo'shish, rad va sotuvchining o'zgarishi "Tarix"da.

### Tillar

Kodda matn o'zbekcha yoziladi: tr`${n} dona sotildi` (`domain/i18n.ts`). Kirillchasi avtomatik o'giriladi (`domain/cyrillic.ts`), ruschasi — `domain/ru.ts` lug'atida, kalit o'zbekcha matnning o'zi: `"{0} dona sotildi": "Продано {0} шт."`. Yangi matn qo'shilib, tarjimasi yozilmasa, `i18n.test.ts` yiqiladi.

Til brauzerda (`ombor.lang`) saqlanadi, almashtirilganda sahifa qayta ochiladi. Server doim o'zbekcha javob beradi, xatolarni brauzer o'giradi (`translate`). Telegram hisoboti uchun til sozlamalarda ham turadi.

### Taklif qoldirish va Bog'lanish

`/taklif-qoldirish` xabarini bot adminlariga yuboradi, javobi botdan keladi. `/boglanish` kontaktlari ham botda turadi: bot admini saytga o'z Telegrami bilan kirib, sahifaning o'zida kiritadi (`server/services/desk.ts`).

### Ta'minlashlar va Taymslotlar

`/taymslotlar` — vaqti yo'q nakladnoylar: taymsloti qidirilayotgani va vaqti tanlanmagani.

`/taminot` — oxirgi 30 kunlik sotuv bo'yicha Uzumga nima va nechta jo'natishni aytadi. Uzumdagi sonlar Uzumning o'zidan olinadi (sotuvda + qabul qilinmagan nakladnoylar). Omborimda qoldiq kiritilgan bo'lsa, tavsiya undan oshmaydi; kiritilmagan (0) bo'lsa, kerakli son baribir ko'rsatiladi. Jo'natiladigan son bo'sh turadi, tavsiya bosilganda yoziladi (Telegram xabaridan kelganda oldindan yozilgan bo'ladi). Yozilgan son shu kunga va nakladnoy yaratilgunga qadar amal qiladi. Tavsiya yonidagi "?" hisobni tushuntiradi. Omborimdagi, Uzumdagi va yo'ldagi son bitta qatorda turadi; hammasi `/api/products` dan keladi. Yo'l kuni sozlanmaydi: sahifada ham, Telegram xabarida ham `DEFAULT_PLAN.lead` (5 kun). Shtrix-kod skaneri ishlaydi (`web/src/pages/plan/useBarcode.ts`).

**Nakladnoy fayli** (`web/src/pages/plan/invoice.ts`): Uzum kabinetidagi «Ta'minlashlar» → «fayldan» uchun .xlsx, Uzum shabloni tuzilishida: birinchi varaq «Инструкция», ikkinchisi «Товары на отправку» — `Штрихкод товара*`, `Себестоимость (сум)*`, `Количество (шт)*`. Har do'konga alohida fayl. Tannarxi yo'q SKU'niki oynaning o'zida so'raladi. Uzum shablonni o'zgartirsa, shu faylni yangilash kerak.

### Narx, tannarx va foyda

Tannarx "Haqiqiy tannarx" sahifasida (`/narx`) kiritiladi (yoki "Omborga qo'shish"da). Sotuv narxi — Uzumdagisi; qo'lda kiritilgani faqat Uzumda narxi yo'q SKU'da ishlatiladi. Bir donadan foyda = narx − komissiya − logistika − soliq − tannarx; "Narxni sinash" bosilsa, qatorma-qator ko'rinadi va boshqa narxni sinab ko'rish mumkin (saqlanmaydi). Komissiya va logistika — SKU'ning oxirgi 30 kunlik haqiqiy sotuvlari o'rtachasi; sotuv bo'lmasa oldingi sotuvdan yoki shu mahsulotning boshqa SKU'laridan, u ham bo'lmasa "noma'lum" (taxmin qilinmaydi). Soliq foizi har bir foydalanuvchidan bir marta so'raladi (`GET/PUT /api/settings/tax`).

### Qanday taniydi

Har yangilashda Uzum katalogi tekshiriladi: ilovadagi SKU artikuli Uzumdagi SKU artikuli (yoki sotuvchi kodi) bilan bir xil bo'lsa, ular bog'lanadi (katta-kichik harf farq qilmaydi). Ilovada yo'q SKU'lar **o'zi qo'shiladi** — yangi kartochka ochiladi yoki Uzumda o'sha kartochkaga yangi rang/o'lcham qo'shilgan bo'lsa, mavjud kartochkaga qo'shiladi. Qo'lda bog'lash yoki import qilish kerak emas. Yangi SKU'ni kutib turgan yozuvlar o'zi qo'llanadi.

### Qoldiq qoidalari saqlanadi

Uzumdan kelgan yozuv qoldiqni manfiy qiladigan bo'lsa (masalan, tovar omborga kiritilmagan), u yozilmay kutib turadi. Tovar kiritilsa, o'zi yoziladi. Avtomatik yozuvni qo'lda bekor qilsangiz, Uzumdan qayta yozilmaydi.

### Sanab qo'yilgan son — ikki marta hisoblanmaydi

Sanab qo'yilgan son (boshlang'ich qoldiq, Uzumdan import, sanab tuzatish, Uzum bilan tenglashtirish) o'zidan oldingi hamma narsani o'z ichiga oladi. Shuning uchun Uzum hodisasi qoldiqqa **yozilmaydi**, agar u:
- SKU ilovada kuzatila boshlagan kundan (birinchi sanash yoki SKU paydo bo'lgan kun) oldin bo'lgan bo'lsa;
- Uzum omboridan sotuv (FBO) bo'lib, Uzumdagi oxirgi sanash/tasdiqdan oldin bo'lsa;
- boshqa hodisa (FBS sotuv, Uzumga jo'natish, qaytarish) bo'lib, omborimdagi oxirgi sanashdan oldin bo'lsa.

Shu kunning o'zidagi hodisa yoziladi (son kun davomida o'zgaradi). Yozilmagan sotuvlar qoldiqqa ta'sir qilmaydi, lekin sotuv tarixida (prognoz, Ta'minlashlar) hisobga olinadi. Qoida: `domain/uzum.ts` → `includedInCount`.

### Uzum bilan tenglashtirish

Har yangilash oxirida Uzumdagi son (`quantityActive` — Uzum omborida sotuvga tayyor) qaytadan olinadi va ilovadagi "Uzumda sotuvda" bilan solishtiriladi:
- teng — SKU shu kunga tasdiqlangan deb belgilanadi;
- farq **ketma-ket ikki yangilashda** saqlansa — tarixda ko'rinadigan **"Uzum bilan tenglashtirish"** yozuvi qo'shiladi (izohida: Uzumda nechta, ilovada nechta edi). Bir martalik farq tuzatilmaydi: sotuv Uzum hisobotiga kechikib tushishi mumkin.

Farq odatda Uzum tovarning bir qismini qabul qilmaganda (brak, yetishmovchilik) yoki Uzum tomonidagi hisobdan chiqarishlarda bo'ladi — bular API'dagi hujjatlarda ko'rinmaydi.

### Qaysi sanadan

Birinchi ulanishda shu kundan boshlab hisoblanadi. Sanani "Uzum" sahifasida o'zgartirish mumkin; orqaga surilsa ham, SKU kuzatila boshlagandan oldingi hujjatlar qoldiqqa ikki marta tushmaydi (yuqoridagi qoida).

### Haqiqiy Uzum ma'lumotlari bilan tekshirilgan

- Sotuvchi kabinetda ko'radigan to'liq SKU kodi (`DINAMUZ-JORDAN-БЕЖЕВ-L`) API'da `skuFullTitle` maydonida keladi. `skuTitle` maydonida faqat qisqa qismi (`БЕЖЕВ-L`) bo'ladi. `article` va `sellerItemCode` maydonlari bo'sh keladi. Shu sababli ilovadagi artikulni **Uzumdagi to'liq SKU kodi bilan bir xil** yozing.
- Nakladnoy tarkibidagi SKU `id` maydoni katalogdagi `skuId` bilan bir xil (100 qatordan 100 tasi mos).
- Nakladnoy sanasi `dd.MM.yyyy` formatida keladi. Qaytarish sanalari millisekundda keladi.
- Nakladnoy holatlari: `CREATED`, `ACCEPTED`. Qaytarish holati: `COMPLETED`.
- Xususiyatlar nomsiz keladi ("L, Sargʻish") — importda nomi qiymatdan taxmin qilinadi: o'lcham (S, M, L, XL, 42...), hajm (0.5l, 200ml...), qolgani — rang.
- FBS buyurtmalarini `/v2/fbs/orders` faqat holat (`status`) bilan qaytaradi — har bir holat alohida so'raladi.
- Uzum tez so'rovlarni cheklaydi (429) — mijoz so'rovlar orasida pauza qiladi va kutib qayta urinadi.
- Sotuvlar ro'yxati bir sahifada eng ko'pi 50 qator beradi.

Hali taxmin bo'lib qolgan qoidalar (o'zgartirish kerak bo'lsa, faqat `server/integrations/uzum/mapping.ts` o'zgaradi):
- Bekor qilingan nakladnoy holatida `CANCEL` so'zi bor.
- Omborimdan nakladnoy **yaratilganda** ayiriladi (`quantityToStock`), ya'ni tovar ombordan chiqib ketgan deb hisoblanadi.
- FBS buyurtma **yaratilganda** omborimdan ayiriladi (tovar sizga band). `CANCELED` yoki `RETURNED` bo'lsa — qaytadi.
- FBS turidagi qaytarish nakladnoylari alohida hisoblanmaydi (FBS buyurtmaning o'zida hisobga olinadi).

## Keyinchalik qo'shiladiganlar

Hali yo'q: shtrix-kod skaneri, Telegram botda ombor bo'limlari (hozir bot faqat kirishni tasdiqlaydi), omborimdagi qoldiqni Uzumdagi FBS qoldig'iga avtomatik yuborish (`POST /v2/fbs/sku/stocks`). Ular uchun joy tayyor:

- Yangi harakat turi (masalan, "yo'lda") — `domain/types.ts` dagi `MovementType` va `domain/stock.ts` dagi `movementEffect` ga qo'shiladi; qolgan hisob-kitob o'zi ishlaydi.
- Telegram bot — `InventoryService` ni chaqiradigan yangi kirish nuqtasi (`server/http` yonida), biznes qoidalari takrorlanmaydi.
- Boshqa marketpleys — `server/integrations/` ichida Uzumga o'xshash mijoz va `mapping`; hodisa va qoidalar mexanizmi umumiy.
- Hisobotlar — `listMovements` natijasidan sof funksiyalar bilan hisoblanadi.
