import { StampRules, StampShapeEl } from '../StampShapes';
import { INK_FONT, type InkProps } from './types';
import { StampSvg } from './StampSvg';

export function RectangleInk({ sil, ink, name, code, dateLabel, className }: InkProps) {
  return (
    <StampSvg sil={sil} className={className}>
      <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" strokeDasharray="16 2.5 8 1.5" opacity="0.88" />
      <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" opacity="0.72" />
      <StampRules rules={sil.rules} stroke={ink} strokeWidth="1" opacity="0.55" />
      <g fontFamily={INK_FONT}>
        <text
          x="90"
          y="28"
          textAnchor="middle"
          fill={ink}
          fontSize="11"
          fontWeight="700"
          letterSpacing="2.4"
        >
          {name}
        </text>
        <text
          x="90"
          y="63"
          textAnchor="middle"
          fill={ink}
          fontSize="24"
          fontWeight="800"
          letterSpacing="3.5"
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
          opacity="0.82"
        >
          IMMIGRATION · ENTRY
        </text>
      </g>
    </StampSvg>
  );
}
