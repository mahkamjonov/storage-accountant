// Xodimlar: egasi taklif havolasini beradi, odam o'z Telegrami bilan kirib qabul qiladi. Shundan keyin u egasining hisobida,
// faqat ochilgan do'kon va bo'limlarda ishlaydi. Havola bir martalik, bazada faqat xeshi saqlanadi.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { INVITE_DAYS, MAX_STAFF, STAFF_SECTIONS, type Shop, type StaffInvite, type StaffMember, type StaffSection, type WorkAccount } from '../../domain/index.ts';
import { toPublicUser } from '../auth/authProvider.ts';
import { lockOf, type Repository, type StoredStaff } from '../storage/repository.ts';
import { AppError } from './inventory.ts';
import { readLimits } from './tariff.ts';

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const hash = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');
const gone = () => new AppError(404, 'INVITE_GONE', "Havola eskirgan yoki ishlatilgan. Do'kon egasidan yangisini so'rang.");

/** So'rov kimning hisobida bajariladi. `sections` null — egasining o'zi. */
export interface Account {
  ownerId: string;
  sections: StaffSection[] | null;
  shopIds: string[] | null;
}

export class StaffService {
  constructor(
    private readonly repo: Repository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** `wanted` — brauzer tanlagan hisob. Berilmasa: o'zining do'koni bo'lsa o'ziniki, bo'lmasa u xodim bo'lgan hisob. */
  async account(userId: string, wanted: string | undefined): Promise<Account> {
    const own: Account = { ownerId: userId, sections: null, shopIds: null };
    if (wanted === userId) return own;
    const jobs = await this.repo.listStaffOf(userId);
    const as = (s: StoredStaff): Account => ({ ownerId: s.ownerId, sections: s.sections, shopIds: s.shopIds });
    if (wanted) {
      const job = jobs.find((s) => s.ownerId === wanted);
      // Jimgina o'z hisobiga o'tkazilmaydi: odam boshqa hisobga yozayotganini bilmay qolardi.
      if (!job) throw new AppError(403, 'ACCOUNT_LOST', "Bu do'konga ruxsatingiz olib tashlangan.");
      if (await this.paused(job)) throw new AppError(403, 'STAFF_PAUSED', "Do'kon egasining obunasida bu xodim uchun joy qolmagan. Egasiga ayting.");
      return as(job);
    }
    if (!jobs.length || (await this.hasOwn(userId))) return own;
    for (const job of jobs) if (!(await this.paused(job))) return as(job);
    return own;
  }

  /** Egasining obunasi kichraygan: birinchi qo'shilganlar ishlayveradi, qolganlari kutadi (ro'yxatdan o'chmaydi). */
  private async paused(job: StoredStaff): Promise<boolean> {
    const { staff } = await readLimits(this.repo, job.ownerId);
    if (staff === null) return false;
    const all = (await this.repo.listStaff(job.ownerId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return all.findIndex((s) => s.id === job.id) >= staff;
  }

  private async hasOwn(userId: string): Promise<boolean> {
    const shops = await this.repo.listShops({ userId });
    if (shops.some((s) => s.uzumShopId !== null) || (await this.repo.getUzumKey(userId))) return true;
    for (const s of shops) if ((await this.repo.listProducts({ shopId: s.id })).length) return true;
    return false;
  }

  /** Hisoblar ro'yxati; xodim bo'lmagan odamda bo'sh (tanlaydigan narsa yo'q). */
  async accounts(userId: string): Promise<WorkAccount[]> {
    const jobs = await this.repo.listStaffOf(userId);
    if (!jobs.length) return [];
    const names = await Promise.all(jobs.map((s) => this.nameOf(s.ownerId)));
    return [{ id: userId, name: "O'z hisobim", mine: true }, ...jobs.map((s, i) => ({ id: s.ownerId, name: names[i]!, mine: false }))];
  }

  private async nameOf(userId: string): Promise<string> {
    const u = await this.repo.getUser(userId);
    return u ? toPublicUser(u).displayName : 'Sotuvchi';
  }

  // ---------- Egasi ----------

  async list(ownerId: string): Promise<StaffMember[]> {
    return Promise.all((await this.repo.listStaff(ownerId)).map((s) => this.toMember(s)));
  }

  private async toMember(s: StoredStaff): Promise<StaffMember> {
    const u = s.userId ? await this.repo.getUser(s.userId) : null;
    return { id: s.id, name: s.name, sections: s.sections, shopIds: s.shopIds, person: u && { name: toPublicUser(u).displayName, username: u.username }, inviteUntil: s.userId ? null : s.inviteUntil };
  }

  async create(ownerId: string, shops: Shop[], input: Record<string, unknown>): Promise<{ member: StaffMember; token: string }> {
    const fields = this.parse(shops, input);
    const { token, ...invite } = this.invite();
    const at = this.now().toISOString();
    const row: StoredStaff = { id: randomUUID(), ownerId, userId: null, ...fields, ...invite, createdAt: at, updatedAt: at };
    const { staff: limit } = await readLimits(this.repo, ownerId);
    await this.repo.transaction(async (tx) => {
      const count = (await tx.listStaff(ownerId)).length;
      if (limit !== null && count >= limit) throw new AppError(409, 'TARIFF_STAFF', limit ? `Obunangizda ${limit} ta xodim bor. Ko'proq xodim uchun obunani yangilang.` : "Xodim qo'shish hozirgi obunangizda yopiq.");
      if (count >= MAX_STAFF) throw new AppError(409, 'TOO_MANY_STAFF', `Ko'pi bilan ${MAX_STAFF} ta xodim qo'shiladi.`);
      await tx.saveStaff(row);
    }, lockOf.user(ownerId));
    return { member: await this.toMember(row), token };
  }

  async update(ownerId: string, shops: Shop[], id: string, input: Record<string, unknown>): Promise<StaffMember> {
    const fields = this.parse(shops, input);
    return this.repo.transaction(async (tx) => {
      const row = await this.mine(tx, ownerId, id);
      // Obuna yopib turgan do'konlar oynada ko'rinmaydi: ular ro'yxatdan tushib qolmasin.
      const kept = row.shopIds.filter((x) => !shops.some((s) => s.id === x));
      const next = { ...row, ...fields, shopIds: [...fields.shopIds, ...kept], updatedAt: this.now().toISOString() };
      await tx.saveStaff(next);
      return this.toMember(next);
    }, lockOf.user(ownerId));
  }

  /** Yangi havola: avvalgisi ishlamay qoladi. */
  async renew(ownerId: string, id: string): Promise<{ member: StaffMember; token: string }> {
    const { token, ...invite } = this.invite();
    const next = await this.repo.transaction(async (tx) => {
      const row = await this.mine(tx, ownerId, id);
      if (row.userId) throw new AppError(409, 'STAFF_JOINED', "Bu xodim allaqachon qo'shilgan.");
      const n = { ...row, ...invite, updatedAt: this.now().toISOString() };
      await tx.saveStaff(n);
      return n;
    }, lockOf.user(ownerId));
    return { member: await this.toMember(next), token };
  }

  async remove(ownerId: string, id: string): Promise<void> {
    await this.mine(this.repo, ownerId, id);
    await this.repo.deleteStaff(id);
  }

  private async mine(repo: Repository, ownerId: string, id: string): Promise<StoredStaff> {
    const row = (await repo.listStaff(ownerId)).find((s) => s.id === id);
    if (!row) throw new AppError(404, 'STAFF_NOT_FOUND', "Xodim topilmadi. Sahifani yangilang.");
    return row;
  }

  private invite() {
    const token = randomBytes(24).toString('base64url');
    return { token, inviteHash: hash(token), inviteUntil: new Date(this.now().getTime() + INVITE_DAYS * 86_400_000).toISOString() };
  }

  private parse(shops: Shop[], input: Record<string, unknown>): Pick<StoredStaff, 'name' | 'sections' | 'shopIds'> {
    const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > 60) throw new AppError(400, 'STAFF_NAME', 'Xodimning ismini yozing (60 belgigacha).');
    const has = (list: unknown, x: string) => Array.isArray(list) && list.includes(x);
    const sections = STAFF_SECTIONS.filter((s) => has(input.sections, s));
    if (!sections.length) throw new AppError(400, 'STAFF_SECTIONS', "Kamida bitta bo'limni tanlang.");
    const shopIds = shops.filter((s) => has(input.shopIds, s.id)).map((s) => s.id);
    if (!shopIds.length) throw new AppError(400, 'STAFF_SHOPS', "Kamida bitta do'konni tanlang.");
    return { name, sections, shopIds };
  }

  // ---------- Taklif ----------

  private async open(token: string): Promise<StoredStaff> {
    const row = TOKEN.test(token) ? await this.repo.findStaffByInvite(hash(token)) : null;
    if (!row || row.userId || !row.inviteUntil || Date.parse(row.inviteUntil) <= this.now().getTime()) throw gone();
    return row;
  }

  async preview(userId: string, token: string): Promise<StaffInvite> {
    const row = await this.open(token);
    const shops = await this.repo.listShops({ userId: row.ownerId });
    return { owner: await this.nameOf(row.ownerId), shops: shops.filter((s) => row.shopIds.includes(s.id)).map((s) => s.name), sections: row.sections, own: row.ownerId === userId };
  }

  /** Qabul qilish: hisob id'sini qaytaradi. */
  async accept(userId: string, token: string): Promise<{ account: string }> {
    const row = await this.open(token);
    if (row.ownerId === userId) throw new AppError(409, 'OWN_INVITE', "Bu havola xodimingiz uchun. Uni xodimga yuboring.");
    if ((await this.repo.listStaffOf(userId)).some((s) => s.ownerId === row.ownerId)) throw new AppError(409, 'ALREADY_STAFF', "Siz bu do'konda allaqachon xodimsiz.");
    if (!(await this.repo.acceptStaff(row.id, row.inviteHash!, userId))) throw gone();
    return { account: row.ownerId };
  }
}
