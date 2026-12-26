import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { DESCENDER_ROOM } from '../config/pageType';
import { STICKY_SHAPE, stickyBandFill, stickyDesignSpec, type StickyLength } from '../config/stickyDesigns';
import type { StickyDesign } from '../domain/chapterTypes';
import { cn } from '@/lib/utils';
import { ClampedText } from './ClampedText';

const lengthIn = (unit: number): StickyLength => (n) => `${Math.round(n * unit * 100) / 100}px`;

export interface StickyPaperProps {
  design?: StickyDesign;
  paper: string;
  ink: string;
  type: CSSProperties;
  unit?: number;
  detail?: number;
  title?: ReactNode;
  titleTestId?: string;
  /** The paper grows with its content up to the room it is given, for reading a whole note. */
  grows?: boolean;
  /** The text carries the ruled lines itself, because it scrolls. */
  rulesScroll?: boolean;
  children?: ReactNode;
}

export function StickyPaper({ design, paper, ink, type, unit = 1, detail = unit, title, titleTestId, grows = false, rulesScroll = false, children }: StickyPaperProps) {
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
      className={grows ? 'relative flex min-h-0 w-full flex-col' : 'absolute inset-0'}
      style={{ color: ink, lineHeight: STICKY_SHAPE.lineHeight, filter: STICKY_SHAPE.shadow, ...type }}
    >
      <div className={cn('flex flex-col overflow-hidden', grows ? 'min-h-0' : 'absolute inset-0')} style={{ background: paper, padding: `${top} ${u(pad.x)} ${u(pad.y)}`, clipPath: spec.clip?.(d) }}>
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
        <div className={cn('min-h-0 flex-1 overflow-hidden', grows && 'flex flex-col')} style={{ backgroundImage: grows || rulesScroll ? undefined : spec.ruled?.(ink) }}>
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

export function StickyText({ children, ...clamped }: Pick<ComponentProps<typeof ClampedText>, 'children' | 'onCut' | 'overflow' | 'textStyle'>) {
  return (
    <ClampedText textClassName="whitespace-pre-wrap [overflow-wrap:anywhere]" {...clamped}>
      {children}
    </ClampedText>
  );
}

export function StickyDesignPicture({ design, paper, ink }: { design: StickyDesign; paper: string; ink: string }) {
  const { side, unit, detail } = STICKY_SHAPE.picture;
  return (
    <span aria-hidden="true" className="pointer-events-none relative block" style={{ width: side, height: side }}>
      <StickyPaper design={design} paper={paper} ink={ink} type={{ fontSize: 11.5 * unit }} unit={unit} detail={detail} />
    </span>
  );
}
