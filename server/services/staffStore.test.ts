// Xodimlar jadvali: uchala bazada bir xil ishlaydi.
import { describe, expect, it } from 'vitest';
import type { StoredStaff } from '../storage/repository.ts';
import { adapters, makeUser } from '../testing.ts';

describe.each(adapters)('Xodimlar jadvali (%s)', (_name, make) => {
  it("saqlaydi, yangilaydi, taklifni bir marta qabul qiladi va o'chiradi", async () => {
    const repo = await make();
    try {
      const [owner, worker, other] = [await makeUser(repo, 1), await makeUser(repo, 2), await makeUser(repo, 3)];
      const row: StoredStaff = { id: 's1', ownerId: owner.id, userId: null, name: 'Aziz', sections: ['ombor', 'narx'], shopIds: ['a', 'b'], inviteHash: 'h1', inviteUntil: '2027-01-01T00:00:00.000Z', createdAt: '2026-12-24T00:00:00.000Z', updatedAt: '2026-12-24T00:00:00.000Z' };
      await repo.saveStaff(row);
      expect(await repo.listStaff(owner.id)).toEqual([row]);
      expect(await repo.findStaffByInvite('h1')).toEqual(row);
      expect(await repo.findStaffByInvite('h2')).toBeNull();

      await repo.saveStaff({ ...row, name: 'Aziza', sections: ['sharhlar'], inviteHash: 'h2' });
      expect(await repo.acceptStaff('s1', 'h1', worker.id)).toBe(false);
      expect(await repo.acceptStaff('s1', 'h2', worker.id)).toBe(true);
      expect(await repo.acceptStaff('s1', 'h2', other.id)).toBe(false);
      expect(await repo.listStaffOf(worker.id)).toMatchObject([{ ownerId: owner.id, userId: worker.id, name: 'Aziza', sections: ['sharhlar'], inviteHash: null, inviteUntil: null }]);
      expect(await repo.listStaffOf(other.id)).toEqual([]);

      await repo.deleteStaff('s1');
      expect(await repo.listStaff(owner.id)).toEqual([]);
    } finally {
      await repo.close?.();
    }
  });
});
