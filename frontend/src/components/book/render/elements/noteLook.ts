import type { CSSProperties } from 'react';
import { NOTE_TYPE, type NoteDesignSpec } from '../../config/noteDesigns';
import { resolveNoteFontFamily, resolveNotePaperTint } from '../../config/palettes';
import type { NoteElement } from '../../domain/chapterDocument';

const TORN_EDGE =
  'polygon(0% 1%, 4% 0%, 9% 1.5%, 16% 0.3%, 23% 1.2%, 31% 0%, 39% 1.4%, 48% 0.2%, 57% 1.3%, 66% 0%, 75% 1.2%, 84% 0.3%, 93% 1.3%, 100% 0.4%, 99.4% 96%, 94% 99%, 87% 96.5%, 79% 99.5%, 71% 96.8%, 63% 99.2%, 54% 96.6%, 45% 99.4%, 36% 96.8%, 27% 99.2%, 18% 96.5%, 9% 99.4%, 2% 97%, 0% 99%)';
const ruledLines = (color: string, line: string): string =>
  `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${line} - 1px), ${color} calc(${line} - 1px), ${color} ${line})`;

function headingRuleOf(design: NoteDesignSpec): string {
  if (design.hasIndexHeaderRule) return 'rgba(182, 75, 50, 0.55)';
  return design.usesPaperTint ? 'rgba(0,0,0,0.14)' : 'var(--book-rule)';
}

export function noteLook(element: NoteElement, design: NoteDesignSpec, reading?: { fontSize: number; lineHeight: number }) {
  const tint = resolveNotePaperTint(element.stickyColor ?? design.defaultTint);
  const font = resolveNoteFontFamily(element.fontFamily);
  const tinted = design.usesPaperTint;
  const textColor = tinted ? tint.textHex : 'var(--book-ink)';

  const surface: CSSProperties = {
    backgroundColor: tinted ? tint.bgHex : 'transparent',
    color: textColor,
    border: tinted ? `1px solid ${tint.borderHex}` : undefined,
    padding: tinted
      ? 'calc(1.8 * var(--ju)) calc(2.0 * var(--ju))'
      : 'calc(0.6 * var(--ju)) calc(0.8 * var(--ju))',
    clipPath: design.hasTornEdge ? TORN_EDGE : undefined,
  };

  const line = reading ? `${reading.lineHeight}px` : `calc(1em * ${NOTE_TYPE.lineHeight})`;
  const body: CSSProperties = {
    fontSize: reading ? `${reading.fontSize}px` : `calc(${NOTE_TYPE.baseFontUnits * element.fontScale} * var(--ju))`,
    lineHeight: reading ? line : NOTE_TYPE.lineHeight,
    fontFamily: font.cssFontFamily,
    fontStyle: font.italic ? 'italic' : 'normal',
    ...(design.hasRuledLines ? { backgroundImage: ruledLines(tinted ? 'rgba(50, 74, 110, 0.16)' : 'var(--book-rule)', line) } : {}),
    ...(design.hasDotGrid
      ? {
          backgroundImage: 'radial-gradient(circle, rgba(64, 58, 46, 0.28) 1px, transparent 1px)',
          backgroundSize: 'calc(2.6 * var(--ju)) calc(2.6 * var(--ju))',
        }
      : {}),
  };

  return {
    tint,
    surface,
    body,
    textColor,
    mutedColor: tinted ? tint.mutedTextHex : 'var(--book-ink-3)',
    headingRule: headingRuleOf(design),
  };
}
