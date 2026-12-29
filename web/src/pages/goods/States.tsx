// Tovarlar holati: chapda guruhlar, o'ngda tanlangan guruhning tovarlari. Tovar bosilsa — 1 dona hisobi va SKU'lari.
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { goodState, manyReturns, type Good, type GoodState } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Thumb } from '../../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../../format.ts';
import { useShop } from '../../shop.tsx';
import { taxText, type Tax } from '../../tax.ts';
import { More, useMore } from './More.tsx';
import { STATES, type Group } from './states.ts';

const GROUPS: Group[] = ['all', 'out', 'low', 'slow', 'returns', 'cost'];
const part = (id: GoodState | 'all') => ({ '--c': `var(--color-part-${STATES[id].part})` }) as CSSProperties;
const total = (list: readonly Good[], of: (g: Good) => number) => list.reduce((n, g) => n + of(g), 0);
const about = (guess: boolean) => (guess ? '≈ ' : '');
const known = (g: Good) => g.money.units > 0;
const tenth = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',').replace('-', '−');

/** Guruh tugmasidagi asosiy son va izohi. */
function head(id: Group, list: Good[]): [string, string] {
  const goods = tr`${num(list.length)} ta tovar`;
  const gain = total(list, (g) => g.money.gain);
  const guess = list.some((g) => g.guess);
  switch (id) {
    case 'all': return [list.some(known) ? (gain < 0 && guess ? tr`≈ ${compactMoney(gain)} so'm` : gain < 0 ? tr`${compactMoney(-gain)} so'm zarar` : tr`${about(guess)}${compactMoney(gain)} so'm foyda`) : goods, tr`${goods}, foydasi bo'yicha tartiblangan`];
    case 'out': return [tr`${num(total(list, (g) => g.out))} ta SKU tugagan`, tr`${goods}, 30 kunda ${about(guess)}${compactMoney(gain)} so'm foyda bergan`];
    case 'low': return [goods, gain < 0 ? tr`30 kunda ${compactMoney(total(list, (g) => g.money.revenue))} so'mlik sotilgan, ${compactMoney(-gain)} so'm zarar` : tr`30 kunda ${compactMoney(total(list, (g) => g.money.revenue))} so'mlik sotilgan, sizga ${compactMoney(gain)} so'm qolgan`];
    case 'slow': return [tr`${about(list.some((g) => g.frozenGuess))}${compactMoney(total(list, (g) => g.frozen))} so'mlik tovar`, tr`${goods}, Uzumda ${num(total(list, (g) => g.now))} dona turibdi`];
    case 'returns': return [tr`${num(total(list, (g) => g.issued))} donadan ${num(total(list, (g) => g.returned))} tasi`, tr`${goods}, 30 kunda qaytgan`];
    case 'cost': return [goods, tr`30 kunda ${num(total(list, (g) => g.units))} dona sotilgan`];
  }
}

