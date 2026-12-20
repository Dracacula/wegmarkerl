import type { JournalElementType } from '../domain/chapterTypes';

/** Token triple of one element colour: tab, top rule and selected rings use `accent`, the tab fill `soft`, its text `ink`. */
export interface ElementTint {
  accent: string;
  soft: string;
  ink: string;
}

const tint = (name: 'brass' | 'green' | 'navy'): ElementTint => ({ accent: `var(--book-${name})`, soft: `var(--book-${name}-soft)`, ink: `var(--book-${name}-ink)` });

const BRASS = tint('brass');
const GREEN = tint('green');
const NAVY = tint('navy');

/** Elements that come from the trip are green, the stamp is navy, what the traveller adds is brass. */
export const ELEMENT_TINTS: Record<JournalElementType, ElementTint> = {
  map: GREEN,
  stops: GREEN,
  stats: GREEN,
  weather: GREEN,
  'location-pin': GREEN,
  stamp: NAVY,
  photo: BRASS,
  gallery: BRASS,
  'photo-strip': BRASS,
  note: BRASS,
  quote: BRASS,
  checklist: BRASS,
  ticket: BRASS,
  divider: BRASS,
  sticker: BRASS,
};

/** The cover's toolbox tabs and rule: the book's own green. */
export const COVER_TINT: ElementTint = GREEN;
