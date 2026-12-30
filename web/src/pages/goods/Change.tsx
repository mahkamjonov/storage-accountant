// Foyda nega o'zgardi: ikki davr foydasi, sabablari (yig'indisi farqqa aniq teng) va tanlangan sabab qaysi tovar yoki xarajatdan ekani.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { outsideIn, type Change, type ChangeId, type ChangePart, type Good, type MoneyReport, type ProfitChange } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { compactMoney, money, num } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { CHARGES } from '../money/terms.ts';
import { More, useMore } from './More.tsx';
import { CHANGES } from './states.ts';

export interface Pair {
  now: MoneyReport;
  before: MoneyReport;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${money(n)}`;
const tone = (n: number, guess: boolean) => `mb-num${guess ? '' : n < 0 ? ' is-loss' : ' is-gain'}`;

export function Two({ rows, guess, className = '' }: { rows: { label: string; value: number; text: string }[]; guess?: boolean; className?: string }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9);
  return (
    <dl className={`gd-two ${className}`}>
      {rows.map((r) => <div key={r.label} className={guess ? 'is-guess' : r.value < 0 ? 'is-loss' : undefined}><dt>{r.label}</dt><dd className="mb-num">{r.text}</dd><i aria-hidden="true" style={{ width: `${Math.max(1.5, (Math.abs(r.value) / max) * 100)}%` }} /></div>)}
    </dl>
  );
}

export function ChangeCard({ change: c, pair, shop, label, was, stock }: { change: ProfitChange; pair: Pair; shop: string | null; label: string; was: string; stock: Good[] }) {
  const [picked, setPicked] = useState<ChangeId | 'small' | null>(null);
  const more = useMore(5);
  const { now, before } = pair;
  const outside = (r: MoneyReport) => outsideIn(r, shop, r.from, r.to);
  const has = (r: MoneyReport) => r.skus.some((s) => (shop === null || s.shopId === shop) && s.pricedUnits > 0) || outside(r).length > 0 || (r.charges ?? []).some((x) => shop === null || x.shopId === shop);
  // Ikkala davr ham to'liq bo'lsagina solishtiriladi: aks holda yo'q ma'lumot "foyda kamaydi" bo'lib ko'rinardi.
  const ready = now.previous !== null && now.charges !== null && before.charges !== null;
  if (!has(now) && !has(before)) return <section className="mb-card"><h2>{tr`Foyda nega o'zgardi`}</h2><p className="mb-sub">{tr`Bu ikki davrda sotuv ham, xarajat ham bo'lmagan.`}</p></section>;
  if (!ready)
    return (
      <section className="mb-card">
        <h2>{tr`Foyda nega o'zgardi`}</h2>
        <p className="mb-sub">{now.charges === null || (now.previous && before.charges === null) ? tr`Uzum xarajatlari hali to'liq yig'ilmagan. Yig'ilgach, shu yerda chiqadi.` : tr`${was} uchun to'liq ma'lumot yo'q, shuning uchun solishtirib bo'lmaydi. Boshqa muddatni tanlang.`}</p>
      </section>
    );

  const mine = (r: MoneyReport) => r.skus.filter((s) => shop === null || s.shopId === shop);
  const guess = [...mine(now), ...mine(before)].some((s) => s.uzumCost && s.pricedUnits > 0) || [...outside(now), ...outside(before)].some((s) => s.guess);
  const without = mine(now).filter((s) => s.cost === null).reduce((n, s) => n + s.units, 0) + outside(now).filter((s) => s.cost === null).reduce((n, s) => n + s.units, 0);
  const about = guess ? '≈ ' : '';
  const diff = c.now - c.was;
  // Eng kattasining 3 foizidan kichiklari bitta qatorda.
  const top = Math.abs(c.changes[0]?.sum ?? 0);
  const tiny = c.changes.filter((x) => Math.abs(x.sum) < top * 0.03);
  const small = tiny.length > 1 ? tiny : [];
  const rows: { id: ChangeId | 'small'; name: string; sum: number }[] = c.changes.filter((x) => !small.includes(x)).map((x) => ({ id: x.id, name: nameOf(x, c), sum: x.sum }));
  if (small.length) rows.push({ id: 'small', name: tr`Qolgan kichik sabablar`, sum: small.reduce((n, x) => n + x.sum, 0) });
  const id = rows.some((r) => r.id === picked) ? picked : (rows[0]?.id ?? null);
  const at = c.changes.find((x) => x.id === id);
  const parts = at ? [...at.parts].filter((p) => Math.round(p.sum) !== 0).sort((p, q) => (at.sum < 0 ? p.sum - q.sum : q.sum - p.sum)) : [];

  return (
    <section className="mb-card gd-pair" aria-labelledby="gd-change">
      <div>
        <h2 id="gd-change">{diff === 0 ? tr`Sof foyda o'zgarmadi` : diff < 0 ? tr`Sof foyda ${about}${compactMoney(-diff)} so'm kamaydi` : tr`Sof foyda ${about}${compactMoney(diff)} so'm ko'paydi`}</h2>
        <p className="mb-sub">{tr`Sababni bossangiz, qaysi tovar yoki xarajatdan ekani chiqadi.`}</p>
        <Two guess={guess} rows={[{ label: was, value: c.was, text: tr`${about}${money(c.was)} so'm` }, { label, value: c.now, text: tr`${about}${money(c.now)} so'm` }]} />
        <div className="gd-why" role="group" aria-label={tr`Foyda o'zgarishining sabablari`}>
          {rows.map((r) => (
            <button key={r.id} type="button" aria-pressed={r.id === id} onClick={() => { setPicked(r.id); more.setLimit(more.short); }}>
              <span>{r.name}</span>
              <b className={tone(r.sum, guess)}>{signed(r.sum)}</b>
              <span className={`gd-axis${guess ? ' is-guess' : ''}`} aria-hidden="true"><i className={r.sum < 0 ? 'is-down' : undefined} style={{ width: `${Math.max(1, (Math.abs(r.sum) / top) * 50)}%` }} /></span>
            </button>
          ))}
          <p className="gd-total"><span>{tr`Jami o'zgarish`}</span><b className="mb-num">{tr`${signed(diff)} so'm`}</b></p>
        </div>
        {guess && <p className="mb-sub gd-foot">{tr`Taxminiy: ayrim tovarlarning tannarxi Uzumdan olingan.`}</p>}
        {without > 0 && <p className="mb-sub gd-foot">{tr`${num(without)} dona sotuvning tannarxi yozilmagan, hisobga qo'shilmagan.`}</p>}
      </div>
      {id && (
        <div className="gd-who-list">
          <h3>{rows.find((r) => r.id === id)!.name}</h3>
          <p className="mb-sub">{tr`Har biri sof foydani qanchaga o'zgartirgan, so'm`}</p>
          <ul className="gd-list" role="list">
            {id === 'small'
              ? small.map((x) => <li key={x.id} className="is-plain"><span><b>{nameOf(x, c)}</b></span><b className={tone(x.sum, guess)}>{signed(x.sum)}</b></li>)
              : id === 'outside'
                ? <li className="is-plain"><span><b>{tr`Uzumdan tashqari sotuv`}</b><small>{tr`${money(outside(before).reduce((n, s) => n + s.revenue, 0))} so'mlik savdo edi, ${money(outside(now).reduce((n, s) => n + s.revenue, 0))} so'm bo'ldi`}</small></span><b className={tone(at!.sum, guess)}>{signed(at!.sum)}</b></li>
              : id === 'own'
                ? <li className="is-plain"><span><b>{tr`Mening xarajatlarim`}</b><small>{tr`Moliya sahifasida o'zingiz yozgansiz`}</small></span><b className={tone(at!.sum, guess)}>{signed(at!.sum)}</b></li>
                : parts.slice(0, more.limit).map((p) => <Part key={'good' in p ? p.good.key : `${p.kind}${p.shopId}`} id={at!.id} part={p} guess={guess} stock={stock} />)}
          </ul>
          {parts.length > 0 && 'good' in parts[0]! && <More total={parts.length} state={more} />}
        </div>
      )}
    </section>
  );
}

