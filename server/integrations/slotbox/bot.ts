// Slotbox botining serveri: Uzumning rasmiy API'sida yo'q ishlar (FBO nakladnoy yaratish, vaqtini tanlash, taymslot qidirish).
// Botning Uzum akkaunti sotuvchining do'konida xodim. So'rovlar bot bilan umumiy kalit bilan imzolanadi (telegramLogin.ts dagidek).
import { signBody } from '../../auth/telegramLogin.ts';

export interface SlotboxBot {
  call<T>(action: string, telegramId: number, body?: Record<string, unknown>): Promise<T>;
}

/** Bot rad etdi. `code` — kelishilgan sabab (timeslot_bot/site_api.py), `timeout` va `offline` — javob kelmadi. */
export class SlotboxBotError extends Error {
  constructor(
    readonly code: string,
    readonly detail: string | null = null,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(detail ?? code);
  }
}

/** Kalit bilan imzolangan so'rov ochiq tarmoqdan o'tmasin: https shart, faqat lokal sinovda http. */
export function cleanBotUrl(raw: string | undefined): string | null {
  const text = raw?.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export class HttpSlotboxBot implements SlotboxBot {
  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly timeoutMs: number,
  ) {}

  async call<T>(action: string, telegramId: number, body: Record<string, unknown> = {}): Promise<T> {
    const raw = JSON.stringify({ ...body, action, telegram_id: telegramId, ts: Math.floor(Date.now() / 1000) });
    let data: Record<string, unknown> | null;
    try {
      const res = await fetch(`${this.url}/slotbox`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-slotbox-signature': signBody(this.secret, raw) },
        body: raw,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      data = (await res.json()) as Record<string, unknown> | null;
    } catch (err) {
      throw new SlotboxBotError(err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'offline');
    }
    if (data?.ok === true) return data as T;
    const { error, message, ok: _ok, ...extra } = data ?? {};
    throw new SlotboxBotError(typeof error === 'string' ? error : 'offline', typeof message === 'string' ? message : null, extra);
  }
}
