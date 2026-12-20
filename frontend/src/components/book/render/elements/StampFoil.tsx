import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { StampDesignId } from '../../config/stampDesigns';
import { STAMP_SILHOUETTES } from '../../config/stampSilhouettes';
import { fitScale, splitLabel } from '../../domain/foilLayout';
import { STAMP_CHAR_EM, STAMP_FONT, StampShapeEl, StampRules, viewBoxOf } from './StampShapes';

const FOIL_STOPS = [
  { offset: 0, color: 'var(--book-foil-hi)' },
  { offset: 0.55, color: 'var(--book-foil-mid)' },
  { offset: 1, color: 'var(--book-foil-lo)' },
] as const;
const FRAME_OPACITY = 0.55;
const MAX_NAME_CHARS = 18;

/** A country not yet unlocked: brass foil cut to the chosen design's silhouette, with the way to unlock it. */
export function StampFoil({ countryCode, countryName, design }: { countryCode: string; countryName: string; design: StampDesignId }) {
  const { t } = useTranslation();
  const uid = useId().replace(/:/g, '');
  const sil = STAMP_SILHOUETTES[design];
  const { foil } = sil;
  const cx = sil.viewBox.w / 2;
  const gradId = `foil-g-${uid}`;
  const liftId = `foil-lift-${uid}`;

  const name = countryName.toUpperCase().slice(0, MAX_NAME_CHARS);
  const nameK = fitScale({ text: name, size: foil.name.size, spacing: foil.name.spacing, charEm: STAMP_CHAR_EM.label, maxWidth: foil.name.maxWidth });
  const lines = splitLabel(t('book.stamp.foil.unlock'), foil.unlock.lines);
  const unlockK = Math.min(...lines.map((text) => fitScale({ text, size: foil.unlock.size, spacing: 0, charEm: STAMP_CHAR_EM.display, maxWidth: foil.unlock.maxWidth })));
  const press = t('book.stamp.foil.press').toUpperCase();
  const pressK = fitScale({ text: press, size: foil.press.size, spacing: foil.press.spacing, charEm: STAMP_CHAR_EM.label, maxWidth: foil.press.maxWidth });

  return (
    <svg
      viewBox={viewBoxOf(sil)}
      role="img"
      aria-label={t('book.stamp.foil.label', { country: countryName })}
      data-testid={`book-stamp-foil-${countryCode}`}
      data-stamp-state="under-foil"
      data-foil-design={design}
      className="h-full w-full select-none overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0.2" y2="1">
          {FOIL_STOPS.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} style={{ stopColor: stop.color }} />
          ))}
        </linearGradient>
        <filter id={liftId} x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.5" floodColor="var(--book-foil-shadow)" />
        </filter>
      </defs>
      <g filter={`url(#${liftId})`}>
        <StampShapeEl shape={sil.outline} fill={`url(#${gradId})`} />
      </g>
      <g fill="none" stroke="var(--book-foil-frame)" opacity={FRAME_OPACITY}>
        <StampShapeEl shape={sil.inner} />
        <StampRules rules={sil.rules} />
        {sil.foilExtras.map((shape, i) => (
          <StampShapeEl key={i} shape={shape} strokeDasharray="1 3" />
        ))}
      </g>
      <g fill="var(--book-foil-text)" textAnchor="middle">
        <text x={cx} y={foil.name.y} fontSize={foil.name.size * nameK} fontWeight="600" letterSpacing={foil.name.spacing * nameK} style={{ fontFamily: STAMP_FONT.label }}>
          {name}
        </text>
        {lines.map((line, i) => (
          <text
            key={line}
            x={cx}
            y={foil.unlock.y + i * foil.unlock.lineHeight}
            fontSize={foil.unlock.size * unlockK}
            fontWeight="500"
            style={{ fontFamily: STAMP_FONT.display }}
          >
            {line}
          </text>
        ))}
        <text x={cx} y={foil.press.y} fontSize={foil.press.size * pressK} letterSpacing={foil.press.spacing * pressK} style={{ fontFamily: STAMP_FONT.label }}>
          {press}
        </text>
      </g>
    </svg>
  );
}
