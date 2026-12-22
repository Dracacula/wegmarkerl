import { useEffect, useMemo, useRef } from 'react';
import { TEXT_EDIT } from '../config/frontMatter';
import type { JournalMarker } from '../domain/bookMarkers';
import type { JournalBookContents, JournalBookCover, JournalBookDocument, JournalBookRibbon } from '../domain/bookDocument';
import { withMarker, withRibbon, withMarkerPatch, withMarkerRaised, withMarkerText, withMarkerTitle, withoutMarker, withBookplateDesign, withBookplateName, withBookplateNote, withChapterEntry, withChapterTab, withContentsLook, withContentsText, withCover, withCoverText } from '../domain/bookEdits';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { photoImage } from '../domain/photoImage';
import type { UseBookResult } from '../state/useBook';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { PhotoFitRequest } from './usePhotoPicker';

export interface BookEdits {
  cover: {
    setTitle(text: string): void;
    setNameLine(text: string): void;
    /** A pick from the cover toolbox: one undo step. */
    set(patch: Partial<JournalBookCover>): void;
    /** Asks which photo, from any of the user's trips, and puts it in the cover window. */
    pickPhoto(): void;
    /** Moves and zooms the photo in the cover window. */
    fitPhoto(): void;
  };
  bookplate: {
    setName(text: string): void;
    setNote(text: string): void;
    /** A pick from the bookplate toolbox: one undo step. */
    setDesign(design: string): void;
    follow(): void;
  };
  contents: {
    setHeading(text: string): void;
    setDedication(text: string): void;
    renameChapter(tripId: string, text: string): void;
    setHidden(tripId: string, hidden: boolean): void;
    /** A pick from the contents toolbox: one undo step. */
    setLook(patch: { design?: string; days?: JournalBookContents['days'] }): void;
    /** A pick from the chapter tab toolbox: one undo step. */
    setChapterTab(tripId: string, patch: { colour?: string; divider?: string }): void;
  };
  markers: {
    /** Live change while a marker is dragged: no undo step until `commit`. */
    patch(id: string, patch: Partial<JournalMarker>): void;
    /** Closes what `patch` changed as one undo step. */
    commit(label: string): void;
    remove(id: string): void;
    /** A new marker: one undo step. */
    add(marker: JournalMarker): void;
    /** A pick from a marker's toolbox tab: one undo step. */
    set(id: string, patch: Partial<JournalMarker>): void;
    /** A sticky's or tab's text: keystrokes run together until `settle`. */
    setText(id: string, text: string): void;
    setTitle(id: string, title: string): void;
    /** Draws a sticky over the others; part of the step that moves it. */
    raise(id: string): void;
  };
  ribbon: {
    /** Where a drag let it go, or a picked colour: one undo step. */
    set(patch: JournalBookRibbon): void;
    /** Arrow presses run together until `settle`. */
    nudge(x: number): void;
  };
  /** The field being typed in lost focus: its keystrokes close as one undo step. */
  settle(): void;
  /** A field got focus: Escape can bring the book back to this point. */
  begin(): void;
  /** Escape: everything typed since `begin` is undone and leaves no undo step; false when it could not be (the history moved meanwhile). */
  cancel(): boolean;
  /** Handlers every typed field shares. */
  field: { onBegin(): void; onCancel(): boolean; onCommit(): void };
}

/** Every cover, bookplate and contents change goes through the book document, so it is saved with it and undone with it. */
interface Options extends Pick<UseBookResult, 'book' | 'history'> {
  pickPhoto(request: PhotoPickRequest): void;
  fitPhoto(request: PhotoFitRequest): void;
  /** The name the cover shows while none is written on it. */
  displayName: string;
}

export function useBookEdits({ book, history, pickPhoto, fitPhoto, displayName }: Options): BookEdits {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ book, history, pickPhoto, fitPhoto, displayName });
  live.current = { book, history, pickPhoto, fitPhoto, displayName };
  const mark = useRef<{ doc: JournalBookDocument; depth: number } | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return useMemo<BookEdits>(() => {
    const coverSubject = () => ({ book: live.current.book.doc, displayName: live.current.displayName });
    const settle = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      live.current.history.commit('text');
    };
    const begin = () => {
      settle();
      live.current.history.commit('pending');
      mark.current = { doc: live.current.book.getDoc(), depth: live.current.history.depth };
    };
    /** False when the history moved under the field (a toolbar undo): nothing is rewound, the field shows the book as it is. */
    const cancel = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const start = mark.current;
      mark.current = null;
      if (!start || live.current.history.depth < start.depth) return false;
      live.current.history.rewind(start.depth, start.doc);
      return true;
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
        pickPhoto: () =>
          live.current.pickPhoto({
            tripId: BOOK_SCOPE_ID,
            into: { cover: coverSubject() },
            onPick: (photoAttachmentId, placed) => apply('cover', (doc) => withCover(doc, { front: 'photo', photoAttachmentId, photoFit: placed?.fit })),
          }),
        fitPhoto: () => {
          const { photoAttachmentId: id, photoFit: fit } = live.current.book.doc.cover;
          if (!id) return;
          live.current.fitPhoto({
            subject: { items: [{ id, src: photoImage(id, '', 'page').preview, label: '', fit }], index: 0, cover: coverSubject() },
            onDone: ({ fits }) => apply('cover', (doc) => withCover(doc, { front: 'photo', photoFit: fits[id] })),
          });
        },
      },
      bookplate: {
        setName: (text) => type((doc) => withBookplateName(doc, text)),
        setNote: (text) => type((doc) => withBookplateNote(doc, text)),
        setDesign: (design) => apply('bookplate', (doc) => withBookplateDesign(doc, design)),
        follow: () => apply('bookplate', (doc) => withBookplateName(doc, '')),
      },
      contents: {
        setHeading: (text) => type((doc) => withContentsText(doc, 'heading', text)),
        setDedication: (text) => type((doc) => withContentsText(doc, 'dedication', text)),
        renameChapter: (tripId, text) => type((doc) => withChapterEntry(doc, tripId, { title: text })),
        setHidden: (tripId, hidden) => apply('contents', (doc) => withChapterEntry(doc, tripId, { hidden })),
        setLook: (patch) => apply('contents', (doc) => withContentsLook(doc, patch)),
        setChapterTab: (tripId, patch) => apply('chapter-tab', (doc) => withChapterTab(doc, tripId, patch)),
      },
      markers: {
        patch: (id, patch) => live.current.book.update((doc) => withMarkerPatch(doc, id, patch)),
        commit: (label) => live.current.history.commit(label),
        remove: (id) => apply('marker-delete', (doc) => withoutMarker(doc, id)),
        add: (marker) => apply('marker-add', (doc) => withMarker(doc, marker)),
        set: (id, patch) => apply('marker', (doc) => withMarkerPatch(doc, id, patch)),
        setText: (id, text) => type((doc) => withMarkerText(doc, id, text)),
        setTitle: (id, title) => type((doc) => withMarkerTitle(doc, id, title)),
        raise: (id) => live.current.book.update((doc) => withMarkerRaised(doc, id)),
      },
      ribbon: {
        set: (patch) => apply('ribbon', (doc) => withRibbon(doc, patch)),
        nudge: (x) => type((doc) => withRibbon(doc, { x })),
      },
      settle,
      begin,
      cancel,
      field: { onBegin: begin, onCancel: cancel, onCommit: settle },
    };
  }, []);
}
