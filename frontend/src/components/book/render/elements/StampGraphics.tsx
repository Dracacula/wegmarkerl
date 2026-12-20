import { useId } from 'react';
import { cn } from '@/lib/utils';
import { resolveArchivalInk, type ArchivalInkId } from '../../config/palettes';
import type { StampDesignId } from '../../config/stampDesigns';
import { STAMP_SILHOUETTES } from '../../config/stampSilhouettes';
import { fitScale } from '../../domain/foilLayout';
import { STAMP_CHAR_EM, STAMP_FONT, StampRules, StampShapeEl, viewBoxOf } from './StampShapes';

export interface StampGraphicProps {
  countryCode: string;
  countryName: string;
  dateLabel: string;
  stampStyle: StampDesignId;
  inkColor: ArchivalInkId;
  isDarkPaper: boolean;
  /** The trip's name, printed on the visa box. */
  tripLabel?: string;
  className?: string;
}

/** What `dateLabel` says when the trip has no date; the visa box then leaves its date cell empty. */
export const NO_DATE_LABEL = 'ENTRY';

export function StampStyleSvg({
  countryCode,
  countryName,
  dateLabel,
  stampStyle,
  inkColor,
  isDarkPaper,
  tripLabel = '',
  className,
}: StampGraphicProps) {
  const uid = useId().replace(/:/g, '');
  const ink = resolveArchivalInk(inkColor, isDarkPaper).resolvedColor;
  const displayName = countryName.toUpperCase().slice(0, 18);
  const code = countryCode.toUpperCase();
  const sil = STAMP_SILHOUETTES[stampStyle];

  if (stampStyle === 'visa') {
    return <VisaInk sil={sil} ink={ink} uid={uid} name={displayName} code={code} dateLabel={dateLabel} tripLabel={tripLabel} className={className} />;
  }

  if (stampStyle === 'rectangle') {
    return (
      <svg
        viewBox={viewBoxOf(sil)}
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" strokeDasharray="16 2.5 8 1.5" opacity="0.88" />
        <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" opacity="0.72" />
        <StampRules rules={sil.rules} stroke={ink} strokeWidth="1" opacity="0.55" />
        <text
          x="90"
          y="28"
          textAnchor="middle"
          fill={ink}
          fontSize="11"
          fontWeight="700"
          letterSpacing="2.4"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {displayName}
        </text>
        <text
          x="90"
          y="63"
          textAnchor="middle"
          fill={ink}
          fontSize="24"
          fontWeight="800"
          letterSpacing="3.5"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {code}
        </text>
        <text
          x="90"
          y="77"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="600"
          letterSpacing="1.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
        <text
          x="90"
          y="99"
          textAnchor="middle"
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.82"
        >
          IMMIGRATION · ENTRY
        </text>
      </svg>
    );
  }

  if (stampStyle === 'oval') {
    return (
      <svg
        viewBox={viewBoxOf(sil)}
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" strokeDasharray="18 2 10 1.5" opacity="0.88" />
        <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" opacity="0.72" />
        <StampRules rules={sil.rules} stroke={ink} strokeWidth="0.95" opacity="0.55" />
        <text
          x="92"
          y="36"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2.6"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          PAR AVION · AIRMAIL
        </text>
        <text
          x="92"
          y="64"
          textAnchor="middle"
          fill={ink}
          fontSize="16"
          fontWeight="800"
          letterSpacing="2.2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          ★ {displayName} ★
        </text>
        <text
          x="92"
          y="91"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.84"
        >
          {code} · {dateLabel}
        </text>
      </svg>
    );
  }

  if (stampStyle === 'diamond') {
    return (
      <svg
        viewBox={viewBoxOf(sil)}
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" opacity="0.88" />
        <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" strokeDasharray="6 2" opacity="0.74" />
        <StampRules rules={sil.rules} stroke={ink} strokeWidth="1" opacity="0.55" />
        <text
          x="80"
          y="42"
          textAnchor="middle"
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          CUSTOMS
        </text>
        <text
          x="80"
          y="71"
          textAnchor="middle"
          fill={ink}
          fontSize="18"
          fontWeight="800"
          letterSpacing="2.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {code}
        </text>
        <text
          x="80"
          y="94"
          textAnchor="middle"
          fill={ink}
          fontSize="8"
          fontWeight="700"
          letterSpacing="1.2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
        <text
          x="80"
          y="106"
          textAnchor="middle"
          fill={ink}
          fontSize="7"
          fontWeight="700"
          letterSpacing="1.4"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.8"
        >
          {displayName.slice(0, 12)}
        </text>
      </svg>
    );
  }

  if (stampStyle === 'wax-seal') {
    const gradId = `wax-grad-${uid}`;
    return (
      <svg
        viewBox={viewBoxOf(sil)}
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradId} cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="45%" stopColor={ink} stopOpacity="0.92" />
            <stop offset="100%" stopColor="#14100C" stopOpacity="0.95" />
          </radialGradient>
        </defs>
        <StampShapeEl shape={sil.outline} fill={ink} opacity="0.92" />
        <StampShapeEl shape={sil.outline} fill={`url(#${gradId})`} />
        <StampShapeEl shape={sil.inner} fill="none" stroke="#FFF7E6" strokeOpacity="0.45" strokeWidth="2.2" />
        <circle
          cx="65"
          cy="65"
          r="38"
          fill="none"
          stroke="#000000"
          strokeOpacity="0.22"
          strokeWidth="1.4"
        />
        <text
          x="65"
          y="63"
          textAnchor="middle"
          fill="#FFF8EC"
          fontSize="24"
          fontWeight="800"
          letterSpacing="3"
          fontFamily="Georgia, serif"
        >
          {code}
        </text>
        <text
          x="65"
          y="81"
          textAnchor="middle"
          fill="#FFF8EC"
          fillOpacity="0.88"
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="1.6"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
      </svg>
    );
  }

  const topArcId = `stamp-top-${uid}`;
  const botArcId = `stamp-bot-${uid}`;
  return (
    <svg
      viewBox={viewBoxOf(sil)}
      className={cn('w-full h-full overflow-visible select-none', className)}
      aria-hidden="true"
    >
      <defs>
        <path id={topArcId} d="M 22,70 A 48,48 0 1,1 118,70" />
        <path id={botArcId} d="M 118,70 A 48,48 0 1,1 22,70" />
      </defs>
      <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" strokeDasharray="16 2 9 1.5" opacity="0.88" />
      <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" opacity="0.72" />
      <circle
        cx="70"
        cy="70"
        r="37"
        fill="none"
        stroke={ink}
        strokeWidth="1.2"
        opacity="0.72"
      />
      <text
        fill={ink}
        fontSize="10.5"
        fontWeight="700"
        letterSpacing="2.2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          {displayName}
        </textPath>
      </text>
      <text
        fill={ink}
        fontSize="8.5"
        fontWeight="700"
        letterSpacing="2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
        opacity="0.82"
      >
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          ★ PASSPORT ENTRY ★
        </textPath>
      </text>
      <line x1="38" y1="57" x2="102" y2="57" stroke={ink} strokeWidth="0.9" opacity="0.55" />
      <line x1="38" y1="83" x2="102" y2="83" stroke={ink} strokeWidth="0.9" opacity="0.55" />
      <text
        x="70"
        y="74"
        textAnchor="middle"
        fill={ink}
        fontSize="11"
        fontWeight="800"
        letterSpacing="1.6"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {dateLabel}
      </text>
      <text
        x="70"
        y="96"
        textAnchor="middle"
        fill={ink}
        fontSize="9.5"
        fontWeight="800"
        letterSpacing="2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {code}
      </text>
    </svg>
  );
}

