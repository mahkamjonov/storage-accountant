// Ombor, Moliya va Tovarlar tahlili qaysi do'kon(lar)dan: bitta do'kon yoki barchasi.
// Yuqorida marketplace logolari (gorizontal); bosilganda o'sha marketplace'dagi do'konlar chiqadi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ShopWithStats } from '../../../domain/index.ts';
import { useShopCounts, type ShopCount } from '../searches.tsx';
import { useShop } from '../shop.tsx';
import { num } from '../format.ts';
import { Icon } from './Icon.tsx';

interface Marketplace {
  id: 'uzum' | 'ozon' | 'wildberries';
  name: string;
  /** Plitkadagi qisqa nom. */
  short: string;
  logo: string;
  /** Hozircha faqat Uzum ulanadi; qolganlari — tez orada. */
  shopsOf: (shops: ShopWithStats[]) => ShopWithStats[] | null;
}

export const MARKETPLACES: Marketplace[] = [
  { id: 'uzum', name: 'Uzum Market', short: 'Uzum', logo: '/marketplaces/uzum.png', shopsOf: (shops) => shops.filter((s) => s.uzumShopId != null) },
  { id: 'ozon', name: 'Ozon', short: 'Ozon', logo: '/marketplaces/ozon.png', shopsOf: () => null },
  { id: 'wildberries', name: 'Wildberries', short: 'Wildberries', logo: '/marketplaces/wildberries.png', shopsOf: () => null },
];

export function marketplaceLogo(shop: ShopWithStats | null): string | null {
  return shop?.uzumShopId != null ? MARKETPLACES[0]!.logo : null;
}

export function ScopePicker() {
  const { shops, locked, shop, select, allShops, setAllShops } = useShop();
  const counts = useShopCounts();
  const [open, setOpen] = useState(false);
  const [market, setMarket] = useState<Marketplace['id']>('uzum');
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  if (!shop) return null;
  const logo = marketplaceLogo(shop);
  const current = MARKETPLACES.find((m) => m.id === market)!;
  const list = current.shopsOf(shops);

  function choose(id: string | null) {
    if (id === null) setAllShops(true);
    else {
      setAllShops(false);
      if (id !== shop!.id) select(id);
    }
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="scope-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
        {!allShops && logo ? <img src={logo} alt="" className="scope-btn__logo" /> : <Icon name="store" size={16} />}
        <span className="scope-btn__name">{allShops ? tr`Barcha do'konlar` : shop.name}</span>
        <Icon name="expand" size={14} className="scope-btn__chevron" />
      </button>

      <dialog ref={ref} className="dialog shop-dialog" onClose={() => setOpen(false)} onCancel={() => setOpen(false)} aria-labelledby="scope-title">
        <div className="dialog__header">
          <h2 id="scope-title" className="dialog__title">{tr`Do'konni tanlang`}</h2>
          <button type="button" className="icon-btn" aria-label={tr`Yopish`} onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>

        <div className="markets" role="tablist" aria-label={tr`Marketplace`}>
          {MARKETPLACES.map((m) => {
            const count = m.shopsOf(shops)?.length ?? 0;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={market === m.id}
                className={`market${market === m.id ? ' is-active' : ''}${count ? '' : ' is-off'}`}
                onClick={() => setMarket(m.id)}
              >
                <img src={m.logo} alt="" className="market__logo" />
                <span className="market__name">{m.short}</span>
                <span className="market__meta">{count ? tr`${count} ta do'kon` : tr`Tez orada`}</span>
              </button>
            );
          })}
        </div>

        {list && list.length > 0 ? (
          <ul className="list scope-list" role="list">
            {list.length > 1 && (
              <li>
                <ScopeOption title={tr`Barcha do'konlar`} current={allShops} onClick={() => choose(null)} />
              </li>
            )}
            {list.map((s) => (
              <li key={s.id}>
                <ScopeOption title={s.name} note={slotNote(counts.get(s.id))} current={!allShops && s.id === shop.id} onClick={() => choose(s.id)} />
              </li>
            ))}
            {market === 'uzum' && locked.map((s) => (
              <li key={s.id}>
                <Link to="/obuna" className="row row--button shop-option is-locked" onClick={() => setOpen(false)}>
                  <span className="row__main">
                    <span className="row__title">{s.name}</span>
                    <span className="row__meta">{tr`Obunaga sig'madi, yopiq`}</span>
                  </span>
                  <Icon name="chevron" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="scope-empty">{tr`${current.name} hali ulanmagan. Tez orada qo'shiladi.`}</p>
        )}
      </dialog>
    </>
  );
}

const slotNote = (c?: ShopCount) =>
  !c ? undefined
  : c.active && c.found ? tr`Taymslot: ${num(c.active)} ta qidirilmoqda, ${num(c.found)} ta topildi`
  : c.active ? tr`${num(c.active)} ta taymslot qidirilmoqda`
  : tr`${num(c.found)} ta taymslot topildi`;

function ScopeOption({ title, note, current, onClick }: { title: string; note?: string; current: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`row row--button shop-option${current ? ' is-current' : ''}`} onClick={onClick} aria-current={current}>
      <span className="row__main">
        <span className="row__title">{title}</span>
        {note && <span className="row__meta">{note}</span>}
      </span>
      {current && <Icon name="check" size={20} />}
    </button>
  );
}
