// Telegram orqali kirish (Slotbox boti tasdiqlaydi). Bot tomoni aynan shu kelishuvga qurilgan — o'zgartirmang:
//
// 1. Brauzer → POST /api/auth/telegram/start: 32 belgili kod (24 tasodifiy bayt, base64url) va alohida maxfiy qator
//    (faqat shu brauzerning HttpOnly cookie'sida). Muddati 5 daqiqa, bir martalik. So'rov bazada saqlanadi (Netlify'da xotira yo'q).
// 2. Odam t.me/<bot>?start=login_<kod> ni ochadi va botda "✅ Kirish"ni bosadi.
// 3. Bot → POST /api/auth/telegram/confirm, X-Slotbox-Signature: sha256=<HMAC-SHA256(SLOTBOX_LINK_SECRET, xom tana)>.
// 4. Brauzer GET /api/auth/telegram/status ni cookie bilan so'rab turadi; "ok" bo'lsa — oddiy sessiya cookie'si beriladi.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lockOf, type Repository, type TelegramProfile } from '../storage/repository.ts';

/** Bot tasdiqlashi kerak bo'lgan vaqt. */
export const LOGIN_TTL_MS = 5 * 60_000;
/**
 * Tasdiqlangan so'rovni brauzer yana shuncha vaqt ichida olib ketishi mumkin: telefonda odam Telegramga o'tganda
 * sahifa uxlab qoladi va qaytgandagina so'raydi.
 */
export const PICKUP_GRACE_MS = 5 * 60_000;
/** Bot so'rovidagi vaqt (ts) serverdan shuncha soniyadan ko'p farq qilsa — rad etiladi (eski so'rovni qayta yuborish). */
export const MAX_CLOCK_SKEW_S = 120;
/** Bot so'rovi tanasi bundan katta bo'lmaydi. */
const MAX_BODY_BYTES = 4096;

const CODE_RE = /^[A-Za-z0-9_-]{32}$/;
const SIGNATURE_RE = /^sha256=([0-9a-f]{64})$/i;

export type ConfirmError = 'bad_signature' | 'bad_request' | 'expired';
export type ConfirmResult = { status: 200; body: { ok: true } } | { status: 400 | 401 | 410; body: { ok: false; error: ConfirmError } };

export type PollResult =
  | { status: 'pending'; botUrl: string; expiresAt: string }
  | { status: 'ok'; userId: string }
  | { status: 'expired' };

export interface StartResult {
  code: string;
  botUrl: string;
  expiresAt: string;
  /** Faqat brauzer cookie'siga yoziladi, javob tanasida qaytarilmaydi. */
  pollSecret: string;
}

/** Bot qo'yadigan imzo sarlavhasining qiymati (testlar va bot bilan bir xil hisob). */
export function signBody(secret: string, body: string | Uint8Array): string {
  return `sha256=${createHmac('sha256', Buffer.from(secret, 'utf8')).update(body).digest('hex')}`;
}

