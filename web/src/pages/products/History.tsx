// Tovar tarixi: SKU bosilganda yondan (telefonda pastdan) chiqadi. Nima, qachon va nega o'zgargani hamda shundan keyin nechta qolgani.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { CHANNEL_LABEL, isOutside, isVoided, movementEffect, movementTitle, runningStock, type Movement, type ProductWithStock, type VariantWithStock } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon, type IconName } from '../../components/Icon.tsx';
import { ErrorBox, SkeletonList, Thumb } from '../../components/ui.tsx';
import { money, num, variantName } from '../../format.ts';
import { useAsync } from '../../hooks.ts';
import { dayText } from '../supply/dates.ts';

type Place = 'own' | 'uzum';
const STEP = 200;
const signed = (n: number) => (n > 0 ? `+${num(n)}` : `−${num(-n)}`);

function iconOf(m: Movement): IconName {
  if (m.type === 'to_uzum') return 'truck';
  if (m.type === 'received') return 'home';
  if (m.type === 'sold') return 'sold';
  if (m.type === 'returned') return 'returned';
  return m.type === 'adjustment' && m.source === 'uzum' ? 'sync' : m.type === 'adjustment' ? 'edit' : 'box';
}

export function History({ product: p, variant: v, uzum, onSell, onClose }: { product: ProductWithStock; variant: VariantWithStock; uzum: boolean; onSell?: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [place, setPlace] = useState<Place>('own');
  const [limit, setLimit] = useState(STEP);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Qoldiq ham tarix bilan birga so'raladi: ikkalasi bir paytniki bo'lsin.
  const state = useAsync(async () => {
    const parts = await Promise.all(Array.from({ length: limit / STEP }, (_, i) => api.movements({ variantId: v.id, limit: STEP, offset: i * STEP })));
    return { moves: parts.flatMap((x) => x.movements), more: parts.at(-1)!.hasMore };
  }, [v.id, limit]);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const single = p.variants.filter((x) => !x.archived).length <= 1 && !v.attributes.length;
  const moves = state.data?.moves ?? [];
  const after = runningStock(moves, v.stock[place], place);
  const rows = moves.filter((m) => movementEffect(m)[place] !== 0);

  async function undo(m: Movement) {
    setBusy(true);
    setError(null);
    try {
      await api.voidMovement(m.id);
      setAsking(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const why = (m: Movement) =>
    [
      isOutside(m) ? CHANNEL_LABEL[m.channel!] : '',
      isOutside(m) && m.price !== null ? (m.quantity > 1 ? tr`${money(m.price)} so'mdan, jami ${money(m.price * m.quantity)} so'm` : tr`${money(m.price)} so'm`) : '',
      m.type === 'adjustment' && m.source === 'manual' && m.countedQuantity !== null ? tr`${num(m.countedQuantity)} ta deb yozilgan` : '',
      m.source === 'uzum' && m.type !== 'adjustment' ? m.sourceLabel : '',
      m.note,
    ].filter(Boolean).join(' · ');

  let day = '';
  return (
    <dialog ref={ref} className="mb-drawer hist" aria-labelledby="hist-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
      <header>
        <h2 id="hist-title">{tr`Tovar tarixi`}</h2>
        <button type="button" aria-label={tr`Yopish`} onClick={() => ref.current?.close()}><Icon name="close" size={20} /></button>
      </header>
      <div className="mb-drawer__body">
        <div className="hist-sku">
          <Thumb src={v.image ?? p.image} />
          <div><b>{single ? p.name : variantName(v)}</b><small>{[single ? '' : p.name, v.code].filter(Boolean).join(' · ')}</small></div>
        </div>
        <div className="hist-places" role="group" aria-label={tr`Qayerdagi o'zgarishlar`}>
          {([['own', tr`Omborimda`, v.stock.own], ...(uzum ? [['uzum', v.transit ? tr`Uzumda va yo'lda` : tr`Uzumda`, v.stock.uzum] as const] : [])] as const).map(([id, name, n]) => (
            <button key={id} type="button" aria-pressed={place === id} onClick={() => { setPlace(id); setAsking(null); setError(null); }}><span>{name}</span><b className="mb-num">{tr`${num(n)} dona`}</b></button>
          ))}
        </div>
        {place === 'own' && onSell && v.stock.own > 0 && <button type="button" className="btn btn--secondary btn--lg" onClick={onSell}><Icon name="sold" size={18} />{tr`Uzumdan tashqari sotuv`}</button>}
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        {!state.data ? (
          state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={4} />
        ) : rows.length === 0 && !state.data.more ? (
          <p className="mb-none">{place === 'own' ? tr`Omboringizda bu tovarning soni hali o'zgarmagan.` : tr`Uzumda bu tovarning soni hali o'zgarmagan.`}</p>
        ) : (
          <ul className="hist-list" role="list">
            {rows.map((m) => {
              const n = movementEffect(m)[place];
              const off = isVoided(m);
              const left = after.get(m.id);
              const first = m.date !== day;
              day = m.date;
              return (
                <li key={m.id} className={off ? 'is-off' : undefined}>
                  {first && <h3>{dayText(m.date)}</h3>}
                  <div className="hist-row">
                    <span className="mb-tile"><Icon name={iconOf(m)} size={20} /></span>
                    <span className="hist-row__text">
                      <b>{movementTitle(m)}</b>
                      {off ? <small>{tr`Bekor qilingan`}</small> : why(m) && <small>{why(m)}</small>}
                      {!off && m.source === 'manual' && asking !== m.id && <button type="button" className="hist-undo" onClick={() => { setAsking(m.id); setError(null); }}>{tr`Bekor qilish`}</button>}
                    </span>
                    <span className="hist-row__n mb-num"><b className={n > 0 && !off ? 'is-in' : undefined}>{signed(n)}</b>{!off && left !== undefined && <small>{tr`${num(left)} dona bo'ldi`}</small>}</span>
                  </div>
                  {asking === m.id && !off && (
                    <div className="hist-ask">
                      <span>{tr`Bekor qilinsa, ${num(v.stock[place] - n)} dona bo'ladi.`}</span>
                      <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => void undo(m)}>{tr`Ha, bekor qilish`}</button>
                      <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => setAsking(null)}>{tr`Yo'q`}</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {state.data?.more && <button type="button" className="btn btn--secondary btn--lg" onClick={() => setLimit((x) => x + STEP)}>{tr`Oldingilarini ko'rsatish`}</button>}
      </div>
    </dialog>
  );
}
