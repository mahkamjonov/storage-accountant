// "Xulosa": oxirgi sharhlarni o'qib chiqqandek javob — xaridorlar nimadan norozi, qaysi tovar bahoni tushiryapti.
import { tr } from '../../../../domain/i18n.ts';
import { useMemo, useState } from 'react';
import { formatDateLabel, RATINGS, reviewVoice, todayIso, topicParts, voiceHeadline, type RecentReview, type ShopReviews, type VoiceTopic } from '../../../../domain/index.ts';
import { api } from '../../api.ts';
import { Icon } from '../../components/Icon.tsx';
import { Stars } from '../../components/Stars.tsx';
import { Empty, ErrorBox, SkeletonList, Thumb } from '../../components/ui.tsx';
import { num } from '../../format.ts';
import { useAsync } from '../../hooks.ts';

const day = (ms: number) => formatDateLabel(todayIso(new Date(ms)));
const score = (n: number) => n.toFixed(1).replace('.', ',');
const QUOTES = 3;

export function VoiceView({ shops }: { shops: ShopReviews[] }) {
  const state = useAsync(async () => {
    const parts = await Promise.all(shops.map((s) => api.recentReviews(s.shopId)));
    return { reviews: parts.flatMap((p) => p.reviews), more: parts.some((p) => p.more) };
  }, []);
  const voice = useMemo(() => state.data && reviewVoice(state.data.reviews), [state.data]);
  const [picked, setPicked] = useState<VoiceTopic['id'] | null>(null);

  if (!state.data) return state.error ? <ErrorBox error={state.error} onRetry={state.reload} /> : <SkeletonList rows={3} />;
  if (!voice) return <Empty title={tr`Hali sharh yo'q`}>{tr`Birinchi sharhlar kelgach, xaridorlar nima deyayotgani shu yerda ko'rinadi.`}</Empty>;

  const topic = voice.topics.find((t) => t.id === picked) ?? voice.topics[0];
  const most = voice.topics[0]?.reviews.length ?? 1;
  const change = voice.trend ? Math.round((voice.trend.recent - voice.trend.before) * 10) / 10 : 0;

  return (
    <div className="voice">
      <section className="panel voice__card" aria-labelledby="voice-title">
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
          {voice.trend && change !== 0 && (
            <p className={`voice__trend ${change > 0 ? 'is-up' : 'is-down'}`}>{tr`Oxirgi 30 kunda ${score(voice.trend.recent)}, undan oldin ${score(voice.trend.before)} edi`}</p>
          )}
        </div>

        <div className="voice__main">
          <h2 id="voice-title" className="voice__title">{voiceHeadline(voice)}</h2>
          {topic ? (
            <>
              <div className="voice__topics" role="group" aria-label={tr`Shikoyat sabablari`}>
                {voice.topics.slice(0, 6).map((t) => (
                  <button key={t.id} type="button" className="voice__topic" aria-pressed={t === topic} onClick={() => setPicked(t.id)}>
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
          {voice.praise.length > 0 && <p className="voice__praise">{tr`Maqtashadi: ${voice.praise.map((p) => `${p.label} (${num(p.count)})`).join(', ')}`}</p>}
        </div>
      </section>

      {topic && <Topic key={topic.id} topic={topic} />}

      {voice.drags.length > 0 && (
        <section aria-labelledby="voice-drags" className="voice__section">
          <h2 id="voice-drags" className="voice__subtitle">{tr`Bahosi past tovarlar`}</h2>
          <ul className="panel voice__drags" role="list">
            {voice.drags.map((p) => (
              <li key={p.id} className="voice__drag">
                <Thumb src={p.image} />
                <span className="voice__drag-text">
                  <span className="clamp-2">{p.title || tr`Nomsiz tovar`}</span>
                  <span className="review__meta">{tr`${num(p.count)} ta sharhdan ${num(p.low)} tasi past baho`}</span>
                </span>
                <strong className="voice__drag-score">{score(p.average)}<Icon name="star" size={16} /></strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Topic({ topic }: { topic: VoiceTopic }) {
  const [all, setAll] = useState(false);
  const total = topic.reviews.length;
  return (
    <section className="voice__section" aria-labelledby="voice-topic">
      <h2 id="voice-topic" className="voice__subtitle">{tr`${topic.label}: xaridorlar so'zi`}</h2>
      <p className="voice__advice">
        {topic.product && <>{tr`${num(total)} ta shikoyatdan ${num(topic.product.count)} tasi «${topic.product.title}» haqida. `}</>}
        {topic.advice}
      </p>
      <ul className="review-list" role="list">
        {(all ? topic.reviews : topic.reviews.slice(0, QUOTES)).map((r) => <Quote key={r.id} r={r} topic={topic} />)}
      </ul>
      {!all && total > QUOTES && (
        <button type="button" className="btn btn--secondary voice__more" onClick={() => setAll(true)}>{tr`Yana ${num(total - QUOTES)} ta sharh`}</button>
      )}
    </section>
  );
}

function Quote({ r, topic }: { r: RecentReview; topic: VoiceTopic }) {
  // Yuqori bahoda shikoyat faqat "Kamchiliklari"dan olinadi: matnidagi so'z belgilanmaydi.
  const low = r.rating <= 3;
  return (
    <li className="review">
      <Thumb src={r.image} />
      <div className="review__body">
        <div className="review__head">
          <Stars rating={r.rating} />
          <span className="review__meta">{[r.created && day(r.created), !r.answered && tr`javob yozilmagan`].filter(Boolean).join(', ')}</span>
        </div>
        {r.text.trim() && <p className="review__text">{low ? <Marked id={topic.id} text={r.text.trim()} /> : r.text.trim()}</p>}
        {r.cons.trim() && !(low && r.text.includes(r.cons.trim())) && (
          <p className="review__text"><span className="review__meta">{tr`Kamchiliklari: `}</span><Marked id={topic.id} text={r.cons.trim()} /></p>
        )}
        {r.product && <p className="review__meta clamp-2">{r.product}</p>}
      </div>
    </li>
  );
}

function Marked({ id, text }: { id: VoiceTopic['id']; text: string }) {
  return topicParts(id, text).map((p, i) => (p.hit ? <mark key={i} className="voice__mark">{p.text}</mark> : p.text));
}
