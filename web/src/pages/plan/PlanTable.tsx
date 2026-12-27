// Ta'minlashlar ro'yxati: har SKU bitta qatorda — rasmi, omborimda, Uzumda va jo'natiladigan son.
// Son bo'sh turadi, tavsiya uning ostida: bosilsa yoziladi. O'zidan-o'zi hech narsa yozilmaydi.
import { tr } from '../../../../domain/i18n.ts';
import { useRef, type KeyboardEvent } from 'react';
import type { PlanSettings } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { daysFact, explain, leftFact, overWarning, ownNote, qtyId, skuLabel, stockTone, type PlanGroup, type PlanRow } from './model.ts';

const fullLabel = (r: PlanRow) => [r.product.name, skuLabel(r)].filter(Boolean).join(', ');

/** Enter va ↑ ↓ — keyingi yoki oldingi qatordagi songa. */
function step(e: KeyboardEvent<HTMLInputElement>, by: 1 | -1) {
  const all = [...document.querySelectorAll<HTMLInputElement>('.plan-qty__input')];
  const next = all[all.indexOf(e.currentTarget) + by];
  e.preventDefault();
  if (next) next.focus();
  else if (by === 1) e.currentTarget.blur();
}

/** Bitta kartochka: SKU'lari ko'p bo'lsa nomi tepada bir marta, bitta bo'lsa — qatorning o'zida. */
export function PlanBlock({
  group: g,
  shop,
  settings,
  quietZero,
  why,
  onWhy,
  onQty,
}: {
  group: PlanGroup;
  /** "Barcha do'konlar" ko'rinishida — qaysi do'kondan. */
  shop?: string;
  settings: PlanSettings;
  quietZero: boolean;
  /** Hisobi ochilgan SKU. */
  why: string | null;
  onWhy: (id: string | null) => void;
  onQty: (r: PlanRow, qty: number | null) => void;
}) {
  const many = g.rows.length > 1;
  return (
    <section className="plan-block" aria-label={g.product.name}>
      {many && (
        <h2 className="plan-block__name">
          <span className="clamp-2" title={g.product.name}>{g.product.name}</span>
          {shop && <small>{shop}</small>}
        </h2>
      )}
      {g.rows.map((r) => (
        <PlanLine
          key={r.variant.id}
          row={r}
          name={many ? skuLabel(r) || r.variant.code || g.product.name : g.product.name}
          sub={many ? r.variant.code : [skuLabel(r) || r.variant.code, shop].filter(Boolean).join(' · ')}
          settings={settings}
          quietZero={quietZero}
          open={why === r.variant.id}
          onToggle={() => onWhy(why === r.variant.id ? null : r.variant.id)}
          onQty={(v) => onQty(r, v)}
        />
      ))}
    </section>
  );
}

function PlanLine({
  row: r,
  name,
  sub,
  settings,
  quietZero,
  open,
  onToggle,
  onQty,
}: {
  row: PlanRow;
  name: string;
  sub: string | null | undefined;
  settings: PlanSettings;
  quietZero: boolean;
  open: boolean;
  onToggle: () => void;
  onQty: (v: number | null) => void;
}) {
  /** Esc — maydonga kirilgandagi holat. */
  const before = useRef<number | null>(null);
  const tone = stockTone(r);
  const id = r.variant.id;
  const own = ownNote(r, quietZero);
  const over = overWarning(r, quietZero);
  const applied = r.qty === r.suggested;
  return (
    <div className="plan-line plan-grid">
      <Thumb src={r.variant.image ?? r.product.image} />
      <div className="plan-line__text">
        <span className="plan-line__name" title={name}>{name}</span>
        {sub && <span className="plan-line__sub" title={sub}>{sub}</span>}
        <span className="plan-line__state">
          <span className={tone ? `is-${tone}` : undefined}>{leftFact(r)}</span>
          {r.qty > 0 && r.daysAfter !== null && <span className="plan-line__after">{tr`Jo'natsangiz, ${daysFact(r.daysAfter)}`}</span>}
        </span>
      </div>
      <div className="plan-num">
        <small className="plan-num__label">{tr`Omborimda`}</small>
        <b className={r.own === 0 ? 'is-zero' : undefined}>{num(r.own)}</b>
        {own && <span className="is-warn">{own}</span>}
      </div>
      <div className="plan-num">
        <small className="plan-num__label">{tr`Uzumda`}</small>
        <b className={r.onSale === 0 ? 'is-zero' : undefined}>{num(r.onSale)}</b>
        {r.transit > 0 && <span>{tr`Yo'lda ${num(r.transit)} ta`}</span>}
      </div>
      <div className="plan-qty">
        <label className="plan-num__label" htmlFor={qtyId(id)}>{tr`Jo'natiladi`}</label>
        <input
          id={qtyId(id)}
          className={`plan-qty__input${r.qty > 0 ? ' is-filled' : ''}${over ? ' is-over' : ''}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          placeholder={tr`Nechta?`}
          aria-label={tr`${fullLabel(r)}: nechta jo'natiladi`}
          aria-describedby={over ? `plan-over-${id}` : undefined}
          value={r.qty || ''}
          onFocus={(e) => {
            before.current = r.typed ? r.qty : null;
            e.currentTarget.select();
          }}
          onChange={(e) => onQty(Number(e.target.value.replace(/\D/g, '').slice(0, 6)))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') step(e, 1);
            if (e.key === 'ArrowUp') step(e, -1);
            if (e.key === 'Escape') onQty(before.current);
          }}
        />
        {r.suggested > 0 && (
          <div className="plan-tip">
            <button type="button" className={`plan-tip__set${applied ? ' is-applied' : ''}`} aria-label={tr`${fullLabel(r)}: tavsiya qilingan ${num(r.suggested)} tani yozish`} onClick={() => onQty(r.suggested)}>
              {applied && <Icon name="check" size={14} />}
              {tr`Tavsiya ${num(r.suggested)} dona`}
            </button>
            <button type="button" className="plan-tip__why" aria-expanded={open} aria-controls={`plan-why-${id}`} aria-label={tr`${fullLabel(r)}: nega ${num(r.suggested)} ta`} title={tr`Nega?`} onClick={onToggle}>
              <span>?</span>
            </button>
          </div>
        )}
        {over && <p className="plan-qty__over" id={`plan-over-${id}`}>{over}</p>}
      </div>
      {open && r.suggested > 0 && (
        <p className="plan-explain" id={`plan-why-${id}`}>
          {explain(r, settings)}
        </p>
      )}
    </div>
  );
}
