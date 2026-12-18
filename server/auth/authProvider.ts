// Avtorizatsiya: sessiyadagi id bo'yicha foydalanuvchi. Foydalanuvchilar Telegram orqali kiradi (server/auth/telegramLogin.ts).
import type { AppUser, Repository } from '../storage/repository.ts';

/** Brauzerga beriladigan foydalanuvchi ma'lumoti. */
export interface User {
  id: string;
  telegramId: number;
  displayName: string;
  username: string | null;
  language: 'uz' | 'ru';
}

export interface AuthProvider {
  /** Sessiyadagi id bo'yicha foydalanuvchini qaytaradi (topilmasa — null). */
  getUser(id: string): Promise<User | null>;
}

export function toPublicUser(u: AppUser): User {
  const displayName = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || (u.username ? `@${u.username}` : 'Sotuvchi');
  return { id: u.id, telegramId: u.telegramId, displayName, username: u.username, language: u.language };
}

/** Foydalanuvchilar bazada (users jadvali). */
export class RepositoryAuthProvider implements AuthProvider {
  constructor(private readonly repo: Repository) {}

  async getUser(id: string): Promise<User | null> {
    const u = await this.repo.getUser(id);
    return u ? toPublicUser(u) : null;
  }
}
