// "Uzum kabinetiga kirmasdan nakladnoy yarating" — sahifaning bosh harakati: tovar ortilgan mashina Uzum omboriga ketyapti.
// Har bir harakatlanuvchi bo'lak alohida kichik qatlam: faqat transform va opacity o'zgaradi, rasm qayta chizilmaydi.
import { tr } from '../../../../domain/i18n.ts';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { num } from '../../format.ts';

const W = 560;
const H = 225;

/** Sahnaning bir bo'lagi: o'rni va o'lchami chizma birligida, ekranda — foizda (sahna torayganda birga kichrayadi). */
function Part({ x = 0, y = 0, w = W, h = H, className, children }: { x?: number; y?: number; w?: number; h?: number; className?: string; children: ReactNode }) {
  const style: CSSProperties = { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` };
  return (
    <svg className={className} style={style} viewBox={`${x} ${y} ${w} ${h}`}>
      {children}
    </svg>
  );
}

const WHEELS = [122, 216, 312];

export function TruckCta({ ref, units, paused, onClick }: { ref: Ref<HTMLButtonElement>; units: number; /** Blok ekranda ko'rinmayapti: harakat to'xtaydi. */ paused: boolean; onClick: () => void }) {
  const count = num(units);
  return (
    <button ref={ref} type="button" className={`truck-cta${paused ? ' is-paused' : ''}`} onClick={onClick}>
      <span className="truck-cta__text">
        <strong>{tr`Uzum kabinetiga kirmasdan `}<br />{tr`nakladnoy yarating`}</strong>
        <span>{tr`Nakladnoy Uzum kabinetida ham o'zi yaratiladi.`}</span>
        <span className="truck-cta__go">{tr`Nakladnoy yaratish`}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15M13 5l7 7-7 7" />
          </svg>
        </span>
      </span>

      <span className="truck" aria-hidden="true">
        <Part>
          <circle className="t-glow" cx="452" cy="86" r="104" />
          <circle className="t-glow-2" cx="452" cy="86" r="70" />
          <path className="t-city" d="M0 201V158h34v-28h38v44h30v-22h44v30h40v-52h34v66h44v-34h38v34z" />
          <path className="t-yellow" d="M388 92l78-44 78 44z" />
          <path className="t-white" d="M398 92h136v109H398z" />
          <rect className="t-violet" x="410" y="100" width="112" height="22" rx="6" />
          <text className="truck__sign" x="466" y="111" dominantBaseline="central" textAnchor="middle">{tr`Uzum ombori`}</text>
          <path className="t-deep" d="M426 132h80v69h-80z" />
          <path className="t-shutter" d="M426 141h80M426 151h80" />
          <g className="t-box"><rect x="511" y="177" width="28" height="24" rx="3" /><rect x="515" y="155" width="22" height="22" rx="3" /></g>
          <path className="t-deep" d="M0 201h560v24H0z" />
        </Part>
        <Part className="truck__cloud" x={92} y={21} w={70} h={29}>
          <g className="t-cloud"><rect x="92" y="34" width="70" height="16" rx="8" /><circle cx="118" cy="34" r="13" /><circle cx="139" cy="37" r="9" /></g>
        </Part>
        <Part className="truck__cloud truck__cloud--2" x={292} y={13} w={48} h={21}>
          <g className="t-cloud"><rect x="292" y="22" width="48" height="12" rx="6" /><circle cx="312" cy="22" r="9" /></g>
        </Part>
        <Part className="truck__road" y={213} w={660} h={4}>
          <path className="t-road" d="M2 215h658" />
        </Part>
        <span className="truck__drive">
          <Part className="truck__wind" x={17} y={115} w={54} h={50}>
            <path className="t-wind" d="M38 118h30M20 140h48M46 162h22" />
          </Part>
          <Part className="truck__body" x={76} y={80} w={274} h={107}>
            <rect className="t-yellow" x="82" y="80" width="172" height="102" rx="12" />
            <path className="t-yellow-2" d="M82 164h172v18H82z" />
            <text className="truck__count" x="168" y="126" textAnchor="middle" fontSize={count.length > 6 ? 34 : 42}>{count}</text>
            <text className="truck__unit" x="168" y="148" textAnchor="middle">{tr`dona tayyor`}</text>
            <path className="t-white" d="M262 108h44c8 0 13 3 17 10l22 34v30h-83z" />
            <path className="t-deep" d="M275 119h30l20 31h-50z" />
            <path className="t-glint" d="M283 123l-6 23" />
            <rect className="t-lamp" x="336" y="162" width="11" height="10" rx="3" />
            <rect className="t-black" x="76" y="178" width="274" height="9" rx="4" />
          </Part>
          <Part x={103} y={171} w={228} h={38}>
            {WHEELS.map((cx) => <g key={cx}><circle className="t-black" cx={cx} cy="190" r="19" /><circle className="t-white" cx={cx} cy="190" r="10" /></g>)}
          </Part>
          {WHEELS.map((cx) => (
            <Part key={cx} className="truck__wheel" x={cx - 10} y={180} w={20} h={20}>
              <path className="t-spoke" d={`M${cx - 9} 190h18M${cx} 181v18`} />
              <circle className="t-black" cx={cx} cy="190" r="3" />
            </Part>
          ))}
        </span>
        <Part className="truck__doc" x={350} y={20} w={61} h={69}>
          <rect className="t-white" x="350" y="20" width="50" height="62" rx="8" />
          <path className="t-lines" d="M360 34h30M360 45h30M360 56h16" />
          <circle className="t-ok" cx="398" cy="76" r="13" />
          <path className="t-tick" d="M392 76l4 4 8-8" />
        </Part>
      </span>
    </button>
  );
}
