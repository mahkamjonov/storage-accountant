import { tr } from '../../../domain/i18n.ts';
import type { Rating } from '../../../domain/index.ts';
import { Icon } from './Icon.tsx';

export function Stars({ rating }: { rating: Rating }) {
  return (
    <span className="stars" role="img" aria-label={tr`${rating} baho`}>
      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={18} className={n <= rating ? 'is-on' : undefined} />)}
    </span>
  );
}
