// "Do'kon ulash": Sellerbox raqamini sotuvchining do'koniga menejer qilib qo'shish. Uzumning rasmiy kaliti bilan bo'lmaydigan ishlar
// (taymslot, nakladnoy, aksiya, sharhga javob) shu huquq bilan qilinadi. Do'kon ID'si kalitdan ma'lum, sotuvchi uni yozmaydi.
import { tr } from '../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.ts';
import { CopyPhone } from '../components/CopyPhone.tsx';
import { Icon } from '../components/Icon.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { ErrorBox, SkeletonList } from '../components/ui.tsx';
import { useAsync } from '../hooks.ts';
import { useShop } from '../shop.tsx';

const EMPLOYEES = 'https://seller.uzum.uz/seller/employees';

export function ConnectPage() {
  const state = useAsync(() => api.shopAccess(), []);
  const { locked } = useShop();
  const [fresh, setFresh] = useState<Awaited<ReturnType<typeof api.shopAccess>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const data = fresh ?? state.data;
  const left = data?.shops.filter((s) => !s.connected) ?? [];

  async function check() {
    setBusy(true);
    setNote(null);
    try {
      const r = await api.shopAccess(true);
      setFresh(r);
      const off = r.shops.filter((s) => !s.connected);
      if (off.length) setNote(tr`Hali ko'rinmayapti: ${off.map((s) => s.name).join(', ')}. Kabinetda shu do'kon belgilanganini tekshirib, bir daqiqadan keyin yana bosing.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  return (
    <div className="page connect-page">
      <PageHeader title={tr`Do'kon ulash`} subtitle={tr`Sellerbox raqamini do'koningizga menejer qilib qo'shing. Shunda taymslot, nakladnoy, aksiya va sharhga javobni kabinetga kirmasdan qilasiz.`} />
      {!data ? (
        state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
      ) : (
        <>
          <section className="panel" aria-label={tr`Do'konlar`}>
            <ul role="list" className="link-shops">
              {data.shops.map((s) => (
                <li key={s.shopId}>
                  <Icon name="store" size={20} />
                  <span><b>{s.name}</b><small>{tr`Do'kon ID: ${String(s.uzumShopId)}`}</small></span>
                  <em className={s.connected ? 'is-on' : ''}>{s.connected && <Icon name="check" size={16} />}{s.connected ? tr`Ulangan` : tr`Ulanmagan`}</em>
                </li>
              ))}
              {locked.map((s) => (
                <li key={s.id} className="is-locked">
                  <Icon name="store" size={20} />
                  <span><b>{s.name}</b><small>{tr`Obunaga sig'madi, yopiq`}</small></span>
                  <Link to="/obuna" className="text-link">{tr`Ochish`}</Link>
                </li>
              ))}
            </ul>
          </section>
          {left.length > 0 ? (
            <section className="panel panel--pad link-how">
              <h2>{tr`Qanday ulanadi`}</h2>
              <ol className="invoice-steps">
                <li>
                  <strong>{tr`Raqamni nusxalang`}</strong>
                  <CopyPhone phone={data.phone} />
                </li>
                <li>
                  <strong>{tr`Uzum kabinetida «Xodimlar», keyin «Xodimni qo'shish»ni bosing`}</strong>
                  <a href={EMPLOYEES} target="_blank" rel="noopener noreferrer" className="text-link">{tr`Xodimlar sahifasini ochish`}</a>
                </li>
                <li>
                  <strong>{tr`Raqamni qo'ying, rolga «Menejer»ni tanlang`}</strong>
                  <p>{tr`Faqat taymslot va nakladnoy kerak bo'lsa, «Tovarlarni tayyorlash markazi xodimi» roli yetadi: u pulingizni ko'rmaydi.`}</p>
                </li>
                <li>
                  <strong>{left.length > 1 ? tr`Shu do'konlarni belgilab, saqlang: ${left.map((s) => s.name).join(', ')}` : tr`«${left[0]!.name}» do'konini belgilab, saqlang`}</strong>
                </li>
              </ol>
              {note && <p className="notice notice--error" role="alert">{note}</p>}
              <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void check()}>{busy ? tr`Tekshirilmoqda…` : tr`Qo'shdim, tekshirish`}</button>
              <p className="link-safe">{tr`Parolingiz so'ralmaydi. Istalgan payt kabinetdagi «Xodimlar»dan o'chirib qo'yasiz.`}</p>
            </section>
          ) : data.shops.length > 0 && <p className="link-safe">{tr`Ochiq do'konlaringiz ulangan. Sellerbox raqamini kabinetdagi «Xodimlar»dan o'chirsangiz, taymslot qidirish va boshqa ishlar to'xtaydi.`}</p>}
        </>
      )}
    </div>
  );
}
