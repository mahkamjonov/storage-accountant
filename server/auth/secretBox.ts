// Maxfiy qatorlarni (Uzum API kalitlari) bazada shifrlab saqlash: AES-256-GCM.
// Shifrlash kaliti sozlamalardan (ENCRYPTION_KEY) olinadi va HKDF bilan 32 baytga keltiriladi.
// Har bir shifrlangan qator egasiga bog'lanadi (AAD): bir foydalanuvchining kalitini boshqasiga ko'chirib bo'lmaydi.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class SecretBox {
  private readonly key: Buffer;

  constructor(secret: string) {
    if (secret.length < 32) throw new Error('Shifrlash kaliti kamida 32 belgidan iborat bo\'lishi kerak.');
    this.key = Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), 'ombor-hisobi/secret-box/v1', 32));
  }

  /** `context` — qator kimga tegishli (masalan, foydalanuvchi id). Ochishda aynan shu qiymat kerak bo'ladi. */
  seal(plain: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
  }

  /** Shifrni ochadi. Kalit boshqa, qator buzilgan yoki boshqa egasiniki bo'lsa — xato. */
  open(sealed: string, context: string): string {
    const [version, iv, tag, body] = sealed.split('.');
    if (version !== VERSION || !iv || !tag || body === undefined) throw new SecretBoxError();
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'), { authTagLength: TAG_BYTES });
      decipher.setAAD(Buffer.from(context, 'utf8'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      throw new SecretBoxError();
    }
  }
}

export class SecretBoxError extends Error {
  constructor() {
    super("Saqlangan kalitni ochib bo'lmadi (shifrlash kaliti o'zgargan yoki yozuv buzilgan).");
  }
}
