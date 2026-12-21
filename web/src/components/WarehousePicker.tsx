// Ombor tanlash: "Barcha omborlar" yoki bittasi. Shu yerning o'zida yangi ombor ochiladi.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Warehouse } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { num } from '../format.ts';
import { Icon } from './Icon.tsx';
import { useToast } from './Toast.tsx';

export function WarehousePicker({
  warehouses,
  scope,
  counts,
  onScope,
}: {
  /** Faqat ochiq (arxivda bo'lmagan) omborlar. */
  warehouses: Warehouse[];
  scope: string;
  /** Ombor id → dona; 'all' — jami. */
  counts: Record<string, number>;
  onScope: (scope: string) => void;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const many = warehouses.length > 1;
  const current = scope === 'all' ? null : warehouses.find((w) => w.id === scope);
  const label = current?.name ?? (many ? 'Barcha omborlar' : (warehouses[0]?.name ?? 'Asosiy ombor'));

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  function toggle() {
    if (pos) return setPos(null);
    const r = btn.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 268) });
  }

  function pick(id: string) {
    onScope(id);
    setPos(null);
  }

  const option = (id: string, name: string, count: number) => (
    <button key={id} type="button" role="menuitemradio" aria-checked={scope === id} className="menu__item wh-menu__item" onClick={() => pick(id)}>
      <span className="wh-menu__check" aria-hidden="true">
        {scope === id && <Icon name="check" size={16} />}
      </span>
      <span className="wh-menu__name">{name}</span>
      <span className="wh-menu__count">{num(count)}</span>
    </button>
  );

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`wh-btn${current ? ' is-scoped' : ''}`}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        title="Qaysi ombor"
      >
        <Icon name="warehouse" size={16} />
        <span className="wh-btn__name">{label}</span>
        <Icon name="expand" size={14} className="wh-btn__chevron" />
      </button>
      {pos && (
        <>
          <div className="menu-backdrop" onClick={() => setPos(null)} />
          <div className="menu wh-menu" role="menu" style={{ top: pos.top, left: pos.left }}>
            {many && option('all', 'Barcha omborlar', counts.all ?? 0)}
            {many && <div className="menu__sep" role="separator" />}
            {warehouses.map((w) => option(many ? w.id : 'all', w.name, counts[w.id] ?? 0))}
            <div className="menu__sep" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                setPos(null);
                setCreating(true);
              }}
            >
              <Icon name="plus" size={16} />
              Yangi ombor
            </button>
            <Link to="/profil#omborlar" role="menuitem" className="menu__item" onClick={() => setPos(null)}>
              <Icon name="edit" size={16} />
              Omborlarni boshqarish
            </Link>
          </div>
        </>
      )}
      <NewWarehouseDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(w) => {
          setCreating(false);
          onScope(w.id);
        }}
      />
    </>
  );
}

/** Yangi ombor nomini so'raydigan oyna. */
export function NewWarehouseDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (w: Warehouse) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const ids = useId();
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setName('');
      setError(null);
      setBusy(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Ombor nomini yozing.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { warehouse } = await api.createWarehouse(name);
      toast.show({ tone: 'ok', message: `«${warehouse.name}» ombori ochildi` });
      onCreated(warehouse);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose} aria-labelledby={`${ids}-title`}>
      <form onSubmit={submit} noValidate>
        <h2 id={`${ids}-title`} className="dialog__title">
          Yangi ombor
        </h2>
        <div className="dialog__body">
          <div className="field">
            <label htmlFor={`${ids}-name`} className="field-label">
              Nomi
            </label>
            <input
              id={`${ids}-name`}
              className="input"
              value={name}
              maxLength={40}
              placeholder="Masalan: Chilonzor, Uy, Sklad 2"
              autoFocus
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setError(null);
                setName(e.target.value);
              }}
            />
            {error ? (
              <p className="field-error">{error}</p>
            ) : (
              <p className="field-hint">Tovar qaysi omborda turganini alohida ko'rasiz va omborlar orasida ko'chirasiz.</p>
            )}
          </div>
        </div>
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose} disabled={busy}>
            Bekor
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Ochilmoqda…' : 'Ochish'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
