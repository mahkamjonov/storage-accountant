// Aksiyaning Uzumdagi muqovasi; rasm yo'q yoki ochilmasa — belgi.
import { useState } from 'react';
import { Icon } from '../../components/Icon.tsx';

export function Cover({ src, large = false }: { src: string | null; large?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={`promo-cover${large ? ' promo-cover--lg' : ''}`} aria-hidden="true">
      {src && failed !== src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : <Icon name="percent" size={large ? 28 : 20} />}
    </span>
  );
}
