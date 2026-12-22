import { useLayoutEffect } from 'react';
import type { JournalBookCover } from '../domain/bookDocument';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';

/** The accents inside the book take the metal of its cover (`theme/book-foils.css`). Set on the document, since dialogs and menus lie outside the book. */
export function useBookFoil({ foil, linen }: Pick<JournalBookCover, 'foil' | 'linen'>) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.bookFoil = foil;
    root.style.setProperty('--book-cloth', CHAPTER_COLOUR_TOKENS[linen]);
    return () => {
      delete root.dataset.bookFoil;
      root.style.removeProperty('--book-cloth');
    };
  }, [foil, linen]);
}
