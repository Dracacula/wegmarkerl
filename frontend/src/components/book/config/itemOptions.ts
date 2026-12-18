import type { JournalElement, JournalElementType } from '../domain/chapterTypes';
import {
  DIVIDER_STYLE_OPTIONS,
  GALLERY_LAYOUT_OPTIONS,
  LOCATION_PIN_STYLE_OPTIONS,
  MAP_STYLE_OPTIONS,
  PHOTO_FRAME_OPTIONS,
  PHOTO_STRIP_STYLE_OPTIONS,
  QUOTE_STYLE_OPTIONS,
  STATS_STYLE_OPTIONS,
  STOPS_LAYOUT_OPTIONS,
  TICKET_MODE_OPTIONS,
} from './elementStyles';
import { NOTE_DESIGNS, resolveNoteDesign } from './noteDesigns';
import { ARCHIVAL_INK_PALETTE, NOTE_FONT_FAMILIES, NOTE_PAPER_TINTS } from './palettes';
import { STAMP_DESIGNS } from './stampDesigns';

export interface OptionChoice {
  id: string;
  labelKey: string;
  swatch?: string;
}

/** One style control of an element type: the element field it writes and the choices that already exist in config. */
export interface OptionGroup {
  field: string;
  titleKey: string;
  choices: readonly OptionChoice[];
  fallback(el: JournalElement): string;
  applies?(el: JournalElement): boolean;
}

const first = (choices: readonly OptionChoice[]) => () => choices[0].id;
const group = (field: string, titleKey: string, choices: readonly OptionChoice[], extra: Partial<OptionGroup> = {}): OptionGroup => ({
  field,
  titleKey,
  choices,
  fallback: first(choices),
  ...extra,
});

const style = (choices: readonly OptionChoice[]) => group('style', 'book.design.group.style', choices);
const inks = ARCHIVAL_INK_PALETTE.map((ink) => ({ id: ink.id, labelKey: ink.labelKey, swatch: ink.swatchHex }));
const tints = NOTE_PAPER_TINTS.map((tint) => ({ id: tint.id, labelKey: tint.labelKey, swatch: tint.bgHex }));

export const ITEM_OPTIONS: Partial<Record<JournalElementType, readonly OptionGroup[]>> = {
  map: [style(MAP_STYLE_OPTIONS)],
  photo: [group('frame', 'book.design.group.frame', PHOTO_FRAME_OPTIONS)],
  gallery: [group('layout', 'book.design.group.layout', GALLERY_LAYOUT_OPTIONS)],
  stops: [group('layout', 'book.design.group.layout', STOPS_LAYOUT_OPTIONS)],
  stats: [style(STATS_STYLE_OPTIONS)],
  quote: [style(QUOTE_STYLE_OPTIONS)],
  ticket: [group('mode', 'book.design.group.mode', TICKET_MODE_OPTIONS)],
  'location-pin': [style(LOCATION_PIN_STYLE_OPTIONS)],
  divider: [style(DIVIDER_STYLE_OPTIONS), group('inkColor', 'book.design.group.ink', inks)],
  'photo-strip': [group('stripStyle', 'book.design.group.style', PHOTO_STRIP_STYLE_OPTIONS)],
  stamp: [group('stampStyle', 'book.design.group.style', STAMP_DESIGNS), group('inkColor', 'book.design.group.ink', inks)],
  note: [
    group('variant', 'book.design.group.design', NOTE_DESIGNS),
    group('stickyColor', 'book.design.group.paper', tints, {
      fallback: (el) => resolveNoteDesign((el as { variant?: string }).variant).defaultTint,
      applies: (el) => resolveNoteDesign((el as { variant?: string }).variant).usesPaperTint,
    }),
    group('fontFamily', 'book.design.group.font', NOTE_FONT_FAMILIES),
  ],
  checklist: [group('tint', 'book.design.group.paper', tints)],
};

export function optionGroups(el: JournalElement): readonly OptionGroup[] {
  return (ITEM_OPTIONS[el.type] ?? []).filter((g) => g.applies?.(el) ?? true);
}

export function currentChoice(el: JournalElement, g: OptionGroup): string {
  const value = (el as unknown as Record<string, unknown>)[g.field];
  return typeof value === 'string' ? value : g.fallback(el);
}

export function withChoice(el: JournalElement, field: string, id: string): JournalElement {
  return { ...el, [field]: id } as JournalElement;
}
