// Sotuvdagi paketlar: narxi va tarkibi admin sahifasida o'zgaradi, shuning uchun serverdan olinadi (kirmagan odamga ham).
// Oxirgi javob brauzerda turadi: qayta kelgan odam narxni darrov ko'radi, yangisi kelgach almashadi.
import { tr } from '../../domain/i18n.ts';
import { useEffect, useSyncExternalStore } from 'react';
import { DEFAULT_PACKAGES, readPackages, TARIFF_IDS, TARIFF_NAME, type Packages, type TariffId, type TariffPlan } from '../../domain/index.ts';
import { api } from './api.ts';

const KEY = 'ombor.packages';

function stored(): Packages | null {
  try {
    return readPackages(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return null;
  }
}

interface State {
  packages: Packages;
  /** false — server hali javob bermagan va eski nusxa ham yo'q: narx o'rni bo'sh turadi, noto'g'ri son ko'rinmaydi. */
  ready: boolean;
}
let state: State | null = null;
const now = (): State => {
  if (!state) {
    const old = stored();
    state = { packages: old ?? DEFAULT_PACKAGES, ready: old !== null };
  }
  return state;
};
const listeners = new Set<() => void>();

export function setPackages(packages: Packages): void {
  state = { packages, ready: true };
  try {
    localStorage.setItem(KEY, JSON.stringify(packages));
  } catch {
    // xotira yopiq: keyingi safar serverdan kutiladi
  }
  listeners.forEach((f) => f());
}

let asked: Promise<void> | null = null;
function ask(): void {
  asked ??= api.packages().then(
    ({ packages }) => setPackages(packages),
    () => {
      // Aloqa yo'q: bizdagi oxirgi sonlar turadi, keyingi sahifada yana so'raladi. Sotib olishda narxni bot baribir tekshiradi.
      asked = null;
      state = { ...now(), ready: true };
      listeners.forEach((f) => f());
    },
  );
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function usePackages(): State {
  useEffect(ask, []);
  return useSyncExternalStore(subscribe, now);
}

/** "«Pro» va «Biznes»": shu imkoniyat bor obunalar; hech birida bo'lmasa — bo'sh. */
/** Shu imkoniyat bor eng arzon obuna. */
export const planWith = (p: Packages, has: (plan: TariffPlan) => boolean): TariffId | null => TARIFF_IDS.find((id) => has(p.plans[id])) ?? null;

export function plansWith(p: Packages, has: (plan: TariffPlan) => boolean): string {
  const names = TARIFF_IDS.filter((id) => has(p.plans[id])).map((id) => `«${TARIFF_NAME[id]}»`);
  return names.length > 1 ? tr`${names.slice(0, -1).join(', ')} va ${names.at(-1)!}` : names[0] ?? '';
}