function hashPoll(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

function fail(status: 400 | 401 | 410, error: ConfirmError): ConfirmResult {
  return { status, body: { ok: false, error } };
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const t = value.replace(/\s+/g, ' ').trim().slice(0, max);
  return t === '' ? null : t;
}

/** Bot yuborgan tanani tekshiradi va Telegram profiliga aylantiradi. Noto'g'ri bo'lsa — null. */
function parseConfirmBody(raw: Uint8Array): { code: string; ts: number; profile: TelegramProfile } | null {
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const optional = (v: unknown) => v === undefined || v === null || typeof v === 'string';
  if (typeof b.code !== 'string' || !CODE_RE.test(b.code)) return null;
  if (typeof b.telegram_id !== 'number' || !Number.isSafeInteger(b.telegram_id) || b.telegram_id <= 0) return null;
  if (typeof b.first_name !== 'string' || !optional(b.last_name) || !optional(b.username)) return null;
  if (typeof b.ts !== 'number' || !Number.isSafeInteger(b.ts)) return null;
  if (b.language !== undefined && typeof b.language !== 'string') return null;
  const username = text(b.username, 64)?.replace(/^@/, '') ?? null;
  return {
    code: b.code,
    ts: b.ts,
    profile: {
      telegramId: b.telegram_id,
      firstName: text(b.first_name, 128) ?? username ?? 'Sotuvchi',
      lastName: text(b.last_name, 128),
      username,
      language: b.language === 'ru' ? 'ru' : 'uz',
    },
  };
}

export interface TelegramLoginOptions {
  /** Bot nomi (@ belgisisiz), masalan slotboxuz_bot. Berilmasa — Telegram orqali kirish o'chiq. */
  botUsername: string | null;
  /** Bot bilan umumiy maxfiy kalit (SLOTBOX_LINK_SECRET). Berilmasa — bot tasdig'i qabul qilinmaydi. */
  linkSecret: string | null;
  /** Hozirgi vaqt, ms (testlar uchun). */
  now?: () => number;
}

export class TelegramLogin {
  constructor(
    private readonly repo: Repository,
    private readonly opts: TelegramLoginOptions,
  ) {}

  get enabled(): boolean {
    return Boolean(this.opts.botUsername);
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  private botUrl(code: string): string {
    return `https://t.me/${this.opts.botUsername}?start=login_${code}`;
  }

  /** Yangi kirish so'rovi. Muddati o'tganlar shu yerda tozalanadi. */
  async start(): Promise<StartResult> {
    const now = this.now();
    const code = randomBytes(24).toString('base64url');
    const pollSecret = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now + LOGIN_TTL_MS).toISOString();
    // Tozalash asosiy ish emas: bir vaqtda ikki kishi tozalasa yoki xato bersa, kirish to'xtamasin.
    await this.repo.createLoginRequest({ code, pollHash: hashPoll(pollSecret), expiresAt, createdAt: new Date(now).toISOString() });
    await this.repo.deleteLoginRequestsExpiredBefore(new Date(now - PICKUP_GRACE_MS).toISOString()).catch((err: unknown) => console.error('Eski kirish so\'rovlari tozalanmadi:', err));
    return { code, botUrl: this.botUrl(code), expiresAt, pollSecret };
  }

  /** Bot tasdig'i. `raw` — so'rov tanasi baytlari (imzo aynan shular ustidan tekshiriladi). */
  async confirm(raw: Uint8Array, signature: string | undefined): Promise<ConfirmResult> {
    const secret = this.opts.linkSecret;
    if (!secret) {
      console.error("Telegram orqali kirish: SLOTBOX_LINK_SECRET sozlanmagan — bot tasdig'i qabul qilinmaydi.");
      return fail(401, 'bad_signature');
    }
    if (raw.byteLength > MAX_BODY_BYTES) return fail(400, 'bad_request');
    const given = SIGNATURE_RE.exec(signature?.trim() ?? '');
    const expected = createHmac('sha256', Buffer.from(secret, 'utf8')).update(raw).digest();
    if (!given || !timingSafeEqual(Buffer.from(given[1]!, 'hex'), expected)) return fail(401, 'bad_signature');

    const parsed = parseConfirmBody(raw);
    if (!parsed) return fail(400, 'bad_request');
    const now = this.now();
    // Imzo to'g'ri, lekin so'rov eski — qayta yuborilgan bo'lishi mumkin.
    if (Math.abs(now / 1000 - parsed.ts) > MAX_CLOCK_SKEW_S) return fail(401, 'bad_signature');

    return this.repo.transaction(async (tx) => {
      const request = await tx.getLoginRequest(parsed.code);
      // Noma'lum, muddati o'tgan yoki ishlatilgan kod — bitta javob, hech narsa oshkor qilinmaydi.
      if (!request || request.userId !== null || Date.parse(request.expiresAt) <= now) return fail(410, 'expired');
      const user = await tx.saveTelegramUser(parsed.profile);
      const ok = await tx.confirmLoginRequest(parsed.code, user.id, new Date(now).toISOString());
      return ok ? ({ status: 200, body: { ok: true } } as const) : fail(410, 'expired');
    }, lockOf.login(parsed.code));
  }

  /** Brauzer so'raydi: tasdiqlandimi. "ok" bo'lsa so'rov o'chiriladi (bir martalik). */
  async poll(pollSecret: string | undefined): Promise<PollResult> {
    if (!pollSecret || pollSecret.length > 100) return { status: 'expired' };
    const now = this.now();
    const pollHash = hashPoll(pollSecret);
    // Kutish paytidagi so'rovlar faqat o'qiydi (har 2 soniyada keladi) — yozuvchi tranzaksiyani band qilmaymiz.
    const request = await this.repo.findLoginRequestByPoll(pollHash);
    if (!request) return { status: 'expired' };
    if (request.userId === null) {
      if (Date.parse(request.expiresAt) > now) return { status: 'pending', botUrl: this.botUrl(request.code), expiresAt: request.expiresAt };
      await this.repo.deleteLoginRequest(request.code);
      return { status: 'expired' };
    }
    // Tasdiqlangan: bir marta olib ketiladi.
    return this.repo.transaction(async (tx) => {
      const confirmed = await tx.findLoginRequestByPoll(pollHash);
      if (!confirmed || confirmed.userId === null) return { status: 'expired' } as const;
      await tx.deleteLoginRequest(confirmed.code);
      if (Date.parse(confirmed.expiresAt) + PICKUP_GRACE_MS <= now) return { status: 'expired' } as const;
      return { status: 'ok', userId: confirmed.userId } as const;
    }, lockOf.login(request.code));
  }
}
