// Uzum kabinetida xodim qilib qo'shiladigan Sellerbox raqami, nusxalash tugmasi bilan.
import { tr } from '../../../domain/i18n.ts';
import { useState } from 'react';
import { Icon } from './Icon.tsx';

export function CopyPhone({ phone }: { phone: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!phone) return <p>{tr`Raqam Telegram botimizda: «Do'kon ulash» bo'limi.`}</p>;
  return (
    <span className="access__phone">
      <b>{phone}</b>
      <button type="button" className="btn btn--secondary" onClick={() => void navigator.clipboard?.writeText(phone).then(() => setCopied(true), () => undefined)}>
        <Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? tr`Nusxalandi` : tr`Nusxalash`}
      </button>
    </span>
  );
}
