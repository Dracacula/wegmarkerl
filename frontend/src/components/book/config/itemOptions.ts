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
import { STICKY_DESIGNS } from './stickyDesigns';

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
  /** An on/off field: its choices are `off` and `on`, and the element stores a boolean. */
  toggle?: boolean;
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

const noteDesignOf = (el: JournalElement) => resolveNoteDesign((el as { variant?: string }).variant);
const SWITCH_CHOICES: readonly OptionChoice[] = ['off', 'on'].map((id) => ({ id, labelKey: `book.design.switch.${id}` }));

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
    group('stickyDesign', 'book.design.group.stickyDesign', STICKY_DESIGNS, {
      applies: (el) => noteDesignOf(el).id === 'sticky',
    }),
    group('stickyColor', 'book.design.group.paper', tints, {
      fallback: (el) => noteDesignOf(el).defaultTint,
      applies: (el) => noteDesignOf(el).usesPaperTint,
    }),
    group('showHeading', 'book.design.group.header', SWITCH_CHOICES, {
      toggle: true,
      fallback: (el) => (noteDesignOf(el).defaultShowHeading ? 'on' : 'off'),
    }),
    group('fontFamily', 'book.design.group.font', fonts),
  ],
  checklist: [group('tint', 'book.design.group.paper', tints)],
};

export type OptionPresentation = 'swatch' | 'tile' | 'chip' | 'switch';

/** Groups that pick a look rather than a value get picture tiles. */
const TILE_FIELDS: ReadonlySet<string> = new Set(['style', 'variant', 'frame', 'layout', 'mode', 'stampStyle', 'stripStyle', 'stickyDesign']);

export function presentationOf(g: OptionGroup): OptionPresentation {
  if (g.toggle) return 'switch';
  if (g.choices.some((c) => c.swatch)) return 'swatch';
  return TILE_FIELDS.has(g.field) ? 'tile' : 'chip';
}

export function optionGroups(el: JournalElement, ctx: OptionContext = {}): readonly OptionGroup[] {
  return (ITEM_OPTIONS[el.type] ?? []).filter((g) => g.applies?.(el, ctx) ?? true);
}

export function currentChoice(el: JournalElement, g: OptionGroup): string {
  const value = (el as unknown as Record<string, unknown>)[g.field];
  if (g.toggle && typeof value === 'boolean') return value ? 'on' : 'off';
  return typeof value === 'string' ? value : g.fallback(el);
}

export function withChoice(el: JournalElement, field: string, id: string): JournalElement {
  const toggle = ITEM_OPTIONS[el.type]?.some((g) => g.field === field && g.toggle);
  return { ...el, [field]: toggle ? id === 'on' : id } as JournalElement;
}
