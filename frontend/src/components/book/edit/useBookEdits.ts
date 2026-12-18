import { useEffect, useMemo, useRef } from 'react';
import { TEXT_EDIT } from '../config/frontMatter';
import type { JournalBookCover, JournalBookDocument } from '../domain/bookDocument';
import { withBookplateName, withChapterEntry, withContentsText, withCover, withCoverText } from '../domain/bookEdits';
import type { UseBookResult } from '../state/useBook';

export interface BookEdits {
  cover: {
    setTitle(text: string): void;
    setNameLine(text: string): void;
    /** A pick from the material samples: one undo step. */
    set(patch: Partial<JournalBookCover>): void;
  };
  bookplate: {
    setName(text: string): void;
    follow(): void;
  };
  contents: {
    setHeading(text: string): void;
    setDedication(text: string): void;
    renameChapter(tripId: string, text: string): void;
    setHidden(tripId: string, hidden: boolean): void;
  };
  /** The field being typed in lost focus: its keystrokes close as one undo step. */
  settle(): void;
}

/** Every cover, bookplate and contents change goes through the book document, so it is saved with it and undone with it. */
export function useBookEdits({ book, history }: Pick<UseBookResult, 'book' | 'history'>): BookEdits {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ book, history });
  live.current = { book, history };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return useMemo<BookEdits>(() => {
    const settle = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      live.current.history.commit('text');
    };
    const apply = (label: string, fn: (doc: JournalBookDocument) => JournalBookDocument) => {
      settle();
      live.current.history.commit('pending');
      live.current.book.update(fn);
      live.current.history.commit(label);
    };
    /** Keystrokes of one field run together until a pause. */
    const type = (fn: (doc: JournalBookDocument) => JournalBookDocument) => {
      if (timer.current) clearTimeout(timer.current);
      else live.current.history.commit('pending');
      live.current.book.update(fn);
      timer.current = setTimeout(settle, TEXT_EDIT.commitMs);
    };
    return {
      cover: {
        setTitle: (text) => type((doc) => withCoverText(doc, 'title', text)),
        setNameLine: (text) => type((doc) => withCoverText(doc, 'nameLine', text)),
        set: (patch) => apply('cover', (doc) => withCover(doc, patch)),
      },
      bookplate: {
        setName: (text) => type((doc) => withBookplateName(doc, text)),
        follow: () => apply('bookplate', (doc) => withBookplateName(doc, '')),
      },
      contents: {
        setHeading: (text) => type((doc) => withContentsText(doc, 'heading', text)),
        setDedication: (text) => type((doc) => withContentsText(doc, 'dedication', text)),
        renameChapter: (tripId, text) => type((doc) => withChapterEntry(doc, tripId, { title: text })),
        setHidden: (tripId, hidden) => apply('contents', (doc) => withChapterEntry(doc, tripId, { hidden })),
      },
      settle,
    };
  }, []);
}
