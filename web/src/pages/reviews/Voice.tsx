// "Nimadan norozi": oxirgi sharhlarni o'qib chiqqandek javob — xaridorlar nimadan norozi, qaysi tovar bahoni tushiryapti.
import { tr } from '../../../../domain/i18n.ts';
import { useMemo, useRef, useState } from 'react';
import { formatDateLabel, RATINGS, reviewVoice, todayIso, topicParts, voiceHeadline, type ShopReviews, type VoiceProduct, type VoiceTopic } from '../../../../domain/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Stars } from '../../components/Stars.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import type { AsyncState } from '../../hooks.ts';
import { isLow, ReplyForm, type RecentRow } from './Reply.tsx';

const day = (ms: number) => formatDateLabel(todayIso(new Date(ms)));
const score = (n: number) => n.toFixed(1).replace('.', ',');
const QUOTES = 3;

type Recent = AsyncState<{ reviews: RecentRow[]; more: boolean }>;

/** Bo'limlar tepasidagi xulosa: foydalanuvchi uni qidirmaydi. O'ngda (kompyuterda) xaridorning o'z gapi. */
export function VoiceLead({ state, onOpen }: { state: Recent; onOpen: () => void }) {
  const voice = useMemo(() => state.data && reviewVoice(state.data.reviews), [state.data]);
  if (!state.data) return state.error ? null : <div className="voice-lead is-loading" aria-hidden="true" />;
  if (!voice) return null;
  const topic = voice.topics[0] && voice.topics[0].reviews.length >= 2 ? voice.topics[0] : null;
  const quote = topic?.reviews.find((r) => isLow(r.rating) && r.text.trim());
  return (
    <section className="voice-lead" aria-labelledby="voice-lead-title">
      <div className="voice-lead__text">
        <h2 id="voice-lead-title">{voiceHeadline(voice)}</h2>
        <p>{topic ? tr`${num(voice.count)} ta sharhdan ${num(topic.reviews.length)} tasida shu shikoyat bor.` : tr`${num(voice.count)} ta sharh, o'rtacha baho ${score(voice.average)}.`}</p>
        <button type="button" className="btn btn--primary" onClick={onOpen}>{topic ? tr`Shikoyatlarni o'qish` : tr`Sharhlar xulosasi`}</button>
      </div>
      {topic && quote && (
        <figure className="voice-lead__quote">
          <Thumb src={quote.image} />
          <div>
            <Stars rating={quote.rating} />
            <blockquote className="clamp-2"><Marked id={topic.id} text={quote.text.trim()} /></blockquote>
            {quote.product && <figcaption>{quote.product}</figcaption>}
          </div>
        </figure>
      )}
    </section>
  );
}

/** Sharhga shu yerning o'zida javob yozish uchun kerak bo'lgani. */
interface Replying {
  shops: ShopReviews[];
  nameOf?: (id: string) => string;
  /** Bot faqat javobsizlar ro'yxatida turgan sharhga javob qabul qiladi. */
  waiting: ReadonlySet<number>;
  sent: ReadonlySet<number>;
  onSent: (id: number) => void;
}

