// Ariza (da'vo) uchun sotuvchi ma'lumotlari: ism, INN/PINFL, hisob raqami va MFO. Uzum API ularni bermaydi — bir marta kiritiladi.

import { tr } from './i18n.ts';
export interface Requisites {
  /** F.I.Sh. */
  fullName: string;
  /** YaTT yoki MCHJ nomi. */
  company: string;
  /** INN (9 raqam) yoki PINFL (14 raqam). */
  tin: string;
  /** Hisob raqami, 20 raqam. */
  account: string;
  /** Bank kodi, 5 raqam. */
  mfo: string;
}

export const EMPTY_REQUISITES: Requisites = { fullName: '', company: '', tin: '', account: '', mfo: '' };

const digits = (s: string) => s.replace(/[\s.-]/g, '');

export function cleanRequisites(r: Requisites): Requisites {
  const text = (s: string) => s.replace(/\s+/g, ' ').trim();
  return { fullName: text(r.fullName), company: text(r.company), tin: digits(r.tin), account: digits(r.account), mfo: digits(r.mfo) };
}

/** Maydon bo'yicha xato matni; hammasi joyida bo'lsa — bo'sh. */
export function requisiteErrors(raw: Requisites): Partial<Record<keyof Requisites, string>> {
  const r = cleanRequisites(raw);
  const e: Partial<Record<keyof Requisites, string>> = {};
  if (r.fullName.length < 3 || r.fullName.length > 120) e.fullName = tr`Familiya, ism va sharifingizni yozing`;
  if (r.company.length < 2 || r.company.length > 160) e.company = tr`YaTT yoki MCHJ nomini yozing`;
  if (!/^(\d{9}|\d{14})$/.test(r.tin)) e.tin = tr`INN 9 ta, PINFL 14 ta raqam bo'ladi`;
  if (!/^\d{20}$/.test(r.account)) e.account = tr`Hisob raqami 20 ta raqam bo'ladi`;
  if (!/^\d{5}$/.test(r.mfo)) e.mfo = tr`MFO 5 ta raqam bo'ladi`;
  return e;
}
