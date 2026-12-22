import { StampShapeEl } from '../StampShapes';
import { INK_FONT, type InkProps } from './types';
import { StampSvg } from './StampSvg';

export function RoundInk({ sil, ink, uid, name, code, dateLabel, className }: InkProps) {
  const topArcId = `stamp-top-${uid}`;
  const botArcId = `stamp-bot-${uid}`;
  return (
    <StampSvg sil={sil} className={className}>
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
      <g fontFamily={INK_FONT}>
        <text
          fill={ink}
          fontSize="10.5"
          fontWeight="700"
          letterSpacing="2.2"
        >
          <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
            {name}
          </textPath>
        </text>
        <text
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2"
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
        >
          {code}
        </text>
      </g>
    </StampSvg>
  );
}
