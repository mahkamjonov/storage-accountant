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
import { loadLang } from './lang.ts';

// Avval til, keyin ilova: matnlar o'qilayotganda til allaqachon ma'lum bo'lsin. Lug'at yuklanmasa, sayt o'zbekcha ochiladi.
void loadLang()
  .catch(() => undefined)
  .then(() => import('./app-root.tsx'))
  .then(({ mount }) => mount(document.getElementById('root')!));

// PWA: faqat qurilgan versiyada (ishlab chiqishda kesh xalaqit beradi).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
