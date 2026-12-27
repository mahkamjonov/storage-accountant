// Sellerbox balansi. Pul botda turadi: sayt uni ko'rsatadi, to'ldirish oynasi Telegramda ochiladi.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { api, dataChanged } from '../api.ts';
import { money } from '../format.ts';

interface Balance {
  data: { balance: number; topUpUrl: string | null } | null;
  failed: boolean;
}

/** Balans: kirganda, pul yechilishi mumkin bo'lgan amaldan keyin va odam boshqa oynadan (botdan) qaytganda yangilanadi. */
export function useBalance(on: boolean): Balance {
  const [state, setState] = useState<Balance>({ data: null, failed: false });
  useEffect(() => {
    if (!on) return;
    let last: number | null = null;
    let run = 0;
    const load = async (returned = false) => {
      const mine = ++run;
      try {
        const data = await api.balance();
        if (mine !== run) return;
        const changed = last !== null && last !== data.balance;
        last = data.balance;
        setState({ data, failed: false });
        // Odam botda to'ldirib qaytdi: ochiq sahifadagi "yetmayapti" ham yangilansin.
        if (returned && changed) dataChanged.dispatchEvent(new Event('change'));
      } catch {
        // Eski son qoladi: bir martalik uzilishda ko'zdan yo'qolmaydi.
        if (mine === run) setState((s) => ({ ...s, failed: true }));
      }
    };
    const onChange = () => void load();
    const onVisible = () => document.visibilityState === 'visible' && void load(true);
    void load();
    dataChanged.addEventListener('change', onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      run = -1;
      dataChanged.removeEventListener('change', onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [on]);
  return state;
}

export function Wallet({ state: { data, failed }, phone }: { state: Balance; phone?: boolean }) {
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
