// Sellerbox balansi. Pul botda turadi: sayt uni ko'rsatadi, to'ldirish oynasi Telegramda ochiladi.
import { tr } from '../../../domain/i18n.ts';
import { money } from '../format.ts';
import type { TariffState } from '../tariff.tsx';

export function Wallet({ state: { data, failed }, phone }: { state: Pick<TariffState, 'data' | 'failed'>; phone?: boolean }) {
  const className = `wallet ${phone ? 'wallet--phone' : 'wallet--side'}`;
  const text = (
    <span className="wallet__text">
      <span className="wallet__label">{tr`Balans`}</span>
      <span className="wallet__sum" aria-busy={!data && !failed}>
        {data ? tr`${money(data.balance)} so'm` : failed ? tr`Aloqa yo'q` : '…'}
      </span>
    </span>
  );
  if (!data?.topUpUrl) return <div className={className}>{text}</div>;
  return (
    <a className={className} href={data.topUpUrl} target="_blank" rel="noopener noreferrer" title={tr`Telegram botda to'ldiriladi`}>
      {text}
      <span className="wallet__add">{tr`To'ldirish`}</span>
    </a>
  );
}
