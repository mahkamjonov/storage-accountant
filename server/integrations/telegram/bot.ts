// Telegram Bot API: faqat xabar yuborish. Token — o'sha Slotbox boti (u kirishni tasdiqlaydi, foydalanuvchi uni allaqachon ishga tushirgan).

import { SlotboxBotError, type SlotboxBot } from '../slotbox/bot.ts';

/** Xabar ostidagi tugma: saytning kerakli sahifasini ochadi. */
export interface LinkButton {
  text: string;
  url: string;
}

export interface TelegramSender {
  sendMessage(chatId: number, html: string, button?: LinkButton | null): Promise<void>;
}

/** Telegram rad etdi. `blocked` — foydalanuvchi botni to'xtatgan yoki hech qachon ishga tushirmagan. */
export class TelegramError extends Error {
  constructor(
    message: string,
    readonly blocked: boolean,
  ) {
    super(message);
  }
}

export class HttpTelegramBot implements TelegramSender {
  constructor(
    private readonly token: string,
    private readonly baseUrl = 'https://api.telegram.org',
  ) {}

  async sendMessage(chatId: number, html: string, button?: LinkButton | null): Promise<void> {
    const res = await fetch(`${this.baseUrl}/bot${this.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return;
    let description = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { description?: unknown };
      if (typeof body.description === 'string') description = body.description;
    } catch {
      // javob JSON emas — status kifoya
    }
    // Tokenni xato matniga hech qachon qo'shmaymiz.
    throw new TelegramError(description, res.status === 403 || /chat not found|blocked|deactivated/i.test(description));
  }
}

/** Saytda token bo'lmasa, xabarni Slotbox botining o'zi yetkazadi (timeslot_bot/site_api.py, `report`). */
export class SlotboxSender implements TelegramSender {
  constructor(private readonly bot: SlotboxBot) {}

  async sendMessage(chatId: number, html: string, button?: LinkButton | null): Promise<void> {
    try {
      await this.bot.call('report', chatId, { html, ...(button ? { button } : {}) });
    } catch (err) {
      const code = err instanceof SlotboxBotError ? err.code : 'offline';
      throw new TelegramError(code, code === 'not_delivered');
    }
  }
}