const ROSE = { x: 119, y: 36, scale: 22 / 48 };
/** Same stamp-ink wobble the other designs get from their dashes. */
const ROUGH = { baseFrequency: 0.9, octaves: 2, scale: 1.6 };

function fitted(text: string, size: number, spacing: number, maxWidth: number) {
  const k = fitScale({ text, size, spacing, charEm: STAMP_CHAR_EM.label, maxWidth });
  return { size: size * k, spacing: spacing * k };
}

function VisaInk({
  sil,
  ink,
  uid,
  name,
  code,
  dateLabel,
  tripLabel,
  className,
}: {
  sil: (typeof STAMP_SILHOUETTES)['visa'];
  ink: string;
  uid: string;
  name: string;
  code: string;
  dateLabel: string;
  tripLabel: string;
  className?: string;
}) {
  const roughId = `visa-rough-${uid}`;
  const hasDate = dateLabel !== '' && dateLabel !== NO_DATE_LABEL;
  const nameFit = fitted(name, 13, 4, 136);
  const dateFit = fitted(dateLabel, 15.5, 0.3, 92);
  const trip = tripLabel.toUpperCase().slice(0, 30);
  const tripFit = fitted(trip, 8.5, 2.5, 136);
  const face = { fontFamily: STAMP_FONT.label } as const;
  return (
    <svg
      viewBox={viewBoxOf(sil)}
      data-stamp-design="visa"
      className={cn('w-full h-full overflow-visible select-none', className)}
      aria-hidden="true"
    >
      <defs>
        <filter id={roughId}>
          <feTurbulence type="fractalNoise" baseFrequency={ROUGH.baseFrequency} numOctaves={ROUGH.octaves} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={ROUGH.scale} />
        </filter>
      </defs>
      <g fill="none" stroke={ink} filter={`url(#${roughId})`} opacity="0.9">
        <StampShapeEl shape={sil.outline} strokeWidth="2.5" />
        <StampShapeEl shape={sil.inner} />
        <StampRules rules={sil.rules} />
        <line x1="108" y1="30" x2="108" y2="77" />
      </g>
      <g fill={ink} opacity="0.9" style={face}>
        <text x="80" y="24" textAnchor="middle" fontSize={nameFit.size} fontWeight="600" letterSpacing={nameFit.spacing}>
          {name}
        </text>
        <text x="15" y="45" fontSize="8" letterSpacing="1.5">
          ENTRY
        </text>
        {hasDate && (
          <text x="15" y="66" fontSize={dateFit.size} fontWeight="700" letterSpacing={dateFit.spacing}>
            {dateLabel}
          </text>
        )}
        <text x="130" y="72" textAnchor="middle" fontSize="9" fontWeight="600" letterSpacing="2">
          {code}
        </text>
        {trip && (
          <text x="80" y="90" textAnchor="middle" fontSize={tripFit.size} letterSpacing={tripFit.spacing}>
            {trip}
          </text>
        )}
      </g>
      <g transform={`translate(${ROSE.x} ${ROSE.y}) scale(${ROSE.scale})`} fill="none" stroke={ink} opacity="0.9">
        <circle cx="24" cy="24" r="21" strokeWidth="1.5" />
        <circle cx="24" cy="24" r="16" strokeDasharray="1 3" />
        <path d="M24 5l4 15 15 4-15 4-4 15-4-15-15-4 15-4z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M24 5v38M5 24h38" strokeWidth="0.75" />
      </g>
    </svg>
  );
}
