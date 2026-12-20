import type { CSSProperties, ReactNode } from 'react';
import { Bus, Car, Compass, Leaf, Plane, Ship, Train, type LucideIcon } from 'lucide-react';
import { ARCHIVAL_INK_PALETTE, NOTE_PAPER_TINTS } from '../config/palettes';
import { TRAY } from '../config/tray';
import type { StampDesignId } from '../config/stampDesigns';
import type { JournalElementType } from '../domain/chapterTypes';
import { StampStyleSvg } from '../render/elements/StampGraphics';

/** One picture of a style tile: a box, an optional inner box, a glyph or an icon. Plain CSS in `--book-*` tokens, so it follows dark mode and never loads anything. */
interface Drawing {
  box?: CSSProperties;
  inner?: CSSProperties;
  text?: string;
  icon?: LucideIcon;
}

const PAPER = 'var(--book-paper)';
const RULE = 'var(--book-rule-strong)';
const MUTED = 'var(--book-ink-3)';
const PHOTO = 'var(--book-pencil)';
const BRASS = 'var(--book-brass)';
const GREEN = 'var(--book-green)';
const STICKY = NOTE_PAPER_TINTS.find((tint) => tint.id === 'yellow')?.bgHex ?? PAPER;
const RING = `0 0 0 1px ${RULE}`;
const MAP_FILL = 'var(--book-ep-bg)';
const TORN = 'polygon(0 0,100% 0,100% 80%,84% 100%,66% 82%,48% 100%,30% 84%,12% 100%,0 86%)';
const TAPE: CSSProperties = { position: 'absolute', top: -3, left: 10, width: 10, height: 5, background: 'var(--book-tape)' };
const fill = (color: string, pos: string, size: string) => `linear-gradient(${color},${color}) ${pos}/${size} no-repeat`;
const lines = (color: string, gap: number) => `repeating-linear-gradient(${PAPER} 0 ${gap - 1}px,${color} ${gap - 1}px ${gap}px)`;
const grid = (size: number) => `linear-gradient(${RULE} 1px,transparent 1px) 0 0/${size}px ${size}px,linear-gradient(90deg,${RULE} 1px,transparent 1px) 0 0/${size}px ${size}px,${PAPER}`;

