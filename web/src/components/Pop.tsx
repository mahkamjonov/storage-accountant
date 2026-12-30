// Tugma ostida ochiladigan kichik oyna; telefonda pastdan chiqadi. Esc, tashqariga bosish va tanlash yopadi, fokus tugmaga qaytadi.
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

const GAP = 8;

export function Pop({ anchor, label, className, onClose, children }: { anchor: RefObject<HTMLElement | null>; label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const place = () => {
      const at = anchor.current?.getBoundingClientRect();
      if (!at || window.innerWidth < 640) return void d.removeAttribute('style');
      const [w, h] = [d.offsetWidth, d.offsetHeight];
      const below = at.bottom + GAP;
      const top = below + h <= window.innerHeight - GAP ? below : Math.max(GAP, at.top - GAP - h >= GAP ? at.top - GAP - h : window.innerHeight - GAP - h);
      d.style.left = `${Math.max(GAP, Math.min(at.left, document.documentElement.clientWidth - w - GAP))}px`;
      d.style.top = `${top}px`;
    };
    place();
    const size = new ResizeObserver(place);
    size.observe(d);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      size.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  }, [anchor]);
  // Oyna DOM'dan yopilmasdan olib tashlansa, brauzer fokusni qaytarmaydi.
  useEffect(() => {
    const back = anchor.current;
    return () => back?.focus({ preventScroll: true });
  }, [anchor]);
  return (
    <dialog ref={ref} className={`pop${className ? ` ${className}` : ''}`} aria-label={label} onClose={onClose} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div className="pop__in">{children}</div>
    </dialog>
  );
}
