// Sotuvchining ariza rekvizitlari: bazada shifrlangan (SecretBox) va egasiga bog'langan holda saqlanadi.
import { cleanRequisites, requisiteErrors, type Requisites } from '../../domain/index.ts';
import type { SecretBox } from '../auth/secretBox.ts';
import type { Repository } from '../storage/repository.ts';
import { AppError } from './inventory.ts';

const keyOf = (userId: string) => `user.requisites.${userId}`;
const contextOf = (userId: string) => `requisites:${userId}`;

export class RequisitesService {
  constructor(
    private readonly repo: Pick<Repository, 'getSetting' | 'setSetting'>,
    private readonly box: SecretBox,
  ) {}

  async get(userId: string): Promise<Requisites | null> {
    const sealed = await this.repo.getSetting(keyOf(userId));
    if (!sealed) return null;
    try {
      return JSON.parse(this.box.open(sealed, contextOf(userId))) as Requisites;
    } catch {
      // Shifrlash kaliti almashgan bo'lsa — qaytadan kiritiladi.
      return null;
    }
  }

  /** null — o'chirish. */
  async set(userId: string, input: unknown): Promise<Requisites | null> {
    if (input === null) {
      await this.repo.setSetting(keyOf(userId), null);
      return null;
    }
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const text = (k: keyof Requisites) => (typeof raw[k] === 'string' ? (raw[k] as string).slice(0, 400) : '');
    const value: Requisites = { fullName: text('fullName'), company: text('company'), tin: text('tin'), account: text('account'), mfo: text('mfo') };
    const error = Object.values(requisiteErrors(value))[0];
    if (error) throw new AppError(400, 'INVALID_REQUISITES', `${error}.`);
    const clean = cleanRequisites(value);
    await this.repo.setSetting(keyOf(userId), this.box.seal(JSON.stringify(clean), contextOf(userId)));
    return clean;
  }
}
