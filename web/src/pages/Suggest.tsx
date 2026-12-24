// Taklif qoldirish: xabar Telegramda Slotbox adminlariga boradi, javobi ham o'sha yerda, yozgan odamning o'ziga keladi.
import { useState } from 'react';
import { MAX_SUGGESTION, SUGGESTION_KINDS, type SuggestionKind } from '../../../domain/index.ts';
import { api } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { num } from '../format.ts';

const HINT: Record<SuggestionKind, string> = {
  idea: "Nima qo'shilsa yoki o'zgarsa, ishingiz osonlashadi?",
  bug: "Qaysi sahifada nima bo'ldi? Aslida qanday bo'lishi kerak edi?",
  question: "Nimani bilmoqchisiz?",
};

export function SuggestPage() {
  const [kind, setKind] = useState<SuggestionKind>('idea');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api.suggest(kind, text.trim());
      setText('');
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  return (
    <div className="page desk-page">
      <header className="plan-header">
        <div className="plan-header__text">
          <h1 className="plan-header__title">Taklif qoldirish</h1>
          <p className="plan-header__sub">Xabaringizni Slotbox jamoasi o'qiydi. Javob Telegram'ga, Slotbox botidan keladi.</p>
        </div>
      </header>
      {sent ? (
        <div className="panel desk-done" role="status">
          <Icon name="check" size={32} />
          <h2>Xabaringiz yuborildi</h2>
          <p>Rahmat! Javob yozilsa, Slotbox boti sizga yuboradi.</p>
          <button type="button" className="btn btn--secondary" onClick={() => setSent(false)}>Yana yozish</button>
        </div>
      ) : (
        <form
          className="desk-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div className="segmented desk-kinds" role="group" aria-label="Xabar turi">
            {(Object.keys(SUGGESTION_KINDS) as SuggestionKind[]).map((k) => (
              <button key={k} type="button" aria-pressed={k === kind} className={`segmented__option${k === kind ? ' is-active' : ''}`} onClick={() => setKind(k)}>
                {SUGGESTION_KINDS[k]}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">{HINT[kind]}</span>
            <textarea className="input desk-text" rows={7} value={text} maxLength={MAX_SUGGESTION} disabled={busy} onChange={(e) => setText(e.target.value)} />
            {text.length > MAX_SUGGESTION - 200 && <span className="field-hint">{num(text.length)} / {num(MAX_SUGGESTION)} belgi</span>}
          </label>
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <button type="submit" className="btn btn--primary" disabled={busy || !text.trim()}>{busy ? 'Yuborilmoqda…' : 'Yuborish'}</button>
        </form>
      )}
    </div>
  );
}