const DRAWINGS: Record<string, Drawing> = {
  'note.variant.lined': { box: { background: lines(RULE, 6) } },
  'note.variant.unlined': { box: { background: PAPER, boxShadow: RING } },
  'note.variant.sticky': { box: { width: 26, background: STICKY, transform: 'rotate(-4deg)' } },
  'note.variant.grid': { box: { background: grid(6) } },
  'note.variant.index-card': { box: { background: `linear-gradient(${PAPER} 0 5px,var(--book-chalk) 5px 6px,${PAPER} 6px)`, boxShadow: RING } },
  'note.variant.torn-paper': { box: { background: 'var(--book-paper-edge)', clipPath: TORN } },
  'map.style.taped': { box: { position: 'relative', background: MAP_FILL, boxShadow: RING }, inner: TAPE },
  'map.style.clean': { box: { background: MAP_FILL, boxShadow: RING } },
  'map.style.framed': { box: { background: MAP_FILL, border: `3px solid ${PAPER}`, boxShadow: RING } },
  'photo.frame.polaroid': { box: { width: 24, padding: '2px 2px 7px', background: 'var(--book-print)', boxShadow: RING }, inner: { display: 'block', width: '100%', height: '100%', background: PHOTO } },
  'photo.frame.taped': { box: { position: 'relative', background: PHOTO }, inner: TAPE },
  'photo.frame.clean': { box: { background: PHOTO } },
  'photo.frame.deckle': { box: { background: PHOTO, clipPath: TORN } },
  'gallery.layout.grid': { box: { background: [fill(PHOTO, '0 0', '14px 11px'), fill(PHOTO, '16px 0', '14px 11px'), fill(PHOTO, '0 13px', '14px 11px'), fill(PHOTO, '16px 13px', '14px 11px')].join(',') } },
  'gallery.layout.collage': { box: { background: [fill(PHOTO, '0 0', '18px 14px'), fill(PHOTO, '20px 0', '10px 8px'), fill(PHOTO, '20px 10px', '10px 14px'), fill(PHOTO, '0 16px', '18px 8px')].join(',') } },
  'gallery.layout.filmstrip': { box: { background: [fill(PHOTO, '1px 4px', '8px 16px'), fill(PHOTO, '11px 4px', '8px 16px'), fill(PHOTO, '21px 4px', '8px 16px'), 'var(--book-linen-charcoal)'].join(',') } },
  'stops.layout.list': { box: { background: [`radial-gradient(circle at 3px 4px,${GREEN} 1.8px,transparent 2.4px) 0 0/8px 8px repeat-y`, `repeating-linear-gradient(transparent 0 3px,${RULE} 3px 4px,transparent 4px 8px) 8px 0/22px 100% no-repeat`].join(',') } },
  'stops.layout.timeline': { box: { background: [fill(GREEN, '3px 0', '1.5px 100%'), `radial-gradient(circle at 3.75px 4px,${GREEN} 2.4px,transparent 3px) 0 0/8px 12px repeat-y`, `repeating-linear-gradient(transparent 0 3px,${RULE} 3px 4px,transparent 4px 12px) 10px 0/20px 100% no-repeat`].join(',') } },
  'stats.style.ledger': { box: { background: [`repeating-linear-gradient(transparent 0 5px,${RULE} 5px 6px)`, fill(RULE, '14px 0', '1px 100%')].join(','), boxShadow: RING } },
  'stats.style.editorial': { box: { background: [fill(MUTED, '2px 3px', '12px 9px'), fill(RULE, '2px 15px', '26px 1px'), fill(RULE, '2px 19px', '18px 1px')].join(',') } },
  'quote.style.serif': { text: '“', box: { color: MUTED, fontFamily: 'var(--font-serif, Georgia, serif)', fontSize: 30, lineHeight: '34px', textAlign: 'center' } },
  'quote.style.minimal': { box: { background: [fill(BRASS, '2px 2px', '2px 20px'), `repeating-linear-gradient(transparent 0 5px,${RULE} 5px 6px) 8px 4px/20px 16px no-repeat`].join(',') } },
  'quote.style.ribbon': { box: { background: [fill('var(--book-ribbon)', '0 6px', '100% 12px'), fill(PAPER, '4px 11px', '22px 2px')].join(',') } },
  'ticket.mode.train': { icon: Train },
  'ticket.mode.flight': { icon: Plane },
  'ticket.mode.ferry': { icon: Ship },
  'ticket.mode.bus': { icon: Bus },
  'ticket.mode.drive': { icon: Car },
  'location-pin.style.badge': { box: { width: 16, height: 16, margin: 'auto', borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)', background: GREEN } },
  'location-pin.style.ledger': { box: { background: [fill(GREEN, '2px 3px', '4px 18px'), `repeating-linear-gradient(transparent 0 5px,${RULE} 5px 6px) 9px 3px/20px 18px no-repeat`].join(','), boxShadow: RING } },
  'location-pin.style.stamp': { box: { width: 24, borderRadius: '50%', border: `2px dashed ${GREEN}` } },
  'divider.style.ribbon': { box: { background: fill('var(--book-ribbon)', '0 10px', '100% 4px') } },
  'divider.style.compass': { icon: Compass },
  'divider.style.minimal': { box: { background: fill(MUTED, '0 11px', '100% 1px') } },
  'divider.style.botanical': { icon: Leaf },
  'photo-strip.stripStyle.classic': { box: { width: 14, background: [fill(PHOTO, '2px 2px', '10px 6px'), fill(PHOTO, '2px 9px', '10px 6px'), fill(PHOTO, '2px 16px', '10px 6px'), 'var(--book-print)'].join(','), boxShadow: RING } },
  'photo-strip.stripStyle.warm': { box: { width: 14, background: [fill(PHOTO, '2px 2px', '10px 6px'), fill(PHOTO, '2px 9px', '10px 6px'), fill(PHOTO, '2px 16px', '10px 6px'), 'var(--book-kraft)'].join(','), boxShadow: RING } },
  'photo-strip.stripStyle.dark': { box: { width: 14, background: [fill(PHOTO, '2px 2px', '10px 6px'), fill(PHOTO, '2px 9px', '10px 6px'), fill(PHOTO, '2px 16px', '10px 6px'), 'var(--book-linen-charcoal)'].join(',') } },
};

const stampPreview = (stampStyle: StampDesignId): ReactNode => (
  <StampStyleSvg countryCode="WM" countryName="" dateLabel="" stampStyle={stampStyle} inkColor={ARCHIVAL_INK_PALETTE[0].id} isDarkPaper={false} />
);

const STAMP_STYLES: readonly StampDesignId[] = ['round', 'rectangle', 'oval', 'diamond', 'wax-seal'];
const SVG_PREVIEWS: Record<string, ReactNode> = Object.fromEntries(STAMP_STYLES.map((id) => [`stamp.stampStyle.${id}`, stampPreview(id)]));

const frameOf = (children?: ReactNode) => (
  <span className="relative grid place-items-center" style={{ width: TRAY.option.previewW, height: TRAY.option.previewH }}>
    {children}
  </span>
);

export interface StylePreviewProps {
  type: JournalElementType;
  field: string;
  choice: string;
}

export function hasStylePreview({ type, field, choice }: StylePreviewProps): boolean {
  const key = `${type}.${field}.${choice}`;
  return key in DRAWINGS || key in SVG_PREVIEWS;
}

/** The small picture of a style choice, or null when the registry has none (the tile then shows the type icon). */
export function StylePreview(props: StylePreviewProps): ReactNode {
  const key = `${props.type}.${props.field}.${props.choice}`;
  if (key in SVG_PREVIEWS) return frameOf(SVG_PREVIEWS[key]);
  const drawing = DRAWINGS[key];
  if (!drawing) return null;
  const Icon = drawing.icon;
  return frameOf(
    Icon ? (
      <Icon aria-hidden="true" width={22} height={22} strokeWidth={1.6} color={MUTED} />
    ) : (
      <span aria-hidden="true" className="relative block" style={{ width: TRAY.option.previewW, height: TRAY.option.previewH, ...drawing.box }}>
        {drawing.text}
        {drawing.inner && <i className="block" style={drawing.inner} />}
      </span>
    )
  );
}
