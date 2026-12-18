import type { JournalBookDocument } from '../domain/bookDocument';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { SYNC_CONFIG } from '../config/sync';
import {
  createHistoryStack,
  pushHistoryState,
  redoHistoryState,
  undoHistoryState,
  type HistoryStack,
} from './historyStack';

export const BOOK_HISTORY_KEY = 'book';

/** Only the documents an edit touched; `book` is present when the book document was among them. */
export interface HistoryEntry {
  label: string;
  chapters: Record<string, JournalDocumentV2>;
  book?: JournalBookDocument;
}

export interface HistoryHost {
  chapterDocs(): ReadonlyMap<string, JournalDocumentV2>;
  bookDoc(): JournalBookDocument;
  restore(entry: HistoryEntry): void;
}

/** One undo stack per reading session. It covers chapters and the book (cover, contents) alike. */
export class BookHistory {
  private stack: HistoryStack<HistoryEntry> = createHistoryStack(SYNC_CONFIG.historyMaxDepth);
  private baselineChapters = new Map<string, JournalDocumentV2>();
  private baselineBook: JournalBookDocument | null = null;

  constructor(
    private readonly host: HistoryHost,
    private readonly onChange: () => void
  ) {}

  get canUndo(): boolean {
    return this.stack.past.length > 0;
  }

  get canRedo(): boolean {
    return this.stack.future.length > 0;
  }

  get depth(): number {
    return this.stack.past.length;
  }

  /** Puts the book back as it was at `depth`, leaving no undo step for what happened since. */
  rewind = (depth: number, doc: JournalBookDocument): void => {
    if (this.stack.past.length > depth) this.stack = { ...this.stack, past: this.stack.past.slice(0, depth) };
    this.host.restore({ label: 'rewind', chapters: {}, book: doc });
    this.baselineBook = doc;
    this.onChange();
  };

  /** Marks `doc` as the state the next commit compares against. Entries that touch it are dropped when `drop`. */
  rebase(key: string, doc: JournalDocumentV2 | JournalBookDocument, drop = false): void {
    if (key === BOOK_HISTORY_KEY) this.baselineBook = doc as JournalBookDocument;
    else this.baselineChapters.set(key, doc as JournalDocumentV2);
    if (drop) this.forget(key);
  }

  commit = (label: string): void => {
    const chapters: Record<string, JournalDocumentV2> = {};
    for (const [id, doc] of this.host.chapterDocs()) {
      const before = this.baselineChapters.get(id);
      if (before !== undefined && before !== doc) chapters[id] = before;
      this.baselineChapters.set(id, doc);
    }
    const book = this.host.bookDoc();
    const bookBefore = this.baselineBook !== null && this.baselineBook !== book ? this.baselineBook : undefined;
    this.baselineBook = book;

    if (Object.keys(chapters).length === 0 && !bookBefore) return;
    this.stack = pushHistoryState(this.stack, { label, chapters, ...(bookBefore ? { book: bookBefore } : {}) });
    this.onChange();
  };

  undo = (): void => {
    this.commit('pending');
    const top = this.stack.past[this.stack.past.length - 1];
    if (!top) return;
    const result = undoHistoryState(this.stack, this.capture(top));
    if (!result) return;
    this.stack = result.stack;
    this.apply(result.value);
  };

  redo = (): void => {
    this.commit('pending');
    const next = this.stack.future[0];
    if (!next) return;
    const result = redoHistoryState(this.stack, this.capture(next));
    if (!result) return;
    this.stack = result.stack;
    this.apply(result.value);
  };

  private capture(like: HistoryEntry): HistoryEntry {
    const docs = this.host.chapterDocs();
    const chapters: Record<string, JournalDocumentV2> = {};
    for (const id of Object.keys(like.chapters)) {
      const doc = docs.get(id);
      if (doc) chapters[id] = doc;
    }
    return { label: like.label, chapters, ...(like.book ? { book: this.host.bookDoc() } : {}) };
  }

  private apply(entry: HistoryEntry): void {
    const docs = this.host.chapterDocs();
    const present: HistoryEntry = {
      ...entry,
      chapters: Object.fromEntries(Object.entries(entry.chapters).filter(([id]) => docs.has(id))),
    };
    this.host.restore(present);
    for (const id of Object.keys(present.chapters)) this.baselineChapters.set(id, present.chapters[id]);
    if (present.book) this.baselineBook = present.book;
    this.onChange();
  }

  private forget(key: string): void {
    const touches = (e: HistoryEntry) => (key === BOOK_HISTORY_KEY ? !!e.book : key in e.chapters);
    this.stack = {
      ...this.stack,
      past: this.stack.past.filter((e) => !touches(e)),
      future: this.stack.future.filter((e) => !touches(e)),
    };
    this.onChange();
  }
}
