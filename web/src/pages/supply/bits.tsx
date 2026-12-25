// Nakladnoy sahifalarining umumiy bo'laklari: sana varag'i, rasmlar, QR nakleyka, dalolatnoma varag'i.
import { tr } from '../../../../domain/i18n.ts';
import qrcode from 'qrcode-generator';
import { Icon, type IconName } from '../../components/Icon.tsx';
import { uzumThumbUrl, type ProductWithStock, type SupplyLine } from '../../../../domain/index.ts';
import { num, variantName } from '../../format.ts';
import { dayNum, monthOf, weekName } from './dates.ts';

export function Leaf({ day, icon, tone, small }: { day?: string | null; icon?: IconName; tone?: 'warn'; small?: boolean }) {
  return (
    <span className={`leaf${small ? ' leaf--small' : ''}${tone ? ` is-${tone}` : ''}`} aria-hidden="true">
      {day ? <><i>{monthOf(day)}</i><b>{dayNum(day)}</b>{!small && <small>{weekName(day)}</small>}</> : <Icon name={icon ?? 'clock'} size={small ? 22 : 34} />}
    </span>
  );
}

/** Map.groupBy eski telefonlarda yo'q. */
export function groupBy<T, K>(list: Iterable<T>, key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of list) {
    const k = key(x);
    const g = m.get(k);
    if (g) g.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export interface Good {
  id: string;
  name: string;
  code: string;
  barcode: string;
  image: string | null;
  qty: number;
  /** null — tannarxi yozilmagan. */
  cost: number | null;
}
export interface GoodsGroup {
  id: string;
  name: string;
  image: string | null;
  items: Good[];
}

/** Nakladnoy qatorlari mahsulot bo'yicha yig'iladi. */
export function goodsOf(products: ProductWithStock[], lines: SupplyLine[]): GoodsGroup[] {
  const qty = new Map(lines.map((l) => [l.variantId, l.quantity]));
  return products
    .map((p) => ({
      id: p.id,
      name: p.name,
      image: p.image,
      items: p.variants.flatMap((v): Good[] => {
        const n = qty.get(v.id);
        return n ? [{ id: v.id, name: p.variants.length > 1 ? variantName(v) : p.name, code: v.code ?? '', barcode: v.barcode ?? '', image: v.image ?? p.image, qty: n, cost: v.pricing.cost }] : [];
      }),
    }))
    .filter((p) => p.items.length);
}

export function Pic({ src }: { src: string | null }) {
  const url = uzumThumbUrl(src);
  return url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <span className="pic-none"><Icon name="box" size={18} /></span>;
}

export function Photos({ goods, max = 4 }: { goods: GoodsGroup[]; max?: number }) {
  const all = [...new Set(goods.flatMap((p) => p.items.map((i) => i.image)))].filter((x) => x !== null);
  const rest = all.length - max;
  if (!all.length) return null;
  return (
    <span className="photos" aria-hidden="true">
      {all.slice(0, max).map((src, i) => (
        <span key={src}><Pic src={src} />{i === max - 1 && rest > 0 && <em>+{num(rest)}</em>}</span>
      ))}
    </span>
  );
}

/** Uzum nakleykasi: o'rtada QR, yonida SKU va shtrixkod. O'lchami haqiqiy nisbatda. */
export function Label({ code, barcode, length, width }: { code: string; barcode: string; length: number; width: number }) {
  const q = qrcode(0, 'M');
  q.addData(barcode || '0');
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <span className="label" style={{ aspectRatio: `${length || 43} / ${width || 25}` }} aria-hidden="true">
      <small>{code}</small>
      <svg viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges"><path d={d} /></svg>
      <b>{barcode}</b>
    </span>
  );
}

export function Sheet({ number }: { number: string }) {
  return (
    <span className="act" aria-hidden="true">
      <span />
      <span><b>{tr`Yuborish dalolatnomasi`}</b><small>№ {number}</small><i /><i /><i /><u>{tr`Imzo`}</u></span>
    </span>
  );
}

export function Box() {
  return (
    <svg className="carton" viewBox="0 0 96 80" aria-hidden="true">
      <path className="carton__side" d="M14 30 48 42v34L14 63z" /><path className="carton__front" d="M82 30 48 42v34l34-13z" />
      <path className="carton__in" d="M14 30 48 19l34 11-34 12z" />
      <path className="carton__item" d="M28 29V13l12-4 12 4v18l-8 5zM46 34V17l11-4 11 4v14l-16 6z" />
      <path className="carton__flap" d="M14 30 4 38l34 12 10-8zM82 30l10 8-34 12-10-8z" />
      <path className="carton__paper" d="M56 53l16-6v13l-16 6z" />
    </svg>
  );
}
