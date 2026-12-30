// Ko'rinish: tizim bo'yicha, yorug' yoki qorong'i. Profilda nomlari bilan, profil menyusida faqat belgilar.
import { tr } from '../../../domain/i18n.ts';
import { useEffect, useState } from 'react';
import { applyTheme, onTheme, readTheme, type Theme } from '../theme.ts';
import { Icon, type IconName } from './Icon.tsx';

const THEMES: { id: Theme; label: string; icon: IconName }[] = [
  { id: 'system', label: tr`Avto`, icon: 'screen' },
  { id: 'light', label: tr`Yorug'`, icon: 'sun' },
  { id: 'dark', label: tr`Qorong'i`, icon: 'moon' },
];

export function ThemePicker({ compact }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => onTheme(setTheme), []);
  return (
    <div className={`segmented${compact ? '' : ' segmented--fill'}`} role="radiogroup" aria-label={tr`Ko'rinish`}>
      {THEMES.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} aria-label={t.label} title={compact ? t.label : undefined} className={`segmented__option${theme === t.id ? ' is-active' : ''}`} onClick={() => applyTheme(t.id)}>
          <Icon name={t.icon} size={compact ? 18 : 16} />
          {!compact && t.label}
        </button>
      ))}
    </div>
  );
}
