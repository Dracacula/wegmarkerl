import { EX_LIBRIS_STYLE, LIBRARY_CARD_STYLE, LUGGAGE_TAG_STYLE } from '../../config/bookplateDesigns';
import { ExLibrisDesign } from './ExLibrisDesign';
import { LibraryCardDesign } from './LibraryCardDesign';
import { LuggageTagDesign } from './LuggageTagDesign';
import type { BookplateDesign } from './types';

export const BOOKPLATE_DESIGNS: Readonly<Record<string, BookplateDesign>> = {
  'ex-libris': { Render: ExLibrisDesign, box: EX_LIBRIS_STYLE.box },
  'luggage-tag': { Render: LuggageTagDesign, box: LUGGAGE_TAG_STYLE.box },
  'library-card': { Render: LibraryCardDesign, box: LIBRARY_CARD_STYLE.box },
};

export const bookplateDesignOf = (id: string): BookplateDesign => BOOKPLATE_DESIGNS[id] ?? BOOKPLATE_DESIGNS['ex-libris'];

export const bookplateDesignIdOf = (id: string): string => (id in BOOKPLATE_DESIGNS ? id : 'ex-libris');
