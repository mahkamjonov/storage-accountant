// Uzum javoblarini ilova tushunchalariga aylantirish — sof funksiyalar (tarmoq va bazasiz, test qilish oson).
import { normalizeCode, todayIso, type Attribute, type SaleScheme, type SaleStats, type UzumEventDraft, type UzumExpense, type UzumSku } from '../../../domain/index.ts';
import type { RawExpense, RawFbsOrder, RawInvoice, RawInvoiceProduct, RawOrderItem, RawProductCard, RawReturn } from './client.ts';

/**
 * Uzum sanalari turlicha keladi: ms (son), ISO qator yoki "dd.MM.yyyy HH:mm".
 * Natija — O'zbekiston vaqti bo'yicha YYYY-MM-DD, tushunilmasa null.
 */
export function parseUzumDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' || /^\d{10,}$/.test(String(value))) {
    const d = new Date(Number(value));
    return Number.isNaN(d.getTime()) ? null : todayIso(d);
  }
  const s = String(value).trim();
  const ru = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (ru) {
    const [, dd, mm, yyyy] = ru;
    return `${yyyy}-${mm!.padStart(2, '0')}-${dd!.padStart(2, '0')}`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : todayIso(d);
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

function int(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

/** Narx (so'm): musbat son bo'lsa — butun so'm, aks holda null. */
function money(v: unknown): number | null {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n > 0 && n < 1e10 ? Math.round(n) : null;
}

/** Foiz: 0–100 oralig'ida bo'lsa. */
function percent(v: unknown): number | null {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
}

/** Bitta do'kon katalogi. `shopId` — Uzumdagi do'kon. */
export function mapCatalog(cards: RawProductCard[], shopId = 0, now = new Date().toISOString()): UzumSku[] {
  const result: UzumSku[] = [];
  const seen = new Set<number>();
  for (const card of cards) {
    // Kartochka arxivda bo'lsa, uning barcha SKU'lari ham arxivda deb hisoblanadi.
    const cardArchived = /ARCHIVED|DELETED/i.test(str(card.status?.value) ?? '');
    for (const sku of card.skuList ?? []) {
      if (typeof sku.skuId !== 'number' || seen.has(sku.skuId)) continue;
      seen.add(sku.skuId);
      result.push({
        skuId: sku.skuId,
        shopId,
        productId: card.productId,
        productTitle: str(card.title) ?? str(sku.productTitle) ?? '',
        // skuFullTitle — sotuvchi kabinetda ko'radigan to'liq kod ("DINAMUZ-JORDAN-БЕЖЕВ-L"),
        // skuTitle esa faqat qisqa qismi ("БЕЖЕВ-L"). Nakladnoy va sotuvlarda to'liq kod keladi.
        skuTitle: str(sku.skuFullTitle) ?? str(sku.skuTitle) ?? String(sku.skuId),
        article: str(sku.article),
        sellerSkuCode: str(sku.sellerItemCode),
        barcode: str(sku.barcode),
        characteristics: str(sku.characteristics),
        image: str(sku.previewImage) ?? str(card.previewImg),
        quantityActive: Math.max(0, int(sku.quantityActive)),
        price: money(sku.price),
        purchasePrice: money(sku.purchasePrice),
        commission: percent(sku.commission),
        archived: sku.archived === true || cardArchived,
        updatedAt: now,
      });
    }
  }
  return result;
}

/**
 * "Цвет: Бежевый, Размер одежды: L" → [{Цвет, Бежевый}, {Размер одежды, L}].
 * Formati tushunilmasa — bitta "Variant" xususiyati.
 */
export function parseCharacteristics(text: string | null | undefined): Attribute[] {
  const s = str(text);
  if (!s) return [];
  // Ikki raqam orasidagi vergul — kasr ("0,5l"), ajratuvchi emas.
  const parts = s.split(/\s*(?:(?<!\d),|,(?!\d)|[;·|])\s*/).filter(Boolean);
  // Uzum ko'pincha faqat qiymatlarni beradi: "L, Sargʻish" — nomini qiymat ko'rinishidan taxmin qilamiz.
  if (parts.every((p) => !p.includes(':'))) return nameBareValues(parts);
  const attrs: Attribute[] = [];
  for (const part of parts) {
    const i = part.indexOf(':');
    if (i <= 0) return [{ name: 'Variant', value: s }];
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!name || !value || attrs.some((a) => a.name.toLowerCase() === name.toLowerCase())) return [{ name: 'Variant', value: s }];
    attrs.push({ name, value });
  }
  return attrs;
}

const SIZE = /^(X{0,4}S|M|X{0,4}L|\d?X{1,4}L|\d{2,3}(-\d{2,3})?|\d{2,3}[x×]\d{2,3})$/i;
const MEASURE = /^\d+([.,]\d+)?\s*(l|ml|л|мл|kg|g|gr|кг|г|sm|cm|mm|m|см|мм|м|dona|шт)$/i;

/** "L, Sargʻish" → O'lcham: L, Rang: Sargʻish; "Yashil, 0.5l" → Rang: Yashil, Hajm: 0.5l. */
function nameBareValues(values: string[]): Attribute[] {
  const attrs: Attribute[] = [];
  const used = new Set<string>();
  const take = (name: string) => {
    let n = name;
    for (let k = 2; used.has(n); k++) n = `${name} ${k}`;
    used.add(n);
    return n;
  };
  for (const value of values) {
    const v = value.trim();
    if (SIZE.test(v)) attrs.push({ name: take("O'lcham"), value: v });
    else if (MEASURE.test(v)) attrs.push({ name: take('Hajm'), value: v });
    else if (!used.has('Rang') && !/^\d+$/.test(v)) attrs.push({ name: take('Rang'), value: v });
    else attrs.push({ name: take('Turi'), value: v });
  }
  // Tabiiy o'qilishi uchun: "Qora · L", "Yashil · 0.5l"
  const order = (name: string) => ['Rang', "O'lcham", 'Hajm'].findIndex((n) => name.startsWith(n)) >>> 0;
  return attrs.sort((x, y) => order(x.name) - order(y.name));
}

/** Uzum SKU'sini ilovadagi variant bilan solishtirish uchun mumkin bo'lgan artikullar. */
export function candidateCodes(sku: Pick<UzumSku, 'sellerSkuCode' | 'article' | 'skuTitle'>): string[] {
  return [sku.sellerSkuCode, sku.article, sku.skuTitle].filter((c): c is string => Boolean(c));
}

function isCancelled(status: string | null | undefined): boolean {
  return /CANCEL/i.test(status ?? '');
}

export function invoiceStatus(inv: RawInvoice): string {
  return str(inv.invoiceStatus?.value) ?? str(inv.status) ?? '';
}

/**
 * Nakladnoy hali Uzum tomonidan qabul qilinmaganmi (yaratilgan, yo'lda, qabul qilinmoqda)?
 * Shunday nakladnoydagi sonlar "Yetkazishda" hisoblanadi; qabul qilingach — "Uzumda".
 */
export function invoiceInTransit(inv: RawInvoice): boolean {
  const status = invoiceStatus(inv);
  if (isCancelled(status) || /REJECT/i.test(status)) return false;
  if (inv.dateAccepted || /^ACCEPTED|COMPLET|CLOSED|FINISH/i.test(status)) return false;
  return true;
}

/** Nakladnoydagi SKU'lar va sonlari: { skuId: son }. */
export function invoiceSkuQuantities(products: RawInvoiceProduct[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of products) {
    for (const s of p.skuForInvoiceDtoList ?? []) {
      const q = Math.max(0, int(s.quantityToStock));
      if (q > 0) out[String(s.id)] = (out[String(s.id)] ?? 0) + q;
    }
  }
  return out;
}

/** Nakladnoy tarkibidagi har bir SKU — "Uzumga jo'natdim". Omborimdan shu son chiqib ketgan. */
export function invoiceEvents(inv: RawInvoice, products: RawInvoiceProduct[]): UzumEventDraft[] {
  const date = parseUzumDate(inv.dateCreated) ?? todayIso();
  const label = `Nakladnoy №${inv.invoiceNumber ?? inv.id}`;
  const cancelled = isCancelled(invoiceStatus(inv));
  const events: UzumEventDraft[] = [];
  for (const p of products) {
    for (const s of p.skuForInvoiceDtoList ?? []) {
      events.push({
        externalRef: `invoice:${inv.id}:sku:${s.id}`,
        kind: 'to_uzum',
        uzumShopId: typeof inv.shopId === 'number' ? inv.shopId : null,
        location: null,
        uzumSkuId: s.id,
        skuTitle: str(s.skuTitle),
        sellerSkuCode: null,
        productTitle: str(p.productTitle),
        quantity: Math.max(0, int(s.quantityToStock)),
        date,
        label,
        cancelled,
      });
    }
  }
  return events;
}

/**
 * Qaytarish nakladnoyi (Uzum omboridan sotuvchiga) — "Qaytdi". Faqat yakunlangani (tovar sotuvchiga topshirilgan) hisoblanadi.
 * FBS qaytarishlari bu yerda o'tkaziladi — ular FBS buyurtmaning o'zida (qaytarilgan son ayirilib) hisobga olinadi.
 * Yakunlanmagan bo'lsa — null (hali hech narsa yozilmaydi).
 */
export function returnEvents(ret: RawReturn): UzumEventDraft[] | null {
  if (/FBS/i.test(ret.type ?? '')) return [];
  const status = str(ret.status) ?? '';
  const cancelled = isCancelled(status) || Boolean(ret.canceledDate);
  const completed = /COMPLET/i.test(status) || Boolean(ret.completedDate);
  if (!completed && !cancelled) return null;
  const date = parseUzumDate(ret.completedDate) ?? parseUzumDate(ret.dateCreated) ?? todayIso();
  const label = `Qaytarish №${ret.externalNumber ?? ret.id}${/DEFECT/i.test(ret.type ?? '') ? ' (brak)' : ''}`;
  return (ret.returnItems ?? []).map((item) => ({
    externalRef: `return:${ret.id}:item:${item.id}`,
    kind: 'returned' as const,
    uzumShopId: null, // javobda do'kon yo'q — SKU orqali aniqlanadi
    location: null,
    uzumSkuId: typeof item.skuId === 'number' ? item.skuId : null,
    skuTitle: str(item.skuTitle),
    sellerSkuCode: null,
    productTitle: str(item.productTitle),
    quantity: Math.max(0, int(item.amount)),
    date,
    label,
    cancelled,
  }));
}

/**
 * Sotuv qatorining aniq soni. `amount` — qaytganlarsiz keladi: to'liq qaytgan buyurtmada 0, "2 tadan 1 tasi qaytgan"da
 * qolgan son. Shuning uchun `amountReturns` qayta ayirilmaydi.
 */
function netAmount(o: RawOrderItem): number {
  return o.status === 'CANCELED' ? 0 : Math.max(0, int(o.amount) - int(o.cancelled));
}

/** Hisobot uchun: xaridorga berilgan, undan qaytgan son va summa. Faqat sotuvlar ro'yxatidagi qatorda bor. */
function saleStats(o: RawOrderItem): SaleStats {
  const net = netAmount(o);
  const issued = o.dateIssued !== null && o.dateIssued !== undefined && o.dateIssued !== '';
  const returned = issued ? Math.max(0, int(o.amountReturns)) : 0;
  const price = money(o.sellPrice);
  const profit = Number(o.sellerProfit);
  const revenue = net === 0 ? 0 : price === null ? null : price * net;
  const payout = net === 0 ? 0 : revenue === null || o.sellerProfit === null || o.sellerProfit === undefined || !Number.isFinite(profit) ? null : Math.round(profit);
  // Komissiya va yetkazish alohida faqat hisob to'g'ri chiqsa olinadi: summa − komissiya − yetkazish = sotuvchiga tegadigani.
  const commission = Math.round(Number(o.commission ?? NaN));
  const logistics = Math.round(Number(o.logisticDeliveryFee ?? NaN));
  const split = net === 0 ? { commission: 0, logistics: 0 } : revenue !== null && payout !== null && revenue - commission - logistics === payout ? { commission, logistics } : { commission: null, logistics: null };
  return {
    net,
    issued: issued ? net + returned : 0,
    returned,
    revenue,
    payout,
    ...split,
    ...(issued ? { issuedOn: parseUzumDate(o.dateIssued) } : {}),
    causes: returned > 0 ? { [str(o.returnCause)?.slice(0, 120) ?? '']: returned } : null,
  };
}

function sumCauses(a: SaleStats['causes'], b: SaleStats['causes']): SaleStats['causes'] {
  if (!a || !b) return a ?? b ?? null;
  const sum = { ...a };
  for (const [cause, n] of Object.entries(b)) sum[cause] = (sum[cause] ?? 0) + n;
  return sum;
}

function sumStats(a: SaleStats, b: SaleStats): SaleStats {
  const plus = (x: number | null, y: number | null) => (x === null || y === null ? null : x + y);
  return {
    net: a.net + b.net,
    issued: a.issued + b.issued,
    returned: a.returned + b.returned,
    revenue: plus(a.revenue, b.revenue),
    payout: plus(a.payout, b.payout),
    commission: plus(a.commission, b.commission),
    logistics: plus(a.logistics, b.logistics),
    causes: sumCauses(a.causes, b.causes),
    ...(a.issuedOn || b.issuedOn ? { issuedOn: [a.issuedOn ?? '', b.issuedOn ?? ''].sort()[1]! } : {}),
  };
}

/**
 * Sotuv hodisalari: bir buyurtmadagi bir SKU — bitta hodisa (kalit "order:<buyurtma>:<SKU kodi>").
 * Sotuvlar ro'yxati va FBS buyurtmalari bir xil kalit beradi — bitta buyurtma ikki marta yozilmaydi.
 * `location: 'own'` — FBS/DBS (omborimdan), aks holda FBO (Uzum omboridan).
 */
export function orderEvents(
  items: RawOrderItem[],
  opts: { location: 'own' | null; scheme?: SaleScheme; label: (orderId: number) => string; cancelled?: boolean; date?: string | null; shopId?: number; stats?: boolean },
): UzumEventDraft[] {
  const groups = new Map<string, UzumEventDraft>();
  for (const o of items) {
    const orderId = o.orderId ?? o.id;
    const code = str(o.sellerSkuCode) ?? str(o.skuTitle) ?? String(o.id);
    const ref = `order:${orderId}:${normalizeCode(code)}`;
    const net = netAmount(o);
    const sale = opts.stats ? saleStats(o) : undefined;
    const prev = groups.get(ref);
    if (prev) {
      prev.quantity += net;
      if (sale && prev.sale) prev.sale = sumStats(prev.sale, sale);
      continue;
    }
    groups.set(ref, {
      externalRef: ref,
      kind: 'sold',
      uzumShopId: typeof o.shopId === 'number' ? o.shopId : (opts.shopId ?? null),
      location: opts.location,
      ...(opts.scheme ? { scheme: opts.scheme } : {}),
      uzumSkuId: null,
      skuTitle: str(o.skuTitle),
      sellerSkuCode: str(o.sellerSkuCode),
      productTitle: str(o.productTitle),
      quantity: net,
      date: opts.date ?? parseUzumDate(o.date) ?? todayIso(),
      label: opts.label(orderId),
      cancelled: false,
      ...(sale ? { sale } : {}),
    });
  }
  return [...groups.values()].map((e) => ({ ...e, cancelled: opts.cancelled === true || e.quantity <= 0 }));
}

/** "Har hafta yechib olish xizmati uchun to'lov". Kunlik yoki shoshilinch yechish boshqa xizmat: u "haftalik" deb yozilmaydi. */
const WEEKLY_WITHDRAWAL = /hafta.*yechi|yechi.*hafta|еженедельн.*(вывод|выплат)|(вывод|выплат).*(еженедельн|раз в неделю)/i;

/**
 * Uzum xarajati. Buyurtmani yetkazish (va uning qaytarilishi) olinmaydi — o'sha pul sotuvning o'zida (`logisticDeliveryFee`)
 * hisoblangan, ikki marta ayirilmasin. Bekor qilingani 0 bilan saqlanadi (oldin yozilgan bo'lsa, tuzalishi uchun).
 * 2026-yil iyungacha yetkazish kodi boshqacha edi (`logistics-medium-01`, `logistics-small-03`…) — u ham 0 bilan saqlanadi.
 */
export function mapExpense(x: RawExpense): UzumExpense | null {
  const date = parseUzumDate(x.dateService) ?? parseUzumDate(x.dateCreated);
  const price = Number(x.paymentPrice);
  if (typeof x.id !== 'number' || !date || !Number.isFinite(price)) return null;
  if (/logistics-volume/i.test(x.code ?? '')) return null;
  const source = x.source ?? '';
  const name = x.name ?? '';
  const kind = /маркетинг|marketing|reklama/i.test(source)
    ? 'ads'
    : /склад|warehouse|ombor/i.test(source) && !/jarima|farqlar|штраф|расхожд/i.test(name)
      ? 'storage'
      : WEEKLY_WITHDRAWAL.test(name)
        ? 'withdrawal'
        : 'other';
  const sum = Math.round(price * (x.amount ?? 1));
  const delivery = /^(return-)?logistics-/i.test(x.code ?? '');
  const cancelled = delivery || x.status === 'CANCELED' || x.status === 'REFUNDED';
  return {
    id: x.id,
    sellerId: x.sellerId ?? 0,
    uzumShopId: x.shopId ? x.shopId : null,
    date,
    kind,
    amount: cancelled || sum === 0 ? 0 : x.type === 'INCOME' ? -sum : sum,
    name: name.trim().slice(0, 160),
  };
}

/** Sotuvlar ro'yxatidagi (FBO) qatorlar — "Sotildi", Uzum omboridan. */
export function financeOrderEvents(items: RawOrderItem[]): UzumEventDraft[] {
  return orderEvents(items, { location: null, stats: true, label: (id) => `Buyurtma №${id}` });
}

/** Sotuvlar ro'yxatidagi FBS qatorlar: qolgan son va summa shu yerdan, joyi — omborim. */
export function financeFbsEvents(items: RawOrderItem[]): UzumEventDraft[] {
  return orderEvents(items, { location: 'own', stats: true, label: (id) => `FBS buyurtma №${id}` });
}

/**
 * FBS/DBS buyurtma — "Sotildi (FBS)": tovar sotuvchining o'z omboridan jo'natiladi, buyurtma yaratilishi bilan ayiriladi.
 * Bekor qilingan yoki qaytarilgan buyurtma — yozuv bekor qilinadi (tovar omborga qaytadi). Bir qismi qaytgan bo'lsa,
 * qolgan soni sotuvlar ro'yxatida bo'ladi (sync.ts, "orders" bosqichi).
 * Qatorda buyurtma raqami yo'q (`id` — qatorniki), shuning uchun buyurtmaniki qo'yiladi: kalit sotuvlar ro'yxatidagi bilan bir xil chiqsin.
 */
export function fbsOrderEvents(order: RawFbsOrder): UzumEventDraft[] {
  const status = str(order.status) ?? '';
  return orderEvents((order.orderItems ?? []).map((o) => ({ ...o, orderId: order.id })), {
    location: 'own',
    scheme: /DBS/i.test(order.scheme ?? '') ? 'DBS' : 'FBS',
    label: (id) => `FBS buyurtma №${id}`,
    cancelled: status === 'CANCELED' || status === 'RETURNED',
    date: parseUzumDate(order.dateCreated),
    shopId: order.shopId,
  });
}

/** Bitta sotuv qatori (testlar uchun qulay). */
export function orderEvent(o: RawOrderItem): UzumEventDraft {
  return financeOrderEvents([o])[0]!;
}
