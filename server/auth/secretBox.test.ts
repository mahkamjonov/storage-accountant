import { describe, expect, it } from 'vitest';
import { SecretBox, SecretBoxError } from './secretBox.ts';

const SECRET = 'test-encryption-key-not-a-real-secret-0123456789';

describe('Uzum kalitlarini shifrlash (AES-256-GCM)', () => {
  it('shifrlangan qatorda kalitning o\'zi yo\'q va u ochiladi', () => {
    const box = new SecretBox(SECRET);
    const sealed = box.seal('uzum-api-kalit-123', 'user-1');
    expect(sealed).not.toContain('uzum-api-kalit-123');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(box.open(sealed, 'user-1')).toBe('uzum-api-kalit-123');
  });

  it('har safar boshqacha shifrlanadi (tasodifiy IV)', () => {
    const box = new SecretBox(SECRET);
    expect(box.seal('a', 'u')).not.toBe(box.seal('a', 'u'));
  });

  it("boshqa foydalanuvchiga ko'chirilgan kalit ochilmaydi", () => {
    const box = new SecretBox(SECRET);
    const sealed = box.seal('kalit', 'user-1');
    expect(() => box.open(sealed, 'user-2')).toThrow(SecretBoxError);
  });

  it("boshqa shifrlash kaliti bilan ochilmaydi", () => {
    const sealed = new SecretBox(SECRET).seal('kalit', 'user-1');
    expect(() => new SecretBox(`${SECRET}-boshqa`).open(sealed, 'user-1')).toThrow(SecretBoxError);
  });

  it("o'zgartirilgan (buzilgan) qator rad etiladi", () => {
    const box = new SecretBox(SECRET);
    const [v, iv, tag, body] = box.seal('kalit', 'user-1').split('.');
    const flipped = Buffer.from(body!, 'base64url');
    flipped[0] = flipped[0]! ^ 1;
    expect(() => box.open([v, iv, tag, flipped.toString('base64url')].join('.'), 'user-1')).toThrow(SecretBoxError);
    expect(() => box.open('v1.xato', 'user-1')).toThrow(SecretBoxError);
    expect(() => box.open('', 'user-1')).toThrow(SecretBoxError);
  });

  it('qisqa shifrlash kaliti qabul qilinmaydi', () => {
    expect(() => new SecretBox('qisqa')).toThrow();
  });
});
