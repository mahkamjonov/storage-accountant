// Telegram Bot API: faqat xabar yuborish. Token — o'sha Slotbox boti (u kirishni tasdiqlaydi, foydalanuvchi uni allaqachon ishga tushirgan).

export interface TelegramSender {
  sendMessage(chatId: number, html: string): Promise<void>;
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

  async sendMessage(chatId: number, html: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/bot${this.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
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
