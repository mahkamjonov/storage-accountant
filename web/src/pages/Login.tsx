// Kirish: Telegram orqali (Sellerbox boti tasdiqlaydi). Tugma botni ochadi, sahifa esa tasdiqni kutib turadi va o'zi kiradi.
// Kod sahifa ochilganda olinadi — tugma oddiy havola bo'ladi: telefonda Telegram ilovasi to'g'ridan-to'g'ri ochiladi
// va brauzer oynalarni bloklamaydi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { tr } from '../../../domain/i18n.ts';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AUTH_TEXT } from '../../../domain/index.ts';
import { api, type AuthOptions, type User } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { LangPicker } from '../components/LangPicker.tsx';
import { Brand } from '../components/Brand.tsx';
import { useSession } from '../session.tsx';

type Phase = 'loading' | 'ready' | 'waiting' | 'expired' | 'error' | 'off';

interface LoginRequest {
  botUrl: string;
  /** Shu vaqtdan keyin (brauzer soati bo'yicha) kod yangilanadi — eskirgan kodni ochmaslik uchun. */
  staleAt: number;
}

const POLL_MS = 2000;
/** Qaysi havola bosilgan (shu oynada): qayta yuklanganda "Tasdiqlang…" faqat bosilgan bo'lsa ko'rsatiladi. */
const OPENED_KEY = 'ombor.loginOpened';

function readOpened(): string | null {
  try {
    return sessionStorage.getItem(OPENED_KEY);
  } catch {
    return null;
  }
}

function writeOpened(botUrl: string) {
  try {
    sessionStorage.setItem(OPENED_KEY, botUrl);
  } catch {
    // xotira yopiq bo'lsa ham ishlayveradi
  }
}
/** Kod 5 daqiqa amal qiladi; tugashidan oldinroq yangisi olinadi. */
const REFRESH_AFTER_MS = 4 * 60_000;

function toRequest(botUrl: string, expiresAt: string): LoginRequest {
  const left = Date.parse(expiresAt) - Date.now() - 30_000;
  return { botUrl, staleAt: Date.now() + Math.max(0, Math.min(REFRESH_AFTER_MS, Number.isFinite(left) ? left : 0)) };
}