export function States({ goods, tax }: { goods: Good[]; tax: Tax }) {
  const { can, owner, closed } = useShop();
  const [picked, setPicked] = useState<Group>('all');
  const [open, setOpen] = useState<Good | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const lists = Object.fromEntries(GROUPS.map((id) => [id, goods.filter((g) => id === 'all' || goodState(g) === id).sort((a, b) => (id === 'slow' ? b.frozen - a.frozen || b.now - a.now : id === 'returns' ? b.returned / b.issued - a.returned / a.issued : id === 'cost' ? b.units - a.units : Number(known(b)) - Number(known(a)) || b.money.gain - a.money.gain || b.now - a.now))])) as Record<Group, Good[]>;
  const shown = lists[picked].length ? picked : 'all';
  const s = STATES[shown];
  const allowed = (path: string) => (path.startsWith('/taminot') ? can('taminot') && !closed.includes('taminot') : path === '/narx' ? can('narx') && !closed.includes('narx') : path === '/aksiyalar' ? owner && !closed.includes('aksiyalar') : can('sharhlar') && !closed.includes('sharhlar'));

  function pick(id: Group) {
    setPicked(id);
    // Telefonda ro'yxat tugmalar ostida: bosilgani ko'rinmay qolmasin.
    requestAnimationFrame(() => {
      const top = main.current?.getBoundingClientRect().top ?? 0;
      if (top > window.innerHeight * 0.7) main.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  return (
    <section className="mb-card gd-states" aria-labelledby="gd-states">
      <div className="gd-side">
        <h2 id="gd-states">{tr`Tovarlaringiz holati`}</h2>
        <p className="mb-sub">{tr`Oxirgi 30 kundagi sotuv va hozirgi qoldiq bo'yicha. Guruhni bossangiz, tovarlari chiqadi.`}</p>
        <div className="gd-groups" role="group" aria-labelledby="gd-states">
          {GROUPS.filter((id) => lists[id].length > 0).map((id) => {
            const [big, small] = head(id, lists[id]);
            return (
              <button key={id} type="button" aria-pressed={shown === id} onClick={() => pick(id)}>
                <span className="mb-tile" style={part(id)}><Icon name={STATES[id].icon} size={21} /></span>
                <span><span>{STATES[id].name}</span><b>{big}</b><small>{small}</small></span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="gd-main" ref={main} style={part(shown)}>
        <div className="gd-main__head">
          <div><h3>{s.title}</h3><p className="mb-sub">{s.about}</p></div>
          {s.to && allowed(s.to.path) && <Link to={s.to.path} state={shown === 'cost' ? { group: 'nocost' } : undefined} className="btn btn--primary">{s.to.label}</Link>}
        </div>
        {shown === 'all' ? <Ranked key="all" list={lists.all} onOpen={setOpen} /> : <Cards key={shown} id={shown} list={lists[shown]} tax={tax} onOpen={setOpen} />}
      </div>
      {open && <GoodDrawer good={open} tax={tax} allowed={allowed} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Ranked({ list, onOpen }: { list: Good[]; onOpen: (g: Good) => void }) {
  const more = useMore(6);
  const max = Math.max(1, ...list.map((g) => Math.abs(g.money.gain)));
  return (
    <>
      <ul className="gd-ranked" role="list">
        {list.slice(0, more.limit).map((g) => {
          const state = goodState(g);
          const loss = g.money.gain < 0;
          return (
            <li key={g.key}>
              <button type="button" onClick={() => onOpen(g)}>
                <Thumb src={g.image} />
                <span className="gd-text">
                  <span className="gd-name">{g.name}</span>
                  {known(g) && <span className="gd-bar" aria-hidden="true"><i className={g.guess ? 'is-guess' : loss ? 'is-loss' : ''} style={{ width: `${Math.max(1.5, (Math.abs(g.money.gain) / max) * 100)}%` }} /></span>}
                  <span className="gd-state" style={part(state)}><Icon name={STATES[state].icon} size={16} />{STATES[state].name}</span>
                </span>
                <span className="gd-sum">
                  {known(g) ? <><b className={`mb-num${loss && !g.guess ? ' is-loss' : ''}`}>{about(g.guess)}{tr`${money(g.money.gain)} so'm`}</b><small>{tr`${num(g.units)} dona sotilgan`}</small></>
                    : g.units > 0 ? <><b>{tr`Tannarx kerak`}</b><small>{tr`${num(g.units)} dona sotilgan`}</small></>
                    : g.now > 0 ? <><b>{tr`Sotilmagan`}</b><small>{tr`Uzumda ${num(g.now)} dona`}</small></>
                    : <b>{tr`Hammasi qaytgan`}</b>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <More total={list.length} state={more} />
    </>
  );
}

/** Guruhdagi bitta tovarning asosiy fakti: bir xil gap kartochkada ham, oynada ham. */
function mainFact(id: GoodState, g: Good): string {
  switch (id) {
    case 'out': return g.now > 0 ? tr`${num(g.now)} dona qoldi, ${num(g.days!)} kunga yetadi` : tr`Uzumda tugagan`;
    case 'low': return g.money.gain < 0 ? tr`1 donadan ${money(-g.money.gain / g.money.units)} so'm zarar` : tr`1 donadan ${money(g.money.gain / g.money.units)} so'm qoladi`;
    case 'slow': return g.frozen > 0 ? tr`${about(g.frozenGuess)}${money(g.frozen)} so'mlik tovar` : tr`Uzumda ${num(g.now)} dona`;
    case 'returns': return tr`${num(g.issued)} donadan ${num(g.returned)} tasi qaytgan`;
    case 'cost': return tr`${num(g.units)} dona sotilgan`;
    case 'fine': return g.now > 0 && g.days !== null ? tr`${num(g.now)} dona bor, ${num(g.days)} kunga yetadi` : tr`Uzumda ${num(g.now)} dona`;
  }
}

function Cards({ id, list, tax, onOpen }: { id: Exclude<Group, 'all'>; list: Good[]; tax: Tax; onOpen: (g: Good) => void }) {
  const more = useMore(6);
  const alone = list.length === 1 && known(list[0]!);
  return (
    <>
      <ul className={`gd-cards${alone ? ' is-one' : ''}`} role="list">
        {list.slice(0, more.limit).map((g) => {
          const worst = [...g.skus].sort((a, b) => b.returned - a.returned)[0]!;
          return (
            <li key={g.key}>
              <button type="button" onClick={() => onOpen(g)}>
                <Thumb src={g.image} size="lg" />
                <span className="gd-text">
                  <span className="gd-name">{g.name}</span>
                  <b className={(id === 'out' && g.now <= 0) || (id === 'low' && g.money.gain < 0) ? 'is-loss' : undefined}>{mainFact(id, g)}</b>
                  {id === 'out' && (
                    <>
                      {g.skus.length <= 24 && <span className="gd-pips" aria-hidden="true">{[...g.skus].sort((a, b) => b.now - a.now).map((s) => <i key={s.sku} className={s.now > 0 ? '' : 'is-off'} />)}</span>}
                      {g.out > 0 && <span>{tr`${num(g.skus.length)} ta SKU'dan ${num(g.out)} tasi tugagan`}</span>}
                      <small>{tr`30 kunda ${num(g.units)} dona sotilgan, foyda ${about(g.guess)}${money(g.money.gain)} so'm`}</small>
                    </>
                  )}
                  {id === 'low' && (
                    <>
                      <span className="gd-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, (Math.abs(g.money.gain) / g.money.revenue) * 100)}%` }} /></span>
                      <small>{tr`30 kunda ${num(g.units)} dona sotilgan, foyda savdoning ${tenth((g.money.gain / g.money.revenue) * 100)}%`}</small>
                    </>
                  )}
                  {id === 'slow' && (
                    <>
                      {g.frozen > 0 && <span>{tr`Uzumda ${num(g.now)} dona`}</span>}
                      <small>{g.units > 0 ? tr`30 kunda ${num(g.units)} dona sotilgan, qolgani ${num(g.days!)} kunga yetadi` : tr`30 kunda sotilmagan`}</small>
                    </>
                  )}
                  {id === 'returns' && worst.returned > 0 && g.skus.length > 1 && worst.attributes.length > 0 && <small>{tr`Eng ko'p qaytgani: ${variantName(worst)}, ${num(worst.returned)} dona`}</small>}
                  {id === 'cost' && <small>{known(g) ? tr`Tannarxi Uzumdan olingan, tekshirilmagan` : tr`Tannarxi yozilmagan`}</small>}
                  {id !== 'returns' && manyReturns(g) && <small className="is-loss">{tr`Qaytishi ham ko'p: ${num(g.issued)} donadan ${num(g.returned)} tasi`}</small>}
                </span>
              </button>
              {alone && <Slip good={g} tax={tax} />}
            </li>
          );
        })}
      </ul>
      <More total={list.length} state={more} />
    </>
  );
}

/** 1 dona hisobi: davrdagi o'rtacha sonlar. */
function Slip({ good: g, tax }: { good: Good; tax: Tax }) {
  const m = g.money;
  const of = (n: number) => money(n / m.units);
  const row = (name: string, n: number) => <div><dt>{name}</dt><dd className="mb-num">{of(-n)}</dd></div>;
  return (
    <div className="gd-slip">
      <h4>{tr`1 dona hisobi, o'rtacha`}</h4>
      <dl className="mb-rows">
        <div><dt>{tr`Sotuv narxi`}</dt><dd className="mb-num">{of(m.revenue)}</dd></div>
        {row(g.guess ? tr`Tannarx (Uzumdan)` : tr`Tannarx`, m.cost)}
        {m.commission === null ? row(tr`Komissiya va logistika`, m.fees) : <>{row(tr`Uzum komissiyasi`, m.commission)}{row(tr`Logistika`, m.fees - m.commission)}</>}
        {tax.rate !== null && m.tax !== 0 && row(tr`Soliq, ${taxText(tax.rate)}`, m.tax)}
        <div className="is-total"><dt>{tr`Sizga qoladi`}</dt><dd className={`mb-num${m.gain < 0 && !g.guess ? ' is-loss' : ''}`}>{about(g.guess)}{tr`${of(m.gain)} so'm`}</dd></div>
      </dl>
    </div>
  );
}

function GoodDrawer({ good: g, tax, allowed, onClose }: { good: Good; tax: Tax; allowed: (path: string) => boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { shops } = useShop();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const id = goodState(g);
  const s = STATES[id];
  return (
    <dialog ref={ref} className="mb-drawer gd-drawer" aria-labelledby="gd-drawer" onClose={onClose} onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
      <header>
        <h2 id="gd-drawer">{s.name}</h2>
        <button type="button" aria-label={tr`Yopish`} onClick={() => ref.current?.close()}><Icon name="close" size={20} /></button>
      </header>
      <div className="mb-drawer__body">
        <div className="gd-who"><Thumb src={g.image} size="lg" /><p><b>{g.name}</b>{shops.length > 1 && <small>{shops.find((x) => x.id === g.shopId)?.name}</small>}</p></div>
        <p className="gd-say" style={part(id)}><b>{mainFact(id, g)}</b></p>
        {known(g) && <Slip good={g} tax={tax} />}
        <div>
          <h4>{tr`SKU'lar, oxirgi 30 kun`}</h4>
          <ul className="mb-rows" role="list">
            {[...g.skus].sort((a, b) => b.units - a.units || b.now - a.now).map((x) => (
              <li key={x.sku}>
                <span>{x.attributes.length ? variantName(x) : (x.code ?? x.name)}<small>{x.units > 0 ? tr`${num(x.units)} dona sotilgan` : tr`Sotilmagan`}{x.returned > 0 && <span className="is-loss">{tr`, ${num(x.returned)} tasi qaytgan`}</span>}</small></span>
                <b className={`mb-num${x.now > 0 ? '' : x.units > 0 ? ' is-loss' : ''}`}>{x.now > 0 ? tr`${num(x.now)} dona bor` : tr`Tugagan`}</b>
              </li>
            ))}
          </ul>
        </div>
        {s.to && allowed(s.to.path) && <Link to={s.to.path} state={id === 'cost' ? { group: 'nocost' } : undefined} className="btn btn--primary btn--lg">{s.to.label}</Link>}
      </div>
    </dialog>
  );
}
