// Biz bilan bog'lanish va takliflar. Kontaktlarni admin kiritadi, takliflar Telegramda adminlarga boradi.

import { tr } from './i18n.ts';
export const CONTACT_FIELDS = ['telegram', 'phone', 'email', 'instagram', 'hours', 'address'] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];
export type Contacts = Record<ContactField, string | null>;

export const SUGGESTION_KINDS = { idea: tr`Taklif`, bug: tr`Xato`, question: tr`Savol` } as const;
export type SuggestionKind = keyof typeof SUGGESTION_KINDS;
export const MAX_SUGGESTION = 2000;

const RULES: Record<ContactField, { clean: (v: string) => string; ok: RegExp; error: string }> = {
  telegram: { clean: (v) => v.replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '').replace(/\/$/, ''), ok: /^[A-Za-z][A-Za-z0-9_]{3,31}$/, error: tr`Telegram nomini to'g'ri yozing. Masalan: slotbox_yordam` },
  phone: { clean: cleanPhone, ok: /^\+[0-9]{9,15}$/, error: tr`Telefon raqamini to'liq yozing. Masalan: +998 90 123 45 67` },
  email: { clean: (v) => v, ok: /^[^@\s<>]{1,64}@[^@\s<>]{1,120}\.[A-Za-z]{2,24}$/, error: tr`Email manzilini to'g'ri yozing. Masalan: yordam@slotbox.uz` },
  instagram: { clean: (v) => v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, ''), ok: /^[A-Za-z0-9._]{1,30}$/, error: tr`Instagram nomini to'g'ri yozing. Masalan: slotbox.uz` },
  hours: { clean: (v) => v.replace(/\s+/g, ' '), ok: /^[^<>\n]{1,120}$/, error: tr`Ish vaqtini 120 belgidan qisqa yozing.` },
  address: { clean: (v) => v.replace(/\s+/g, ' '), ok: /^[^<>\n]{1,200}$/, error: tr`Manzilni 200 belgidan qisqa yozing.` },
};

function cleanPhone(v: string): string {
  const digits = v.replace(/[^0-9]/g, '');
  return `+${digits.length === 9 ? '998' : ''}${digits}`;
}

/** Yozilganini tartibga soladi. Bo'sh — null, noto'g'ri — `error`. */
export function cleanContact(field: ContactField, raw: unknown): { value: string | null; error?: string } {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { value: null };
  const rule = RULES[field];
  const value = rule.clean(text);
  return rule.ok.test(value) ? { value } : { value: null, error: rule.error };
}

export function contactLink(field: ContactField, value: string): string | null {
  switch (field) {
    case 'telegram':
      return `https://t.me/${value}`;
    case 'phone':
      return `tel:${value}`;
    case 'email':
      return `mailto:${value}`;
    case 'instagram':
      return `https://www.instagram.com/${value}/`;
    default:
      return null;
  }
}

/** +998901234567 → +998 90 123 45 67 */
export function phoneLabel(v: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(v);
  return m ? `+998 ${m.slice(1).join(' ')}` : v;
}
