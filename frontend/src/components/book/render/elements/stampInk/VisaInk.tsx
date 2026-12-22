import { fitScale } from '../../../domain/foilLayout';
import { STAMP_CHAR_EM, STAMP_FONT, StampRules, StampShapeEl } from '../StampShapes';
import { NO_DATE_LABEL, type InkProps } from './types';
import { StampSvg } from './StampSvg';

const ROSE = { x: 119, y: 36, scale: 22 / 48 };
/** Same stamp-ink wobble the other designs get from their dashes. */
const ROUGH = { baseFrequency: 0.9, octaves: 2, scale: 1.6 };

function fitted(text: string, size: number, spacing: number, maxWidth: number) {
  const k = fitScale({ text, size, spacing, charEm: STAMP_CHAR_EM.label, maxWidth });
  return { size: size * k, spacing: spacing * k };
}

export function VisaInk({ sil, ink, uid, name, code, dateLabel, tripLabel, className }: InkProps) {
  const roughId = `visa-rough-${uid}`;
  const hasDate = dateLabel !== '' && dateLabel !== NO_DATE_LABEL;
  const nameFit = fitted(name, 13, 4, 136);
  const dateFit = fitted(dateLabel, 15.5, 0.3, 92);
  const trip = tripLabel.toUpperCase().slice(0, 30);
  const tripFit = fitted(trip, 8.5, 2.5, 136);
  const face = { fontFamily: STAMP_FONT.label } as const;
  return (
    <StampSvg sil={sil} className={className} design="visa">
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
    </StampSvg>
  );
}
