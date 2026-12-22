import { StampShapeEl } from '../StampShapes';
import { INK_FONT, type InkProps } from './types';
import { StampSvg } from './StampSvg';

export function WaxSealInk({ sil, ink, uid, code, dateLabel, className }: InkProps) {
  const gradId = `wax-grad-${uid}`;
  return (
    <StampSvg sil={sil} className={className}>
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
      <g fontFamily={INK_FONT}>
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
        >
          {dateLabel}
        </text>
      </g>
    </StampSvg>
  );
}
