// Faol qidiruv: harakatdagi lupa va oxirgi tekshiruv vaqti (botning haqiqiy yozuvi).
import { tr } from '../../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { num } from '../../format.ts';
import { useSearches } from '../../searches.tsx';

/** Sana katagi o'rnida, o'sha o'lchamda: lupa silliq aylanib turadi. Topilgach o'rniga sananing o'zi chiqadi. */
export function HuntLens({ small }: { small?: boolean }) {
  return (
    <span className={`leaf hunt-lens${small ? ' leaf--small' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">
        <g className="hunt-lens__x">
          <g className="hunt-lens__y">
            <path className="hunt-lens__handle" d="M41 41L52 52" />
            <circle className="hunt-lens__ring" cx="28" cy="28" r="16" />
          </g>
        </g>
      </svg>
    </span>
  );
}

export function Checked({ id }: { id: number }) {
  const { data } = useSearches();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const mine = data?.active.find((a) => a.id === id);
  if (!mine) return null;
  const s = mine.checked === null ? null : Math.max(0, Math.round((now - mine.checked) / 1000));
  return (
    <span className="hunt-live" aria-live="off">
      {s === null ? tr`Birinchi tekshiruv boshlanmoqda` : s < 5 ? tr`Hozirgina tekshirildi` : s < 60 ? tr`${s} soniya oldin tekshirildi` : tr`${num(Math.floor(s / 60))} daqiqa oldin tekshirildi`}
    </span>
  );
}
