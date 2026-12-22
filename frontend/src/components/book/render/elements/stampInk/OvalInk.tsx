import { StampRules, StampShapeEl } from '../StampShapes';
import { INK_FONT, type InkProps } from './types';
import { StampSvg } from './StampSvg';

export function OvalInk({ sil, ink, name, code, dateLabel, className }: InkProps) {
  return (
    <StampSvg sil={sil} className={className}>
      <StampShapeEl shape={sil.outline} fill="none" stroke={ink} strokeWidth="3.2" strokeDasharray="18 2 10 1.5" opacity="0.88" />
      <StampShapeEl shape={sil.inner} fill="none" stroke={ink} strokeWidth="1.2" opacity="0.72" />
      <StampRules rules={sil.rules} stroke={ink} strokeWidth="0.95" opacity="0.55" />
      <g fontFamily={INK_FONT}>
        <text
          x="92"
          y="36"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2.6"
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
        >
          ★ {name} ★
        </text>
        <text
          x="92"
          y="91"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2"
          opacity="0.84"
        >
          {code} · {dateLabel}
        </text>
      </g>
    </StampSvg>
  );
}
