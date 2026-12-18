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

/** Note body type in stage units (see `STAGE_UNIT_PX`); the font scale multiplies the base. */
export const NOTE_TYPE = { baseFontUnits: 2.6, lineHeight: 1.65 } as const;
