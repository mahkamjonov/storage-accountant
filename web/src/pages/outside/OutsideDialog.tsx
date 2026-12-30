// Uzumdan tashqari sotuv — Ombor ustidagi oyna: tovar, soni, narxi, qayerda va qaysi kuni. Ombordan ayiriladi, puli Moliyaga qo'shiladi.
// Ko'rinishi "Omborga qo'shish" bilan bir xil. Faqat omborda bor SKU'lar chiqadi; tanlangani qidiruvda ham yo'qolmaydi.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { CHANNEL_LABEL, SALE_CHANNELS, todayIso, type ProductWithStock, type SaleChannel, type VariantWithStock } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { DayField } from '../../components/Calendar.tsx';
import { Icon } from '../../components/Icon.tsx';
import { matchesVariant } from '../../components/ProductPicker.tsx';
import { useToast } from '../../components/Toast.tsx';
import { Empty, Thumb } from '../../components/ui.tsx';
import { money, num, variantName } from '../../format.ts';
import { activeVariants } from '../products/model.ts';

interface Line {
  qty: string;
  price: string;
}

const CHANNEL_KEY = 'sellerbox.outside.channel';
const digits = (s: string, max: number) => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, max);
/** Ro'yxat uzun bo'lsa — qidiruv: oyna qotib qolmasin. */
const SHOWN = 60;

function lastChannel(): SaleChannel {
  try {
    return SALE_CHANNELS.find((c) => c === localStorage.getItem(CHANNEL_KEY)) ?? 'instagram';
  } catch {
    return 'instagram';
  }
}

