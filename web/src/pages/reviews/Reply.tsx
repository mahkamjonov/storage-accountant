// Sharhga qo'lda javob: "Javobsiz" va "Nimadan norozi" bo'limlarida bitta forma.
import { tr } from '../../../../domain/i18n.ts';
import { useState } from 'react';
import { MAX_REPLY, type Rating, type RecentReview, type ReplyLang, type ShopReviews, type WaitingReview } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { useToast } from '../../components/Toast.tsx';

export type Row = WaitingReview & { shopId: string };
export type RecentRow = RecentReview & { shopId: string };

export const isLow = (rating: Rating) => rating <= 3;
const langOf = (text: string): ReplyLang => (/[а-яё]/i.test(text) ? 'ru' : 'uz');

/** `s` — sharh do'koni: tayyor matn xaridor tilida oldindan qo'yiladi. */
export function ReplyForm({ r, s, focus = true, onSent, onCancel }: { r: Pick<Row, 'id' | 'shopId' | 'rating' | 'text'>; s: ShopReviews | undefined; focus?: boolean; onSent: () => void; /** Yo'q bo'lsa, forma doim ochiq. */ onCancel?: () => void }) {
  const toast = useToast();
  const [text, setText] = useState(s?.ratings?.[r.rating].texts[langOf(r.text)] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api.replyReview(r.shopId, r.id, text.trim());
      toast.show({ tone: 'ok', message: tr`Javob Uzumga yuborildi` });
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="review__reply"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label className="field">
        <span className="field-label">{tr`Javobingiz`}</span>
        <textarea className="input reply-text" rows={4} maxLength={2 * MAX_REPLY} value={text} autoFocus={focus} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !busy && text.trim()) { e.preventDefault(); void send(); } }} />
        <span className="field-hint">{tr`Uzumda hamma xaridorga ko'rinadi, keyin o'zgartirib bo'lmaydi.`}</span>
      </label>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <div className="review__actions">
        <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !text.trim()}>{busy ? tr`Yuborilmoqda…` : tr`Javobni yuborish`}</button>
        {onCancel && <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={onCancel}>{tr`Bekor qilish`}</button>}
      </div>
    </form>
  );
}
