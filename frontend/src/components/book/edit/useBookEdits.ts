import { useEffect, useMemo, useRef } from 'react';
import { TEXT_EDIT } from '../config/frontMatter';
import type { JournalBookDocument } from '../domain/bookDocument';
import { withMarker, withRibbon, withMarkerPatch, withMarkerRaised, withMarkerText, withMarkerTitle, withoutMarker, withBookplateDesign, withBookplateName, withBookplateNote, withChapterEntry, withChapterTab, withContentsLook, withContentsText, withCover, withCoverText } from '../domain/bookEdits';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { photoImage } from '../domain/photoImage';
import type { BookEdits } from '../state/editingApi';
import type { UseBookResult } from '../state/useBook';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { PhotoFitRequest } from './usePhotoPicker';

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