export function OutsideDialog({ products, first, shopName, onClose }: { products: ProductWithStock[]; first?: string; shopName?: (id: string) => string | undefined; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<Record<string, Line>>(first ? { [first]: { qty: '1', price: '' } } : {});
  const [channel, setChannel] = useState(lastChannel);
  const [day, setDay] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Yangi tanlangan SKU: chizilgach, kursor uning narxiga o'tadi. */
  const [focus, setFocus] = useState<string | null>(first ?? null);

  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    if (!first && window.matchMedia('(pointer: fine)').matches) search.current?.focus();
  }, [first]);
  useEffect(() => {
    if (!focus) return;
    document.getElementById(`outside-price-${focus}`)?.focus();
    setFocus(null);
  }, [focus]);

  const all = products.flatMap((p) => activeVariants(p).filter((v) => v.stock.own > 0).map((v) => ({ p, v })));
  const picked = all.filter(({ v }) => lines[v.id]);
  const found = all.filter(({ p, v }) => lines[v.id] || matchesVariant(p, v, query));
  // Tarixdan ochilganda shu tovar tepada.
  const list = first ? [...found].sort((a, b) => Number(b.v.id === first) - Number(a.v.id === first)) : found;
  const shown = list.filter(({ v }, i) => i < SHOWN || lines[v.id]);
  const filled = picked.filter(({ v }) => Number(lines[v.id]!.qty) > 0);
  const units = filled.reduce((n, { v }) => n + Number(lines[v.id]!.qty), 0);
  const sum = filled.reduce((n, { v }) => n + Number(lines[v.id]!.qty) * Number(lines[v.id]!.price), 0);
  const priced = filled.length > 0 && filled.every(({ v }) => Number(lines[v.id]!.price) > 0);
  const date = day ?? todayIso();

  const update = (id: string, patch: Partial<Line>) => {
    setError(null);
    setLines((x) => ({ ...x, [id]: { qty: '1', price: '', ...x[id], ...patch } }));
  };
  const remove = (id: string) => setLines(({ [id]: _, ...rest }) => rest);

  async function save() {
    if (!priced || saving) return;
    setSaving(true);
    setError(null);
    try {
      const { movements } = await api.recordBatch({ type: 'sold', channel, date, items: filled.map(({ v }) => ({ variantId: v.id, quantity: Number(lines[v.id]!.qty), price: Number(lines[v.id]!.price) })) });
      try {
        localStorage.setItem(CHANNEL_KEY, channel);
      } catch {
        // xotira yopiq bo'lsa, keyingi safar yana tanlanadi
      }
      onClose();
      toast.show({
        tone: 'ok',
        message: tr`${num(units)} dona sotildi, ${money(sum)} so'm Moliyaga qo'shildi`,
        action: {
          label: tr`Qaytarish`,
          run: async () => {
            await api.voidBatch(movements.map((m) => m.id));
            return tr`Avvalgi holatga qaytarildi`;
          },
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog receive-dialog outside" aria-labelledby="outside-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && !saving && !picked.length && onClose()}>
      <div className="receive-dialog__top">
        <div className="dialog__header">
          <h2 id="outside-title" className="dialog__title">{tr`Uzumdan tashqari sotuv`}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr`Yopish`}><Icon name="close" size={20} /></button>
        </div>
        <p className="outside__about">{tr`O'zingiz sotgan tovar omboringizdan ayiriladi, puli va foydasi Moliyaga qo'shiladi.`}</p>
        {all.length > 0 && (
          <label className="search">
            <Icon name="search" size={20} className="search__icon" />
            <span className="visually-hidden">{tr`Qidirish`}</span>
            <input ref={search} type="search" value={query} placeholder={tr`Sotilgan tovar nomi, rangi yoki artikuli`} autoComplete="off" enterKeyHint="search" onChange={(e) => setQuery(e.target.value)} />
          </label>
        )}
      </div>

      <div className="receive-dialog__list">
        {all.length === 0 ? (
          <Empty title={tr`Omboringizda tovar yo'q`}>{tr`Avval "Omborga qo'shish" orqali qo'lingizdagi tovar sonini yozing.`}</Empty>
        ) : shown.length === 0 ? (
          <Empty title={tr`"${query}" omboringizda topilmadi`}>{tr`Faqat omboringizda bor tovarlar chiqadi.`}</Empty>
        ) : (
          <ul className="receive-list" role="list">
            {shown.map(({ p, v }) => <Row key={v.id} p={p} v={v} shop={shopName?.(p.shopId)} line={lines[v.id]} onAdd={() => { update(v.id, {}); setFocus(v.id); }} onChange={(patch) => update(v.id, patch)} onRemove={() => remove(v.id)} />)}
            {list.length > shown.length && <li className="outside__rest">{tr`Yana ${num(list.length - shown.length)} ta SKU bor. Nomini yozib toping.`}</li>}
          </ul>
        )}
      </div>

      {all.length > 0 && (
        <div className="receive-dialog__foot outside__foot">
          {picked.length > 0 && (
            <>
              <fieldset className="outside__where">
                <legend>{tr`Qayerda sotildi`}</legend>
                <div className="mb-chips">
                  {SALE_CHANNELS.map((c) => <label key={c}><input type="radio" name="outside-channel" checked={channel === c} onChange={() => setChannel(c)} />{CHANNEL_LABEL[c]}</label>)}
                </div>
              </fieldset>
              <span className="receive-date">{tr`Sotilgan kuni`}<DayField className="receive-date__day" label={tr`Sotilgan kuni`} value={date} max={todayIso()} onChange={(d) => setDay(d === todayIso() ? null : d)} /></span>
            </>
          )}
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <button type="button" className="btn btn--primary receive-save" disabled={!priced || saving} onClick={() => void save()}>
            {saving ? tr`Saqlanmoqda…` : !filled.length ? tr`Tovarni tanlang` : !priced ? tr`Narxini yozing` : tr`Saqlash: ${num(units)} dona, ${money(sum)} so'm`}
          </button>
        </div>
      )}
    </dialog>
  );
}

function Row({ p, v, shop, line, onAdd, onChange, onRemove }: { p: ProductWithStock; v: VariantWithStock; shop?: string; line?: Line; onAdd: () => void; onChange: (patch: Partial<Line>) => void; onRemove: () => void }) {
  const n = Number(line?.qty) || 0;
  const { own } = v.stock;
  const sku = activeVariants(p).length > 1 || v.attributes.length ? variantName(v) : '';
  const name = [p.name, sku].filter(Boolean).join(', ');
  return (
    <li className={`receive-row${line ? ' is-added' : ''}`}>
      <Thumb src={v.image ?? p.image} />
      <span className="receive-row__text">
        <span className={`receive-row__name ${sku ? 'outside__cut' : 'clamp-2'}`}>{p.name}</span>
        {sku && <span className="outside__sku">{sku}</span>}
        <span className="receive-row__meta">
          {shop && `${shop} · `}
          {n > 0 ? <>{tr`Omborda ${num(own)}, qoladi `}<b>{num(own - n)}</b></> : tr`Omborda ${num(own)}`}
        </span>
      </span>
      {line ? (
        <span className="stepper">
          <button type="button" className="stepper__btn" onClick={() => (n <= 1 ? onRemove() : onChange({ qty: String(n - 1) }))} aria-label={n <= 1 ? tr`${name}: olib tashlash` : tr`${name}: bitta kamaytirish`}><Icon name={n <= 1 ? 'trash' : 'minus'} size={16} /></button>
          <input
            className="stepper__input"
            inputMode="numeric"
            autoComplete="off"
            aria-label={tr`${name}: nechta sotildi`}
            value={line.qty}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={() => n === 0 && onRemove()}
            onChange={(e) => {
              const qty = digits(e.target.value, 6);
              onChange({ qty: Number(qty) > own ? String(own) : qty });
            }}
          />
          <button type="button" className="stepper__btn" disabled={n >= own} onClick={() => onChange({ qty: String(n + 1) })} aria-label={tr`${name}: bitta ko'paytirish`}><Icon name="plus" size={16} /></button>
        </span>
      ) : (
        <button type="button" className="receive-add" onClick={onAdd} aria-label={tr`${name}: tanlash`}><Icon name="plus" size={20} /></button>
      )}
      {line && (
        <label className="receive-cost">{tr`Narxi, 1 dona`}
          <input id={`outside-price-${v.id}`} className="stock-input" inputMode="numeric" autoComplete="off" placeholder={tr`so'm`} value={line.price ? money(Number(line.price)) : ''} onChange={(e) => onChange({ price: digits(e.target.value, 9) })} />
        </label>
      )}
    </li>
  );
}