/** Son kamaysa ham foyda ko'payishi mumkin (zarariga sotilgani kamaygan) va aksincha: unda "ko'proq sotildi" yolg'on bo'lardi. */
function nameOf(x: Change, c: ProfitChange): string {
  if (x.id === 'units' && Math.sign(c.units.now - c.units.was) !== Math.sign(x.sum)) return tr`Sotuv soni o'zgardi`;
  return CHANGES[x.id][x.sum > 0 ? 0 : 1];
}

function Part({ id, part: p, guess, stock }: { id: ChangeId; part: ChangePart; guess: boolean; stock: Good[] }) {
  const { shops } = useShop();
  const sum = <b className={tone(p.sum, guess)}>{signed(p.sum)}</b>;
  if (!('good' in p)) {
    const shop = p.shopId ? shops.find((s) => s.id === p.shopId)?.name : null;
    return (
      <li>
        <span className="mb-tile"><Icon name={p.kind === 'ads' ? 'chart' : p.kind === 'withdrawal' ? 'wallet' : 'box'} size={21} /></span>
        <span><b>{CHARGES[p.kind].name}</b><small>{shop && shops.length > 1 && `${shop} · `}{tr`${money(p.was)} so'm edi, ${money(p.now)} so'm bo'ldi`}</small></span>
        {sum}
      </li>
    );
  }
  const now = stock.find((g) => g.key === p.good.key);
  return (
    <li>
      <Thumb src={p.good.image} />
      <span>
        <b className="gd-cut">{p.good.name}</b>
        <small>
          {id === 'units' ? tr`${num(p.was)} dona sotilgan edi, ${num(p.now)} dona sotildi` : tr`1 donaga ${money(p.was)} so'm edi, ${money(p.now)} so'm bo'ldi`}
          {id === 'units' && p.sum < 0 && now && now.now <= 0 && <> · <span className="is-loss">{tr`Uzumda tugagan`}</span></>}
        </small>
      </span>
      {sum}
    </li>
  );
}
