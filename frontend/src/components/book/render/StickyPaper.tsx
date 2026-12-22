import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DESCENDER_ROOM } from '../config/pageType';
import { STICKY_SHAPE, stickyBandFill, stickyDesignSpec, type StickyLength } from '../config/stickyDesigns';
import type { StickyDesign } from '../domain/chapterTypes';

const lengthIn = (unit: number): StickyLength => (n) => `${Math.round(n * unit * 100) / 100}px`;

export interface StickyPaperProps {
  design?: StickyDesign;
  paper: string;
  ink: string;
  /** Font of the writing. */
  type: CSSProperties;
  /** Px per note unit, and the unit the ornament is drawn in. */
  unit?: number;
  detail?: number;
  /** Absent: no header. An empty string keeps the empty band. */
  title?: ReactNode;
  titleTestId?: string;
  children?: ReactNode;
}

/** The one drawing of a sticky, for the book marker, the note element and their design pictures. Fills its box. */
export function StickyPaper({ design, paper, ink, type, unit = 1, detail = unit, title, titleTestId, children }: StickyPaperProps) {
  const spec = stickyDesignSpec(design);
  const u = lengthIn(unit);
  const d = lengthIn(detail);
  const { pad, band } = STICKY_SHAPE;
  const header = title !== undefined;
  const top = !header && spec.headroom ? d(spec.headroom.bare) : u(pad.y);
  return (
    <div
      data-testid="sticky-paper"
      data-sticky-design={spec.id}
      data-header={header ? 'true' : 'false'}
      className="absolute inset-0"
      style={{ color: ink, lineHeight: STICKY_SHAPE.lineHeight, filter: STICKY_SHAPE.shadow, ...type }}
    >
      <div className="absolute inset-0 flex flex-col overflow-hidden" style={{ background: paper, padding: `${top} ${u(pad.x)} ${u(pad.y)}`, clipPath: spec.clip?.(d) }}>
        {header && (
          <div
            data-testid="sticky-band"
            className="flex-none"
            style={{
              margin: `-${top} -${u(pad.x)} ${u(band.gap)}`,
              padding: `${spec.headroom ? d(spec.headroom.band) : u(band.top)} ${u(pad.x)} ${u(band.bottom)}`,
              background: stickyBandFill(paper, ink),
              fontWeight: 700,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <div data-testid={titleTestId} className="truncate" style={{ minHeight: `${STICKY_SHAPE.lineHeight}em`, ...DESCENDER_ROOM }}>
              {title}
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-hidden" style={{ backgroundImage: spec.ruled?.(ink) }}>
          {children}
        </div>
      </div>
      {spec.ornament && <span aria-hidden="true" className="pointer-events-none absolute" style={spec.ornament(d, { paper, ink })} />}
    </div>
  );
}

export function StickyHint({ children }: { children: ReactNode }) {
  return <span style={{ opacity: STICKY_SHAPE.hintOpacity }}>{children}</span>;
}

/** Text that ends with an ellipsis on the last line that fits whole, at any size of the note. */
export function StickyText({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<number>();
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const line = parseFloat(getComputedStyle(box).lineHeight);
      setLines(box.clientHeight > 0 && line > 0 ? Math.max(1, Math.floor((box.clientHeight + 1) / line)) : undefined);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  });
  return (
    <div ref={ref} className="h-full overflow-hidden">
      <div className="overflow-hidden whitespace-pre-wrap [overflow-wrap:anywhere]" style={lines ? { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines } : undefined}>
        {children}
      </div>
    </div>
  );
}

/** A sticky design at tile size. */
export function StickyDesignPicture({ design, paper, ink }: { design: StickyDesign; paper: string; ink: string }) {
  const { side, unit, detail } = STICKY_SHAPE.picture;
  return (
    <span aria-hidden="true" className="pointer-events-none relative block" style={{ width: side, height: side }}>
      <StickyPaper design={design} paper={paper} ink={ink} type={{ fontSize: 11.5 * unit }} unit={unit} detail={detail} />
    </span>
  );
}
