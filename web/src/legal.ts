/** Ofertadagi ijrochi. Yuridik shaxs yoki YaTT ochilgach to'ldiriladi; ungacha oferta "loyiha" deb ko'rsatiladi. */
export interface Operator {
  name: string;
  inn: string;
  address: string;
  bank: string;
}
export const OPERATOR: Operator | null = null as Operator | null;
/** Oferta matni o'zgarganda yangilanadi. */
export const OFFER_DATE = '2026-12-28';
