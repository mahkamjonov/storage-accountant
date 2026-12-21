// "Omborga qo'shish" va "Ko'chirish" — mahsulotlar sahifasining o'zida, jadval o'rnida.
// Yuqorida: qaysi omborga (qayerdan → qayerga) va sana; ostida — SKU'lar, har birining yonida son (va tannarx);
// pastda yopishqoq qator: jami va "Saqlash". Enter — keyingi maydon, Esc — chiqish.
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { todayIso, type ProductWithStock, type VariantWithStock, type Warehouse } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { matchesVariant } from '../../components/ProductPicker.tsx';
import { useToast } from '../../components/Toast.tsx';
import { ConfirmDialog, Empty, SearchInput, Thumb } from '../../components/ui.tsx';
import { compactMoney, money, num, variantName } from '../../format.ts';

export type EntryMode = 'received' | 'transfer';

const clean = (s: string, max = 7) => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, max);

/** Enter — keyingi maydonga o'tish. */
function nextField(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const all = [...document.querySelectorAll<HTMLInputElement>('.entry-input')];
  all[all.indexOf(e.currentTarget) + 1]?.focus();
}

export function Entry({
  mode,
  products,
  warehouses,
  initialWarehouse,
  shopName,
  onDone,
}: {
  mode: EntryMode;
  products: ProductWithStock[];
  /** Ochiq omborlar. */
  warehouses: Warehouse[];
  initialWarehouse: string;
  /** "Barcha do'konlar" ko'rinishida — kartochka qaysi do'kondan. */
  shopName?: (p: ProductWithStock) => string | undefined;
  onDone: () => void;
}) {
  const toast = useToast();
  const ids = useId();
  const [from, setFrom] = useState(initialWarehouse);
  const [to, setTo] = useState(() => warehouses.find((w) => w.id !== initialWarehouse)?.id ?? initialWarehouse);
  const [date, setDate] = useState(todayIso());
  const [query, setQuery] = useState('');
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [cost, setCost] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const transfer = mode === 'transfer';
  const many = warehouses.length > 1;

  const available = (v: VariantWithStock) => v.warehouses[from] ?? 0;
  const filled = Object.entries(qty).filter(([, n]) => Number(n) > 0);
  const dirty = filled.length > 0 || Object.values(cost).some(Boolean);

  const variantById = useMemo(() => new Map(products.flatMap((p) => p.variants.map((v) => [v.id, v] as const))), [products]);
  const over = transfer ? filled.filter(([id, n]) => Number(n) > available(variantById.get(id)!)) : [];
  const units = filled.reduce((s, [, n]) => s + Number(n), 0);
  const costSum = transfer
    ? 0
    : filled.reduce((s, [id, n]) => {
        const c = cost[id] ? Number(cost[id]) : variantById.get(id)?.pricing.cost;
        return s + (c ? c * Number(n) : 0);
      }, 0);

  // Ko'rinadigan SKU'lar: qidiruv, "faqat kiritilganlar", ko'chirishda — faqat "qayerdan" omborida bori.
  const groups = products
    .map((p) => {
      const variants = p.variants.filter(
        (v) =>
          !v.archived &&
          (!transfer || available(v) > 0) &&
          (!onlyFilled || Number(qty[v.id]) > 0) &&
          (matchesVariant(p, v, query) || matchesVariant(p, null, query)),
      );
      return { p, variants };
    })
    .filter((g) => g.variants.length > 0);

  // Sahifadan chiqib ketganda kiritilganlar yo'qolmasin.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function leave() {
    if (dirty) setConfirmLeave(true);
    else onDone();
  }

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) leave();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function save() {
    if (!filled.length || over.length || saving) return;
    setSaving(true);
    try {
      const result = await api.recordBatch({
        type: mode,
        warehouseId: from,
        ...(transfer ? { toWarehouseId: to } : {}),
        date,
        items: filled.map(([variantId, n]) => ({
          variantId,
          quantity: Number(n),
          ...(!transfer && cost[variantId] ? { cost: Number(cost[variantId]) } : {}),
        })),
      });
      const movementIds = result.movements.map((m) => m.id);
      const where = (id: string) => warehouses.find((w) => w.id === id)?.name ?? '';
      toast.show({
        tone: 'ok',
        message: transfer
          ? `Ko'chirildi: ${num(units)} dona, ${where(from)} → ${where(to)}`
          : `Omborga qo'shildi: ${num(units)} dona${many ? ` (${where(from)})` : ''}`,
        action: {
          label: 'Bekor qilish',
          run: async () => {
            await api.voidBatch(movementIds);
            return 'Bekor qilindi';
          },
        },
      });
      onDone();
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
      setSaving(false);
    }
  }

  const select = (id: string, label: string, value: string, onChange: (v: string) => void, exclude?: string) => (
    <div className="entry-field">
      <label htmlFor={`${ids}-${id}`} className="entry-field__label">
        {label}
      </label>
      <select id={`${ids}-${id}`} className="input entry-field__control" value={value} onChange={(e) => onChange(e.target.value)}>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id} disabled={w.id === exclude}>
            {w.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <section className="entry-panel" aria-label={transfer ? "Ko'chirish sozlamalari" : "Omborga qo'shish sozlamalari"}>
        <div className="entry-panel__fields">
          {transfer ? (
            <>
              {select('from', 'Qayerdan', from, (v) => {
                setFrom(v);
                if (v === to) setTo(warehouses.find((w) => w.id !== v)?.id ?? v);
                setQty({});
              }, undefined)}
              <span className="entry-panel__arrow" aria-hidden="true">
                <Icon name="chevron" size={18} />
              </span>
              {select('to', 'Qayerga', to, setTo, from)}
            </>
          ) : many ? (
            select('to', 'Qaysi omborga', from, setFrom)
          ) : null}
          <div className="entry-field entry-field--date">
            <label htmlFor={`${ids}-date`} className="entry-field__label">
              Sana
            </label>
            <input
              id={`${ids}-date`}
              type="date"
              className="input entry-field__control"
              value={date}
              max={todayIso()}
              onChange={(e) => setDate(e.target.value || todayIso())}
            />
          </div>
        </div>
        <p className="entry-panel__hint">
          {transfer
            ? "Faqat tanlangan omborda bor SKU'lar ko'rsatilgan. Nechta ko'chirishni yozing — jami qoldiq o'zgarmaydi."
            : 'Kelgan sonni yozing. Tannarx ixtiyoriy — yozsangiz, SKU tannarxi yangilanadi. Enter — keyingi maydon.'}
        </p>
      </section>

      <div className="products-toolbar">
        <div className="toolbar-row">
          <SearchInput value={query} onChange={setQuery} placeholder="Nom, rang, o'lcham yoki artikul" autoFocus />
          <div className="segmented" role="tablist" aria-label="Ko'rsatish">
            <button type="button" role="tab" aria-selected={!onlyFilled} className={`segmented__option${!onlyFilled ? ' is-active' : ''}`} onClick={() => setOnlyFilled(false)}>
              Hammasi
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={onlyFilled}
              className={`segmented__option${onlyFilled ? ' is-active' : ''}`}
              onClick={() => setOnlyFilled(true)}
              disabled={!filled.length}
            >
              Kiritilganlar
              <span className="segmented__count">{num(filled.length)}</span>
            </button>
          </div>
        </div>
      </div>

      {groups.length === 0 ? (
        query ? (
          <Empty title={`"${query}" bo'yicha hech narsa topilmadi`}>Nomning bir qismini yoki artikulni yozib ko'ring.</Empty>
        ) : (
          <Empty title={transfer ? "Bu omborda ko'chiradigan tovar yo'q" : "Mahsulot yo'q"}>
            {transfer ? 'Boshqa omborni tanlang.' : undefined}
          </Empty>
        )
      ) : (
        <ul className="cards entry-list" role="list">
          {groups.map(({ p, variants }) => {
            const single = p.variants.filter((v) => !v.archived).length <= 1;
            const shop = shopName?.(p);
            return (
              <li key={p.id} className="card-item entry-card">
                <div className="entry-card__head">
                  <Thumb src={p.image} />
                  <span className="row__main">
                    <span className="row__title" title={p.name}>
                      <span className="clamp-2">{p.name}</span>
                    </span>
                    {shop && <span className="row__meta">{shop}</span>}
                  </span>
                </div>
                <ul className="entry-card__rows" role="list">
                  {variants.map((v) => {
                    const value = qty[v.id] ?? '';
                    const label = single && !v.attributes.length ? 'Soni' : variantName(v);
                    const tooMany = transfer && Number(value) > available(v);
                    return (
                      <li key={v.id} className={`entry-row${Number(value) > 0 ? ' is-filled' : ''}${tooMany ? ' is-invalid' : ''}`}>
                        {!single && <Thumb src={v.image} />}
                        <span className="entry-row__text">
                          <span className="entry-row__name">{label}</span>
                          <span className="entry-row__now">
                            {tooMany ? (
                              <span className="entry-row__error">Faqat {num(available(v))} ta bor</span>
                            ) : (
                              <>
                                Omborda: {num(v.warehouses[from] ?? 0)}
                                {v.code ? ` · ${v.code}` : ''}
                              </>
                            )}
                          </span>
                        </span>
                        <label className="entry-row__cell">
                          <span className="entry-row__caption">{transfer ? "Ko'chirish" : 'Keldi'}</span>
                          <input
                            className="entry-input entry-input--qty"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            autoComplete="off"
                            enterKeyHint="next"
                            placeholder="0"
                            aria-label={`${p.name}, ${label}: ${transfer ? "nechta ko'chiriladi" : 'nechta keldi'}`}
                            aria-invalid={tooMany}
                            value={value}
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={nextField}
                            onChange={(e) => {
                              const n = clean(e.target.value);
                              setQty((q) => {
                                const next = { ...q };
                                if (n && n !== '0') next[v.id] = n;
                                else delete next[v.id];
                                return next;
                              });
                            }}
                          />
                        </label>
                        {!transfer && (
                          <label className="entry-row__cell entry-row__cell--cost">
                            <span className="entry-row__caption">Tannarx, so'm</span>
                            <input
                              className="entry-input entry-input--cost"
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9 ]*"
                              autoComplete="off"
                              enterKeyHint="next"
                              placeholder={v.pricing.cost !== null ? money(v.pricing.cost) : '—'}
                              aria-label={`${p.name}, ${label}: bitta dona tannarxi, so'm`}
                              value={cost[v.id] ? money(Number(cost[v.id])) : ''}
                              onFocus={(e) => e.currentTarget.select()}
                              onKeyDown={nextField}
                              onChange={(e) => {
                                const n = clean(e.target.value, 10);
                                setCost((c) => {
                                  const next = { ...c };
                                  if (n) next[v.id] = n;
                                  else delete next[v.id];
                                  return next;
                                });
                              }}
                            />
                          </label>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      )}

      <div className="add-bar" role="region" aria-label={transfer ? "Ko'chirish" : "Omborga qo'shish"}>
        <span className="add-bar__text" aria-live="polite">
          {over.length ? (
            <span className="add-bar__error">{over.length} ta SKU'da omborda boridan ko'p yozilgan</span>
          ) : filled.length ? (
            <>
              {num(filled.length)} ta SKU · <b>{transfer ? '' : '+'}{num(units)}</b> dona
              {costSum > 0 && <span className="add-bar__money"> · {compactMoney(costSum)} so'm</span>}
            </>
          ) : transfer ? (
            "Nechta ko'chirishni SKU yoniga yozing"
          ) : (
            'Kelgan sonlarni SKU yoniga yozing'
          )}
        </span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={leave} disabled={saving}>
          Bekor
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={!filled.length || over.length > 0 || saving}>
          <Icon name="check" size={16} />
          {saving ? 'Saqlanmoqda…' : 'Saqlash'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title="Kiritilganlar saqlanmasinmi?"
        confirmLabel="Ha, chiqish"
        danger
        onConfirm={async () => {
          setConfirmLeave(false);
          onDone();
        }}
        onClose={() => setConfirmLeave(false)}
      >
        {num(filled.length)} ta SKU uchun yozgan sonlaringiz o'chib ketadi.
      </ConfirmDialog>
    </>
  );
}
