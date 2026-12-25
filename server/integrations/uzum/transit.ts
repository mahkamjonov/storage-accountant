// Yetkazishda: Uzum hali qabul qilmagan nakladnoylardagi sonlar. Sozlamalarda, har bir Uzum do'koni uchun alohida saqlanadi.
import { lockOf, type Repository } from '../../storage/repository.ts';

type OpenInvoices = Record<string, Record<string, number>>;

/** Eski umumiy yozuv: undagilar faqat o'qiladi va yopilgani sari kamayadi, yangisi do'konniki bo'yicha yoziladi. */
export const OPEN_INVOICES_KEY = 'uzum.openInvoices';
const shopKey = (uzumShopId: number) => `${OPEN_INVOICES_KEY}.${uzumShopId}`;

function parse(raw: string | undefined): OpenInvoices {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as OpenInvoices) : {};
  } catch {
    return {};
  }
}

/** Uzum hali qabul qilmagan nakladnoylar: { invoiceId: { skuId: son } }. */
export async function readOpenInvoices(repo: Pick<Repository, 'getSettings'>, uzumShopIds: number[]): Promise<OpenInvoices> {
  const stored = await repo.getSettings([OPEN_INVOICES_KEY, ...uzumShopIds.map(shopKey)]);
  return Object.assign(parse(stored.get(OPEN_INVOICES_KEY)), ...uzumShopIds.map((id) => parse(stored.get(shopKey(id))))) as OpenInvoices;
}

/** Bitta nakladnoyni yangilaydi. `skus` null — yopildi (qabul qilindi yoki bekor bo'ldi). */
export async function saveOpenInvoice(repo: Repository, uzumShopId: number, invoiceId: number, skus: Record<string, number> | null): Promise<void> {
  const id = String(invoiceId);
  const open = skus && Object.keys(skus).length > 0 ? skus : null;
  const inLegacy = id in parse((await repo.getSettings([OPEN_INVOICES_KEY])).get(OPEN_INVOICES_KEY));
  await repo.transaction(async (tx) => {
    const stored = await tx.getSettings([OPEN_INVOICES_KEY, shopKey(uzumShopId)]);
    const mine = parse(stored.get(shopKey(uzumShopId)));
    if (open || id in mine) {
      if (open) mine[id] = open;
      else delete mine[id];
      await tx.setSetting(shopKey(uzumShopId), JSON.stringify(mine));
    }
    if (!inLegacy) return;
    const legacy = parse(stored.get(OPEN_INVOICES_KEY));
    delete legacy[id];
    await tx.setSetting(OPEN_INVOICES_KEY, JSON.stringify(legacy));
  }, inLegacy ? undefined : lockOf.uzumShop(uzumShopId));
}

/** Har bir Uzum SKU'si bo'yicha "Yetkazishda" yig'indisi. */
export async function transitBySku(repo: Pick<Repository, 'getSettings'>, uzumShopIds: number[]): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  for (const skus of Object.values(await readOpenInvoices(repo, uzumShopIds))) {
    for (const [skuId, qty] of Object.entries(skus)) {
      const n = Number(qty);
      if (Number.isFinite(n) && n > 0) result.set(Number(skuId), (result.get(Number(skuId)) ?? 0) + n);
    }
  }
  return result;
}