export function VoiceView({ state, ...replying }: { state: Recent } & Replying) {
  const voice = useMemo(() => state.data && reviewVoice(state.data.reviews), [state.data]);
  const [picked, setPicked] = useState<VoiceTopic['id'] | null>(null);
  const quotes = useRef<HTMLDivElement>(null);

  function pick(id: VoiceTopic['id']) {
    setPicked(id);
    // Telefonda sharhlar ekrandan pastda: bosilgani bilinsin.
    if (matchMedia('(max-width: 759.98px)').matches) requestAnimationFrame(() => quotes.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }

  if (!state.data) return state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={3} />;
  if (!voice) return <Empty title={tr`Hali sharh yo'q`}>{tr`Birinchi sharhlar kelgach, xaridorlar nima deyayotgani shu yerda ko'rinadi.`}</Empty>;

  const topic = voice.topics.find((t) => t.id === picked) ?? voice.topics[0];
  const most = voice.topics[0]?.reviews.length ?? 1;
  const change = voice.trend ? Math.round((voice.trend.recent - voice.trend.before) * 10) / 10 : 0;

  return (
    <div className="voice">
      <div className="reviews-split">
        <section className="panel" aria-labelledby="voice-title">
          <div className="voice__main">
            <h2 id="voice-title" className="voice__title">{voiceHeadline(voice)}</h2>
            {topic ? (
              <>
                <div className="voice__topics" role="group" aria-label={tr`Shikoyat sabablari`}>
                  {voice.topics.slice(0, 6).map((t) => (
                    <button key={t.id} type="button" className="voice__topic" aria-pressed={t === topic} onClick={() => pick(t.id)}>
                      <span className="voice__fill" style={{ transform: `scaleX(${t.reviews.length / most})` }} aria-hidden="true" />
                      <span className="voice__topic-name">{t.label}</span>
                      <span className="voice__topic-count">{tr`${num(t.reviews.length)} ta`}</span>
                    </button>
                  ))}
                </div>
                <p className="voice__note">{tr`Past baholi va «Kamchiliklari» yozilgan sharhlardagi so'zlar bo'yicha. Bitta sharh bir nechta sababga kirishi mumkin.`}</p>
              </>
            ) : (
              <p className="voice__note">{tr`Past baholi sharhlarda takrorlangan sabab topilmadi.`}</p>
            )}
          </div>
        </section>

        {topic && <div ref={quotes} className="voice__quotes"><Topic key={topic.id} topic={topic} {...replying} /></div>}
      </div>

      <div className="reviews-split">
        <section className="reviews-col" aria-labelledby="voice-score">
          <h2 id="voice-score" className="voice__subtitle">{tr`O'rtacha baho`}</h2>
          <div className="panel">
            <div className="voice__score">
              <p className="voice__average">
                <strong>{score(voice.average)}</strong>
                <Icon name="star" size={28} />
              </p>
              <p className="voice__note">{tr`${state.data.more ? tr`Oxirgi ` : ''}${num(voice.count)} ta sharh${voice.since ? tr`, ${day(voice.since)}dan beri` : ''}`}</p>
              <ul className="voice__stars" role="list">
                {RATINGS.map((r) => (
                  <li key={r}>
                    <span>{r}</span>
                    <span className="voice__bar" aria-hidden="true"><span style={{ transform: `scaleX(${voice.stars[r] / voice.count})` }} /></span>
                    <span>{num(voice.stars[r])}<span className="visually-hidden">{tr` ta`}</span></span>
                  </li>
                ))}
              </ul>
              {voice.praise.length > 0 && <p className="voice__praise">{tr`Maqtashadi: ${voice.praise.map((p) => tr`${p.label} (${num(p.count)} ta sharhda)`).join(', ')}`}</p>}
              {voice.trend && change !== 0 && (
                <p className={`voice__trend ${change > 0 ? 'is-up' : 'is-down'}`}>{tr`Oxirgi 30 kunda ${score(voice.trend.recent)}, undan oldin ${score(voice.trend.before)} edi`}</p>
              )}
            </div>
          </div>
        </section>

        {voice.drags.length > 0 && (
          <section aria-labelledby="voice-drags" className="voice__section">
            <h2 id="voice-drags" className="voice__subtitle">{tr`Bahosi past tovarlar`}</h2>
            <ul className="panel voice__drags" role="list">
              {voice.drags.map((p) => (
                <Drag key={p.id} p={p} {...replying} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function Topic({ topic, ...replying }: { topic: VoiceTopic } & Replying) {
  return (
    <section className="voice__section" aria-labelledby="voice-topic">
      <h2 id="voice-topic" className="voice__subtitle">{tr`${topic.label}: xaridorlar so'zi`}</h2>
      <p className="voice__advice">
        {topic.product && <>{tr`${num(topic.reviews.length)} ta shikoyatdan ${num(topic.product.count)} tasi «${topic.product.title}» haqida. `}</>}
        {topic.advice}
      </p>
      <Quotes reviews={topic.reviews as RecentRow[]} topic={topic} {...replying} />
    </section>
  );
}

/** Bahosi past tovar: bosilsa, uning past baholi sharhlari shu yerda ochiladi. */
function Drag({ p, ...replying }: { p: VoiceProduct } & Replying) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" className="voice__drag" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Thumb src={p.image} />
        <span className="voice__drag-text">
          <span className="clamp-2">{p.title || tr`Nomsiz tovar`}</span>
          <span className="review__meta">{tr`${num(p.count)} ta sharhdan ${num(p.low)} tasi past baho`}</span>
        </span>
        <strong className="voice__drag-score">{score(p.average)}<Icon name="star" size={16} /></strong>
        <Icon name="expand" size={18} className={open ? 'is-open' : undefined} />
      </button>
      {open && <div className="voice__drag-reviews"><Quotes reviews={p.reviews as RecentRow[]} {...replying} /></div>}
    </li>
  );
}

function Quotes({ reviews, topic, ...replying }: { reviews: RecentRow[]; topic?: VoiceTopic } & Replying) {
  const [all, setAll] = useState(false);
  const rest = reviews.length - QUOTES;
  return (
    <>
      <ul className="review-list" role="list">
        {(all ? reviews : reviews.slice(0, QUOTES)).map((r) => <Quote key={r.id} r={r} topic={topic} {...replying} />)}
      </ul>
      {!all && rest > 0 && <button type="button" className="btn btn--secondary voice__more" onClick={() => setAll(true)}>{tr`Yana ${num(rest)} ta sharh`}</button>}
    </>
  );
}

function Quote({ r, topic, shops, nameOf, waiting, sent, onSent }: { r: RecentRow; topic?: VoiceTopic } & Replying) {
  const [replying, setReplying] = useState(false);
  const open = waiting.has(r.id);
  // Yuqori bahoda shikoyat faqat "Kamchiliklari"dan olinadi: matnidagi so'z belgilanmaydi.
  const low = isLow(r.rating);
  const text = r.text.trim();
  const cons = r.cons.trim();
  return (
    <li className="review">
      <Thumb src={r.image} />
      <div className="review__body">
        <div className="review__head">
          <Stars rating={r.rating} />
          <span className="review__meta">{[r.created && day(r.created), nameOf?.(r.shopId), !open && !r.answered && !sent.has(r.id) && tr`javob yozilmagan`].filter(Boolean).join(', ')}</span>
        </div>
        {text && <p className="review__text">{low && topic ? <Marked id={topic.id} text={text} /> : text}</p>}
        {cons && !(low && text.includes(cons)) && (
          <p className="review__text"><span className="review__meta">{tr`Kamchiliklari: `}</span>{topic ? <Marked id={topic.id} text={cons} /> : cons}</p>
        )}
        {!text && !cons && <p className="review__text is-empty">{tr`Izohsiz, faqat baho qo'yilgan`}</p>}
        {topic && r.product && <p className="review__meta clamp-2">{r.product}</p>}
        {open && (replying ? (
          <ReplyForm r={r} s={shops.find((s) => s.shopId === r.shopId)} onSent={() => onSent(r.id)} onCancel={() => setReplying(false)} />
        ) : (
          <button type="button" className="btn btn--secondary btn--sm review__open" onClick={() => setReplying(true)}>{tr`Javob yozish`}</button>
        ))}
      </div>
    </li>
  );
}

function Marked({ id, text }: { id: VoiceTopic['id']; text: string }) {
  return topicParts(id, text).map((p, i) => (p.hit ? <mark key={i} className="voice__mark">{p.text}</mark> : p.text));
}