/** Kompyuter (sichqoncha bilan): QR kod ko'rsatiladi — telefon bilan skanerlash uchun. */
function isDesktop(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function LoginPage() {
  const { user, signedIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [desktop] = useState(isDesktop);
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [request, setRequest] = useState<LoginRequest | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const done = useRef(false);

  const finish = useCallback(
    (u: User) => {
      if (done.current) return;
      done.current = true;
      signedIn(u);
      navigate(from, { replace: true });
    },
    [signedIn, navigate, from],
  );

  const startNew = useCallback(async () => {
    const r = await api.telegramStart();
    setRequest(toRequest(r.botUrl, r.expiresAt));
  }, []);

  // Ochilganda: qaysi usullar bor va boshlangan kirish bormi (telefonda Telegramdan qaytganda sahifa qayta yuklangan bo'lishi mumkin).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const opts = await api.authOptions();
        if (!alive) return;
        setOptions(opts);
        if (!opts.telegram) {
          setPhase('off');
          return;
        }
        const s = await api.telegramStatus();
        if (!alive) return;
        if (s.status === 'ok') return finish(s.user);
        if (s.status === 'pending') {
          setRequest(toRequest(s.botUrl, s.expiresAt));
          setPhase(readOpened() === s.botUrl ? 'waiting' : 'ready');
          return;
        }
        await startNew();
        if (alive) setPhase('ready');
      } catch (err) {
        if (!alive) return;
        setError(errorText(err));
        setPhase('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt, finish, startNew]);

  // Tasdiqni kutish: har 2 soniyada (sahifa ko'rinib turganda). Kompyuterda QR ko'rinib turgani uchun tugma bosilmasa ham so'raymiz.
  const polling = phase === 'waiting' || (phase === 'ready' && desktop);
  useEffect(() => {
    if (!polling) return;
    let alive = true;
    let busy = false;
    const tick = async () => {
      if (!alive || busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const s = await api.telegramStatus();
        if (!alive) return;
        if (s.status === 'ok') finish(s.user);
        // Tugma bosilmagan kod oldinroq yangilanadi (pastda), shuning uchun bu — haqiqatan vaqt tugagani (masalan, kompyuter uxlagan).
        else if (s.status === 'expired') setPhase('expired');
      } catch {
        // Aloqa uzilgan bo'lishi mumkin — keyingi safar yana so'raymiz.
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(tick, POLL_MS);
    // Telegramdan qaytganda kutmasdan darhol tekshiramiz.
    const onVisible = () => void tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [polling, finish]);

  // Tugma bosilmagan bo'lsa — kod eskirishidan oldin yangisi olinadi.
  useEffect(() => {
    if (phase !== 'ready' || !request) return;
    const refresh = () => {
      if (Date.now() >= request.staleAt) startNew().catch(() => undefined);
    };
    const timer = window.setTimeout(refresh, Math.max(0, request.staleAt - Date.now()));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [phase, request, startNew]);

  if (user) return <Navigate to={from} replace />;

  async function retry() {
    setError(null);
    try {
      await startNew();
      setPhase('ready');
    } catch (err) {
      setError(errorText(err));
      setPhase('error');
    }
  }

  async function devLogin() {
    setError(null);
    try {
      finish((await api.devLogin()).user);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const botUrl = request?.botUrl;
  const telegramLink = (label: string, primary: boolean) =>
    botUrl ? (
      <a
        href={botUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`btn ${primary ? 'btn--primary' : 'btn--secondary'} btn--block btn--lg`}
        onClick={() => {
          writeOpened(botUrl);
          setPhase('waiting');
        }}
      >
        <Icon name="telegram" size={22} />
        {label}
      </a>
    ) : (
      <button type="button" className="btn btn--primary btn--block btn--lg" disabled>
        <Icon name="telegram" size={22} />
        {AUTH_TEXT.starting}
      </button>
    );

  return (
    <div className="login">
      <section className="login__brand sb-night" aria-label={AUTH_TEXT.title}>
        <Brand height={44} />
        <p className="login__tagline">{AUTH_TEXT.subtitle}</p>
        <ul className="login__features" role="list">
          {AUTH_TEXT.features.map((f) => (
            <li key={f}>
              <Icon name="check" size={18} />
              {f}
            </li>
          ))}
        </ul>
      </section>

      <div className="login__card">
        <div className="login__lang"><LangPicker compact /></div>
        <h1 className="login__title">{AUTH_TEXT.heading}</h1>
        <p className="login__sub">{AUTH_TEXT.lead}</p>

        {(phase === 'loading' || phase === 'ready') && telegramLink(AUTH_TEXT.telegramButton, true)}

        {phase === 'waiting' && (
          <div className="login__waiting" role="status" aria-live="polite">
            <p className="login__waiting-title">
              <span className="spinner" aria-hidden="true" />
              {AUTH_TEXT.waitingTitle}
            </p>
            <p className="login__hint">{AUTH_TEXT.waitingHint}</p>
            {telegramLink(AUTH_TEXT.openTelegram, false)}
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setPhase('ready')}>
              {AUTH_TEXT.cancel}
            </button>
          </div>
        )}

        {desktop && botUrl && (phase === 'ready' || phase === 'waiting') && (
          <figure className="login__qr-box">
            <QrCode text={botUrl} />
            <figcaption className="login__hint">{AUTH_TEXT.qrHint}</figcaption>
          </figure>
        )}

        {phase === 'expired' && (
          <>
            <p className="notice notice--muted" role="status">
              {AUTH_TEXT.expired}
            </p>
            <button type="button" className="btn btn--primary btn--block btn--lg" onClick={retry}>
              {AUTH_TEXT.retry}
            </button>
          </>
        )}

        {phase === 'off' && (
          <p className="notice notice--muted" role="status">
            {AUTH_TEXT.notConfigured}
          </p>
        )}

        {phase === 'error' && (
          <button
            type="button"
            className="btn btn--primary btn--block btn--lg"
            onClick={() => {
              setError(null);
              setPhase('loading');
              setAttempt((a) => a + 1);
            }}
          >
            {AUTH_TEXT.retry}
          </button>
        )}

        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}

        {options?.devLogin && (
          <button type="button" className="btn btn--ghost btn--block" onClick={devLogin}>
            {AUTH_TEXT.devLogin}
          </button>
        )}
        <p className="login__links"><Link to="/obuna">{tr`Obunalar va narxlar`}</Link><Link to="/oferta">{tr`Ommaviy oferta`}</Link></p>
      </div>
    </div>
  );
}

/** Havolaning QR kodi (kutubxona faqat kompyuterda yuklanadi). Qorong'i ko'rinishda ham oq fonda — skaner o'qishi uchun. */
function QrCode({ text }: { text: string }) {
  const [qr, setQr] = useState<{ d: string; size: number } | null>(null);

  useEffect(() => {
    let alive = true;
    import('qrcode-generator')
      .then(({ default: qrcode }) => {
        const code = qrcode(0, 'M');
        code.addData(text);
        code.make();
        const n = code.getModuleCount();
        let d = '';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
        if (alive) setQr({ d, size: n });
      })
      .catch(() => {
        if (alive) setQr(null);
      });
    return () => {
      alive = false;
    };
  }, [text]);

  const quiet = 3;
  if (!qr) return <div className="login__qr" aria-hidden="true" />;
  const full = qr.size + quiet * 2;
  return (
    <svg className="login__qr" viewBox={`${-quiet} ${-quiet} ${full} ${full}`} shapeRendering="crispEdges" role="img" aria-label="QR">
      <rect x={-quiet} y={-quiet} width={full} height={full} className="login__qr-bg" />
      <path d={qr.d} className="login__qr-ink" />
    </svg>
  );
}
