import type { JournalTripDto } from '@/lib/types';
import type { JournalElement, JournalElementType, StampElement } from '../domain/chapterTypes';
import { isStampLocked } from '../domain/stampCountries';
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
  /** A chip shows its label in this font. */
  fontFamily?: string;
}

/** What a group may depend on beyond the element itself. */
export interface OptionContext {
  trip?: JournalTripDto;
}

/** One style control of an element type: the element field it writes and the choices that already exist in config. */
export interface OptionGroup {
  field: string;
  titleKey: string;
  choices: readonly OptionChoice[];
  fallback(el: JournalElement): string;
  applies?(el: JournalElement, ctx: OptionContext): boolean;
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
const fonts = NOTE_FONT_FAMILIES.map((font) => ({ id: font.id, labelKey: font.labelKey, fontFamily: font.cssFontFamily }));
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
  stamp: [group('stampStyle', 'book.design.group.style', STAMP_DESIGNS), group('inkColor', 'book.design.group.ink', inks, { applies: (el, { trip }) => !(trip && isStampLocked(el as StampElement, trip)) })],
  note: [
    group('variant', 'book.design.group.design', NOTE_DESIGNS),
    group('stickyColor', 'book.design.group.paper', tints, {
      fallback: (el) => resolveNoteDesign((el as { variant?: string }).variant).defaultTint,
      applies: (el) => resolveNoteDesign((el as { variant?: string }).variant).usesPaperTint,
    }),
    group('fontFamily', 'book.design.group.font', fonts),
  ],
  checklist: [group('tint', 'book.design.group.paper', tints)],
};

export type OptionPresentation = 'swatch' | 'tile' | 'chip';

/** Groups that pick a look rather than a value get picture tiles. */
const TILE_FIELDS: ReadonlySet<string> = new Set(['style', 'variant', 'frame', 'layout', 'mode', 'stampStyle', 'stripStyle']);

export function presentationOf(g: OptionGroup): OptionPresentation {
  if (g.choices.some((c) => c.swatch)) return 'swatch';
  return TILE_FIELDS.has(g.field) ? 'tile' : 'chip';
}

export function optionGroups(el: JournalElement, ctx: OptionContext = {}): readonly OptionGroup[] {
  return (ITEM_OPTIONS[el.type] ?? []).filter((g) => g.applies?.(el, ctx) ?? true);
}

export function currentChoice(el: JournalElement, g: OptionGroup): string {
  const value = (el as unknown as Record<string, unknown>)[g.field];
  return typeof value === 'string' ? value : g.fallback(el);
}

export function withChoice(el: JournalElement, field: string, id: string): JournalElement {
  return { ...el, [field]: id } as JournalElement;
}
