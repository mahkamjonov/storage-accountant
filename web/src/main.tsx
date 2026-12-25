import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import './styles.css';
import './supply.css';
import './truck.css';
import './people.css';
import './wallet.css';
import './voice.css';
import './promos.css';
import './profile.css';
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
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
