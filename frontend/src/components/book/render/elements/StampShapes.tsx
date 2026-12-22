import type { SVGProps } from 'react';
import type { StampRule, StampShape, StampSilhouette } from '../../config/stampSilhouettes';

/** Faces of the stamp text: the passport-stamp label face and the display serif of the foil. */
export const STAMP_NAME_MAX = 18;

export const STAMP_FONT = { label: 'var(--font-numeric)', display: 'var(--font-serif)' } as const;
/** Average glyph width of those faces in em, used to fit text into its room. */
export const STAMP_CHAR_EM = { label: 0.5, display: 0.5 } as const;

export const viewBoxOf = (s: StampSilhouette) => `0 0 ${s.viewBox.w} ${s.viewBox.h}`;

type Paint = Omit<SVGProps<SVGElement>, 'ref'>;

/** One silhouette shape, drawn with whatever paint the caller gives it (ink strokes, foil fill). */
export function StampShapeEl({ shape, ...paint }: { shape: StampShape } & Paint) {
  switch (shape.kind) {
    case 'rect':
      return <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} {...(paint as SVGProps<SVGRectElement>)} />;
    case 'circle':
      return <circle cx={shape.cx} cy={shape.cy} r={shape.r} {...(paint as SVGProps<SVGCircleElement>)} />;
    case 'ellipse':
      return <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...(paint as SVGProps<SVGEllipseElement>)} />;
    case 'polygon':
      return <polygon points={shape.points} {...(paint as SVGProps<SVGPolygonElement>)} />;
    case 'path':
      return <path d={shape.d} {...(paint as SVGProps<SVGPathElement>)} />;
  }
}

export function StampRules({ rules, ...paint }: { rules: readonly StampRule[] } & Paint) {
  return (
    <>
      {rules.map((r) => (
        <line key={r.y} x1={r.x1} x2={r.x2} y1={r.y} y2={r.y} {...(paint as SVGProps<SVGLineElement>)} />
      ))}
    </>
  );
}
