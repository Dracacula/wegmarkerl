import { StampRules, StampShapeEl } from '../StampShapes';
import { INK_FONT, type InkProps } from './types';
import { StampSvg } from './StampSvg';

export function DiamondInk({ sil, ink, name, code, dateLabel, className }: InkProps) {
  return (
    <StampSvg sil={sil} className={className}>
      <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" opacity="0.88" />
      <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" strokeDasharray="6 2" opacity="0.74" />
      <StampRules rules={sil.rules} stroke={ink} strokeWidth="1" opacity="0.55" />
      <g fontFamily={INK_FONT}>
        <text
          x="80"
          y="42"
          textAnchor="middle"
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2"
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
          opacity="0.8"
        >
          {name.slice(0, 12)}
        </text>
      </g>
    </StampSvg>
  );
}
