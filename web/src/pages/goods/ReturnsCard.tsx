// Qaytarishlar: ikki davr foizi, sabablari va qaysi tovarlar qaytgani. Sabab bosilsa — shu sabab bilan qaytganlari va maslahat.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { goodsOf, manyReturns, returnRate, type MoneyReport, type ReturnCause } from '../../../../domain/index.ts';
import { Thumb } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { Two, type Pair } from './Change.tsx';
import { More, useMore } from './More.tsx';
import { CAUSE, causeRows } from './states.ts';

const percent = (n: number) => `${num(Math.round(n * 10) / 10)}%`;

export function ReturnsCard({ pair, shop, label, was }: { pair: Pair; shop: string | null; label: string; was: string }) {
  const { can, closed } = useShop();
  const [picked, setPicked] = useState<ReturnCause | null>(null);
  const more = useMore(4);
  const sum = (r: MoneyReport) => goodsOf(r.skus, shop, null, 1).reduce((t, g) => ({ issued: t.issued + g.issued, returned: t.returned + g.returned }), { issued: 0, returned: 0 });
  const goods = goodsOf(pair.now.skus, shop, null, 1);
  const now = sum(pair.now);
  const rate = returnRate(now);
  const title = tr`Tovarlar nega qaytarilgan`;
  const missing = pair.now.skus.some((s) => (shop === null || s.shopId === shop) && s.missing > 0);
  if (rate === null || now.returned === 0)
    return (
      <section className="mb-card">
        <h2>{title}</h2>
        <p className="mb-sub">{rate === null ? (missing ? tr`Bu davr uchun qaytarish ma'lumoti hali yig'ilmagan. Uzum yangilangach, avtomatik chiqadi.` : tr`Bu davrda xaridorga tovar berilmagan.`) : tr`Xaridorlar olgan ${num(now.issued)} donadan bittasi ham qaytmagan.`}</p>
      </section>
    );
  const before = pair.now.previous ? sum(pair.before) : null;
  const wasRate = before && returnRate(before);
  const totals: Partial<Record<ReturnCause, number>> = {};
  for (const g of goods) for (const [c, n] of Object.entries(g.causes) as [ReturnCause, number][]) totals[c] = (totals[c] ?? 0) + n;
  const causes = causeRows(totals);
  const max = Math.max(1, ...causes.map((c) => c.n));
  const cause = causes.some((c) => c.id === picked) ? picked : null;
  const count = (g: (typeof goods)[number]) => (cause ? (g.causes[cause] ?? 0) : g.returned);
  const rows = goods.filter((g) => count(g) > 0).sort((a, b) => count(b) - count(a) || b.returned / b.issued - a.returned / a.issued);
  const unknown = now.returned - causes.reduce((n, c) => n + c.n, 0);
  const pick = (c: ReturnCause | null) => {
    setPicked(c);
    more.setLimit(more.short);
  };
  return (
    <section className="mb-card gd-pair" aria-labelledby="gd-returns">
      <div>
        <h2 id="gd-returns">{title}</h2>
        <p className="mb-sub">{tr`Xaridorlar ${num(now.issued)} dona olgan, ${num(now.returned)} tasini qaytargan`}{missing && ` ${tr`(ma'lumot hali to'liq emas)`}`}</p>
        <Two className="is-back" rows={[...(wasRate !== null ? [{ label: was, value: wasRate, text: percent(wasRate) }] : []), { label, value: rate, text: percent(rate) }]} />
        <div className="gd-why is-causes" role="group" aria-label={tr`Qaytarish sabablari`}>
          {causes.map((c) => (
            <button key={c.id} type="button" aria-pressed={cause === c.id} onClick={() => pick(cause === c.id ? null : c.id)}>
              <span>{CAUSE[c.id].label}</span>
              <b className="mb-num">{tr`${num(c.n)} dona`}</b>
              <span className="gd-axis is-one" aria-hidden="true"><i className={c.id === 'none' ? 'is-mute' : undefined} style={{ width: `${(c.n / max) * 100}%` }} /></span>
            </button>
          ))}
        </div>
        {unknown > 0 && <p className="mb-sub gd-foot">{tr`${num(unknown)} donasining sababi hali Uzumdan olinmagan.`}</p>}
      </div>
      <div className="gd-who-list">
        <div className="mb-bar"><h3>{cause ? CAUSE[cause].label : tr`Qaysi tovarlar qaytarilgan`}</h3>{cause && <button type="button" className="mb-link" onClick={() => pick(null)}>{tr`Hamma sabablar`}</button>}</div>
        <p className="mb-sub">
          {cause ? CAUSE[cause].tip : tr`Foiz: xaridor olganlaridan nechtasi qaytgani`}
          {(cause === 'quality' || cause === 'none') && can('sharhlar') && !closed.includes('sharhlar') && <> <Link to="/sharhlar?bolim=norozi" className="text-link">{tr`Sharhlardagi shikoyatlar`}</Link></>}
        </p>
        <ul className="gd-list" role="list">
          {rows.slice(0, more.limit).map((g) => (
            <li key={g.key}>
              <Thumb src={g.image} />
              <span><b className="gd-cut">{g.name}</b><small>{tr`${num(g.issued)} donadan ${num(g.returned)} tasi qaytgan`}</small></span>
              <b className={`mb-num${!cause && manyReturns(g) ? ' is-loss' : ''}`}>{cause ? tr`${num(count(g))} dona` : percent((g.returned / Math.max(1, g.issued)) * 100)}</b>
            </li>
          ))}
        </ul>
        <More total={rows.length} state={more} />
      </div>
    </section>
  );
}
