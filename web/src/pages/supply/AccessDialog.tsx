// Bir marta: Sellerbox raqamini Uzum kabinetida xodim qilib qo'shish. Parol so'ralmaydi. Do'konda Sellerbox allaqachon bo'lsa, bu oyna chiqmaydi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';

export function AccessDialog({ shopId, shopName, phone, purpose, onReady, onClose }: { shopId: string; shopName: string; phone: string | null; /** Nakladnoydan boshqa ish uchun: rol «Menejer». */ purpose?: 'reviews' | 'promos'; onReady: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);

  async function check() {
    setBusy(true);
    setError(null);
    try {
      const connected = purpose ? (await (purpose === 'reviews' ? api.reviews(true) : api.promos(true))).shops.find((s) => s.shopId === shopId)?.connected : (await api.supplyAccess(shopId, true)).connected;
      if (connected) return onReady();
      setError(tr`Sellerbox «${shopName}» do'konida hali ko'rinmayapti. Xodim saqlanganini tekshirib, bir daqiqadan keyin yana bosing.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  return (
    <dialog ref={ref} className="dialog access" onClose={onClose} aria-labelledby="access-title">
      <div className="dialog__header">
        <h2 id="access-title" className="dialog__title">{tr`Sellerbox'ga bir marta ruxsat bering`}</h2>
        <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
      </div>
      <p className="access__lead">{tr`${purpose === 'reviews' ? tr`Sharhlarga sizning nomingizdan javob yozish` : purpose === 'promos' ? tr`Tovarlaringizni keyingi aksiyaga o'tkazish` : tr`Nakladnoyni sizning nomingizdan yaratish`} uchun Sellerbox «${shopName}» do'konida xodim bo'lishi kerak. Parolingiz so'ralmaydi.`}</p>
      <ol className="invoice-steps">
        <li>
          <strong>{tr`Raqamni nusxalang`}</strong>
          {phone ? (
            <span className="access__phone">
              <b>{phone}</b>
              <button type="button" className="btn btn--secondary" onClick={() => void navigator.clipboard?.writeText(phone).then(() => setCopied(true), () => undefined)}>
                <Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? tr`Nusxalandi` : tr`Nusxalash`}
              </button>
            </span>
          ) : (
            <p>{tr`Raqam Telegram botimizda: «Do'kon ulash» bo'limi.`}</p>
          )}
        </li>
        <li>
          <strong>{tr`Uzum kabinetida «Xodimlar», keyin «Xodimni qo'shish»ni bosing`}</strong>
          <a href="https://seller.uzum.uz/seller/employees" target="_blank" rel="noopener noreferrer" className="text-link">{tr`Xodimlar sahifasini ochish`}</a>
        </li>
        <li>
          <strong>{tr`Rol: ${purpose ? tr`«Menejer»` : tr`«Tovarlarni tayyorlash markazi xodimi»`}`}</strong>
          <p>{tr`${purpose === 'reviews' ? tr`Uzum sharhga javob yozishni faqat shu rolga ochadi.` : purpose === 'promos' ? tr`Aksiyalarni boshqarish shu rolda ochiladi.` : tr`Bu rol faqat nakladnoy bilan ishlaydi, pulingizni ko'rmaydi.`} Istalgan payt o'chirib qo'yasiz.`}</p>
        </li>
      </ol>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <div className="dialog__actions">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void check()}>
          {busy ? tr`Tekshirilmoqda…` : tr`Qo'shdim, davom etish`}
        </button>
      </div>
    </dialog>
  );
}
