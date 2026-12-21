// Foydalanuvchining omborlari. Ro'yxat sozlamalar jadvalida saqlanadi (`warehouses:<userId>`) — bazaga yangi jadval kerak emas.
// Asosiy ombor ("main") doim bor: ombori ko'rsatilmagan barcha eski yozuvlar shu omborda hisoblanadi.
import { randomUUID } from 'node:crypto';
import { MAIN_WAREHOUSE_ID, type Warehouse } from '../../domain/index.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';

export const MAIN_WAREHOUSE_NAME = 'Asosiy ombor';
export const MAX_WAREHOUSES = 20;
const key = (userId: string) => `warehouses:${userId}`;

function parseName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!name) throw new AppError(400, 'NAME_REQUIRED', 'Ombor nomini yozing.');
  if (name.length > 40) throw new AppError(400, 'TOO_LONG', 'Ombor nomi 40 belgidan qisqa bo\'lsin.');
  return name;
}

export async function listWarehouses(repo: Repository, userId: string): Promise<Warehouse[]> {
  let saved: Warehouse[] = [];
  try {
    const raw = await repo.getSetting(key(userId));
    if (raw) saved = (JSON.parse(raw) as Warehouse[]).filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string');
  } catch {
    saved = [];
  }
  const main = saved.find((w) => w.id === MAIN_WAREHOUSE_ID);
  return [
    { id: MAIN_WAREHOUSE_ID, name: main?.name ?? MAIN_WAREHOUSE_NAME, archived: false },
    ...saved.filter((w) => w.id !== MAIN_WAREHOUSE_ID).map((w) => ({ id: w.id, name: w.name, archived: w.archived === true })),
  ];
}

async function save(repo: Repository, userId: string, list: Warehouse[]): Promise<void> {
  await repo.setSetting(key(userId), JSON.stringify(list));
}

function assertUniqueName(list: Warehouse[], name: string, exceptId?: string) {
  if (list.some((w) => w.id !== exceptId && !w.archived && w.name.toLowerCase() === name.toLowerCase())) {
    throw new AppError(409, 'DUPLICATE_WAREHOUSE', `«${name}» nomli ombor allaqachon bor.`);
  }
}

export async function createWarehouse(repo: Repository, userId: string, input: { name?: unknown }): Promise<Warehouse> {
  const name = parseName(input.name);
  return repo.transaction(async (tx) => {
    const list = await listWarehouses(tx, userId);
    assertUniqueName(list, name);
    if (list.filter((w) => !w.archived).length >= MAX_WAREHOUSES) {
      throw new AppError(409, 'TOO_MANY_WAREHOUSES', `Ko'pi bilan ${MAX_WAREHOUSES} ta ombor ochish mumkin.`);
    }
    const warehouse: Warehouse = { id: randomUUID().replace(/-/g, '').slice(0, 16), name, archived: false };
    await save(tx, userId, [...list, warehouse]);
    return warehouse;
  });
}

/**
 * Nomini o'zgartirish yoki arxivlash. Arxivlash — faqat bo'sh omborni (`stockOf` — ombordagi jami dona).
 * Asosiy omborni arxivlab bo'lmaydi.
 */
export async function updateWarehouse(
  repo: Repository,
  userId: string,
  id: string,
  input: { name?: unknown; archived?: unknown },
  stockOf: (id: string) => Promise<number>,
): Promise<Warehouse> {
  const list = await listWarehouses(repo, userId);
  const current = list.find((w) => w.id === id);
  if (!current) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Ombor topilmadi.');
  const next: Warehouse = { ...current };
  if (input.name !== undefined) {
    next.name = parseName(input.name);
    assertUniqueName(list, next.name, id);
  }
  if (input.archived !== undefined) {
    const archived = input.archived === true;
    if (archived && id === MAIN_WAREHOUSE_ID) throw new AppError(409, 'MAIN_WAREHOUSE', "Asosiy omborni o'chirib bo'lmaydi — nomini o'zgartirish mumkin.");
    if (archived && !current.archived) {
      const left = await stockOf(id);
      if (left !== 0) {
        throw new AppError(409, 'WAREHOUSE_NOT_EMPTY', `«${current.name}» omborida hali ${left} dona bor. Avval ularni boshqa omborga ko'chiring.`);
      }
    }
    if (!archived && current.archived) assertUniqueName(list, next.name, id);
    next.archived = archived;
  }
  await save(repo, userId, list.map((w) => (w.id === id ? next : w)));
  return next;
}
