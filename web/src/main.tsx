import '@fontsource-variable/inter';
import '@fontsource-variable/commissioner/full.css';
import './styles.css';
import './supply.css';
import './plan.css';
import './people.css';
import './wallet.css';
import './voice.css';
import './promos.css';
import './profile.css';
import './payouts.css';
import './sellerbox.css';
import './money.css';
import './period.css';
import './goods.css';
import './tariff.css';
import { tr } from '../../domain/i18n.ts';
import { loadLang } from './lang.ts';

// Avval til, keyin ilova: matnlar o'qilayotganda til allaqachon ma'lum bo'lsin. Lug'at yuklanmasa, sayt o'zbekcha ochiladi.
void loadLang()
  .catch(() => undefined)
  .then(() => import('./app-root.tsx'))
  .then(({ mount }) => {
    sessionStorage.removeItem('ombor.reloaded');
    mount(document.getElementById('root')!);
  })
  .catch((err: unknown) => {
    // Sayt yangilangan paytda eski sahifa ochiq qolgan: fayllar almashgan, bir marta qayta yuklash yetadi.
    console.error(err);
    if (sessionStorage.getItem('ombor.reloaded')) {
      document.getElementById('root')!.textContent = tr`Internet aloqasi yo'q. Aloqani tekshirib, qaytadan urinib ko'ring.`;
      return;
    }
    sessionStorage.setItem('ombor.reloaded', '1');
    window.location.reload();
  });

// PWA: faqat qurilgan versiyada (ishlab chiqishda kesh xalaqit beradi).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Sayt keshdan darrov ochiladi; ayni shu payt yangi versiya chiqqan bo'lsa, odam hali hech narsa bosmagan bo'lsa almashtiriladi.
  let touched = false;
  for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => (touched = true), { once: true, capture: true });
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    if (e.data !== 'new-version' || touched || performance.now() > 10_000) return;
    // Bir daqiqada bir marta: kesh yozilmay qolsa ham sahifa aylanib qayta ochilavermasin.
    if (Date.now() - Number(sessionStorage.getItem('ombor.updated') ?? 0) < 60_000) return;
    sessionStorage.setItem('ombor.updated', String(Date.now()));
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
