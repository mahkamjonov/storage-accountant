// Biz bilan bog'lanish: takliflar Telegramda adminlarga boradi, kontaktlarni admin kiritadi. Ikkalasi ham Slotbox botida turadi.
import { CONTACT_FIELDS, MAX_SUGGESTION, SUGGESTION_KINDS, cleanContact, type ContactField, type Contacts } from '../../domain/index.ts';
import { SlotboxBotError, type SlotboxBot } from '../integrations/slotbox/bot.ts';
import { AppError } from './inventory.ts';

export interface ContactsView {
  contacts: Contacts;
  /** Shu odam kontaktlarni o'zgartira oladi. */
  admin: boolean;
  botUrl: string | null;
}

function botError(err: SlotboxBotError): AppError {
  switch (err.code) {
    case 'too_many':
      return new AppError(409, 'TOO_MANY', "Bir soatda ko'pi bilan 5 ta xabar yuborish mumkin. Keyinroq yozing.");
    case 'not_admin':
      return new AppError(403, 'NOT_ADMIN', "Kontaktlarni faqat admin o'zgartiradi.");
    case 'bad_request':
    case 'bad_contact':
      return new AppError(400, 'INVALID', "So'rov noto'g'ri yuborildi. Sahifani yangilang.");
    default:
      return new AppError(503, 'DESK_DOWN', "Hozir yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
  }
}

export class DeskService {
  constructor(
    private readonly bot: SlotboxBot | null,
    private readonly botUsername: string | null,
  ) {}

  async contacts(telegramId: number): Promise<ContactsView> {
    return this.view(await this.ask(telegramId, 'contacts', {}));
  }

  async saveContacts(telegramId: number, input: Record<string, unknown>): Promise<ContactsView> {
    const contacts = {} as Contacts;
    for (const field of CONTACT_FIELDS) {
      const { value, error } = cleanContact(field, input[field]);
      if (error) throw new AppError(400, 'INVALID', error);
      contacts[field] = value;
    }
    return this.view(await this.ask(telegramId, 'contacts_save', { contacts }));
  }

  async suggest(telegramId: number, input: Record<string, unknown>): Promise<void> {
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text) throw new AppError(400, 'INVALID', 'Xabar matnini yozing.');
    if (text.length > MAX_SUGGESTION) throw new AppError(400, 'INVALID', `Xabar ${MAX_SUGGESTION} belgidan oshmasin.`);
    if (typeof input.kind !== 'string' || !Object.hasOwn(SUGGESTION_KINDS, input.kind)) throw new AppError(400, 'INVALID', 'Xabar turini tanlang.');
    await this.ask(telegramId, 'suggest', { kind: input.kind, text });
  }

  private view(r: { contacts?: Partial<Record<ContactField, unknown>>; admin?: boolean }): ContactsView {
    // Havolaga aylanadigan qiymat: botdan kelganini ham tekshiramiz.
    const contacts = Object.fromEntries(CONTACT_FIELDS.map((f) => [f, cleanContact(f, r.contacts?.[f]).value])) as Contacts;
    return { contacts, admin: r.admin === true, botUrl: this.botUsername && `https://t.me/${this.botUsername}` };
  }

  private async ask<T extends object>(telegramId: number, action: string, body: Record<string, unknown>): Promise<T> {
    if (!this.bot) throw new AppError(503, 'DESK_OFF', 'Bu xizmat serverda sozlanmagan.');
    try {
      return await this.bot.call<T>(action, telegramId, body);
    } catch (err) {
      throw err instanceof SlotboxBotError ? botError(err) : err;
    }
  }
}
