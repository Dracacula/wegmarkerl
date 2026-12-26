import type { HTMLAttributes, Ref } from 'react';
import type { NotePaperTintId } from './palettes';

export type NoteDesignId =
  | 'lined'
  | 'unlined'
  | 'sticky'
  | 'grid'
  | 'index-card'
  | 'torn-paper';

export interface NoteDesignSpec {
  readonly id: NoteDesignId;
  readonly labelKey: string;
  readonly defaultShowHeading: boolean;
  readonly usesPaperTint: boolean;
  readonly defaultTint: NotePaperTintId;
  readonly hasRuledLines: boolean;
  readonly hasDotGrid: boolean;
  readonly hasIndexHeaderRule: boolean;
  readonly hasTornEdge: boolean;
  readonly defaultWidthPct: number;
  readonly defaultHeightPct: number;
}

export const NOTE_DESIGNS: readonly NoteDesignSpec[] = [
  {
    id: 'lined',
    labelKey: 'book.elements.noteStyle.lined',
    defaultShowHeading: true,
    usesPaperTint: false,
    defaultTint: 'cream',
    hasRuledLines: true,
    hasDotGrid: false,
    hasIndexHeaderRule: false,
    hasTornEdge: false,
    defaultWidthPct: 84,
    defaultHeightPct: 22,
  },
  {
    id: 'unlined',
    labelKey: 'book.elements.noteStyle.unlined',
    defaultShowHeading: false,
    usesPaperTint: false,
    defaultTint: 'cream',
    hasRuledLines: false,
    hasDotGrid: false,
    hasIndexHeaderRule: false,
    hasTornEdge: false,
    defaultWidthPct: 68,
    defaultHeightPct: 20,
  },
  {
    id: 'sticky',
    labelKey: 'book.elements.noteStyle.sticky',
    defaultShowHeading: false,
    usesPaperTint: true,
    defaultTint: 'yellow',
    hasRuledLines: false,
    hasDotGrid: false,
    hasIndexHeaderRule: false,
    hasTornEdge: false,
    defaultWidthPct: 38,
    defaultHeightPct: 22,
  },
  {
    id: 'grid',
    labelKey: 'book.elements.noteStyle.grid',
    defaultShowHeading: false,
    usesPaperTint: true,
    defaultTint: 'cream',
    hasRuledLines: false,
    hasDotGrid: true,
    hasIndexHeaderRule: false,
    hasTornEdge: false,
    defaultWidthPct: 46,
    defaultHeightPct: 24,
  },
  {
    id: 'index-card',
    labelKey: 'book.elements.noteStyle.indexCard',
    defaultShowHeading: true,
    usesPaperTint: true,
    defaultTint: 'cream',
    hasRuledLines: true,
    hasDotGrid: false,
    hasIndexHeaderRule: true,
    hasTornEdge: false,
    defaultWidthPct: 54,
    defaultHeightPct: 24,
  },
  {
    id: 'torn-paper',
    labelKey: 'book.elements.noteStyle.tornPaper',
    defaultShowHeading: false,
    usesPaperTint: true,
    defaultTint: 'kraft',
    hasRuledLines: false,
    hasDotGrid: false,
    hasIndexHeaderRule: false,
    hasTornEdge: true,
    defaultWidthPct: 44,
    defaultHeightPct: 22,
  },
] as const;

export const NOTE_DESIGN_IDS = NOTE_DESIGNS.map((design) => design.id);

export function resolveNoteDesign(designId: string | undefined): NoteDesignSpec {
  if (designId === 'lined-untitled') {
    return NOTE_DESIGNS[0];
  }
  return NOTE_DESIGNS.find((item) => item.id === designId) ?? NOTE_DESIGNS[0];
}

export const NOTE_TYPE = { baseFontUnits: 2.6, lineHeight: 1.65 } as const;

/** The scrolling text of a note in the viewer. */
export type NoteBodyProps = HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement>; 'data-note-scroll'?: string };

/** A cut-off note opened in the viewer: one size for every note, read at arm's length. */
export const NOTE_READING = {
  fontSize: 17,
  lineHeight: 28,
  padding: '22px clamp(20px, 6vw, 28px) 24px',
  stickyUnit: 2.5,
  width: 'w-[calc(100vw-16px)] sm:w-[min(80vw,28rem)]',
  height: 'max-h-[calc(100dvh-8.5rem)] [@media(orientation:landscape)_and_(max-height:500px)]:max-h-[calc(100dvh-16px)]',
} as const;

export const NOTE_CUT = {
  trigger:
    'absolute inset-0 cursor-pointer rounded-[4px] border-0 bg-transparent p-0 hover:outline-1 hover:outline-offset-[3px] hover:outline-[var(--book-brass)]',
  triggerUnder:
    'data-[ring=hover]:outline-1 data-[ring=hover]:outline-offset-[3px] data-[ring=hover]:outline-[var(--book-brass)] data-[ring=focus]:outline-2 data-[ring=focus]:outline-offset-2 data-[ring=focus]:outline-[var(--book-focus)]',
  tag: 'absolute -bottom-3.5 right-2 z-10 h-5 cursor-default whitespace-nowrap rounded-full bg-[var(--book-brass)] px-2 text-[11px] font-semibold leading-5 text-[var(--book-on-brass)]',
} as const;
