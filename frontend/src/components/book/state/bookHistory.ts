import type { JournalBookDocument } from '../domain/bookDocument';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { combineChapters, reuseUnchanged } from '../domain/combineChapters';
import { SYNC_CONFIG } from '../config/sync';
import type { News } from './revisionedDocumentController';
import {
  createHistoryStack,
  pushHistoryState,
  redoHistoryState,
  undoHistoryState,
  type HistoryStack,
} from './historyStack';

export const BOOK_HISTORY_KEY = 'book';

/** Both ends of a step, so taking it back leaves alone what others changed since. */
export interface ChapterStep {
  before: JournalDocumentV2;
  after: JournalDocumentV2;
}

export interface HistoryEntry {
  label: string;
  chapters: Record<string, ChapterStep>;
  book?: JournalBookDocument;
}

export interface RestoredDocuments {
  chapters: Record<string, JournalDocumentV2>;
  book?: JournalBookDocument;
}

export interface HistoryHost {
  chapterDocs(): ReadonlyMap<string, JournalDocumentV2>;
  bookDoc(): JournalBookDocument;
  restore(documents: RestoredDocuments): void;
}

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

  rewind = (depth: number, doc: JournalBookDocument): void => {
    if (this.stack.past.length > depth) this.stack = { ...this.stack, past: this.stack.past.slice(0, depth) };
    this.host.restore({ chapters: {}, book: doc });
    this.baselineBook = doc;
    this.onChange();
  };

  rebase(key: string, doc: JournalDocumentV2 | JournalBookDocument, drop = false): void {
    if (key === BOOK_HISTORY_KEY) this.baselineBook = doc as JournalBookDocument;
    else this.baselineChapters.set(key, doc as JournalDocumentV2);
    if (drop) this.forget(key);
  }

  /** Others' changes move the baseline too, or the next step would claim them as mine. */
  takeNews(key: string, { base, theirs, before, after }: News<JournalDocumentV2>): void {
    const baseline = this.baselineChapters.get(key);
    const settled = baseline === undefined || baseline === before;
    this.baselineChapters.set(key, settled ? after : combineChapters(base, baseline, theirs, 'mine'));
  }

  commit = (label: string): void => {
    const chapters: Record<string, ChapterStep> = {};
    for (const [id, doc] of this.host.chapterDocs()) {
      const before = this.baselineChapters.get(id);
      if (before !== undefined && before !== doc) chapters[id] = { before, after: doc };
      this.baselineChapters.set(id, doc);
    }
    const book = this.host.bookDoc();
    const bookBefore = this.baselineBook !== null && this.baselineBook !== book ? this.baselineBook : undefined;
    this.baselineBook = book;

    if (Object.keys(chapters).length === 0 && !bookBefore) return;
    this.stack = pushHistoryState(this.stack, { label, chapters, ...(bookBefore ? { book: bookBefore } : {}) });
    this.onChange();
  };

  undo = (): void => this.travel('undo');

  redo = (): void => this.travel('redo');

  private travel(direction: 'undo' | 'redo'): void {
    this.commit('pending');
    const move = direction === 'undo' ? undoHistoryState : redoHistoryState;
    let moved = false;
    // A step whose changes others have all replaced does nothing, so the one behind it is taken.
    while (!moved) {
      const step = direction === 'undo' ? this.stack.past[this.stack.past.length - 1] : this.stack.future[0];
      if (!step) break;
      const filled = this.withFilledPages(step, direction);
      const result = move(this.stack, filled.book ? { ...filled, book: this.host.bookDoc() } : filled);
      if (!result) break;
      this.stack = result.stack;
      moved = this.apply(filled, direction);
    }
    this.onChange();
  }

  /** The server fills a page nobody has arranged, so what it put there leaves and returns with the page. */
  private withFilledPages(step: HistoryEntry, direction: 'undo' | 'redo'): HistoryEntry {
    const docs = this.host.chapterDocs();
    const [from, to] = direction === 'undo' ? (['after', 'before'] as const) : (['before', 'after'] as const);
    const chapters = Object.entries(step.chapters).map(([id, ends]): [string, ChapterStep] => {
      const now = docs.get(id);
      const staying = new Set(ends[to].pages.map((page) => page.id));
      const pages = ends[from].pages.map((page) => {
        const current = page.arrangedBy === 'auto' && !staying.has(page.id) ? now?.pages.find((candidate) => candidate.id === page.id) : undefined;
        return current?.arrangedBy === 'auto' ? current : page;
      });
      return [id, { ...ends, [from]: { ...ends[from], pages } }];
    });
    return { ...step, chapters: Object.fromEntries(chapters) };
  }

  private apply(step: HistoryEntry, direction: 'undo' | 'redo'): boolean {
    const docs = this.host.chapterDocs();
    const chapters: Record<string, JournalDocumentV2> = {};
    for (const [id, { before, after }] of Object.entries(step.chapters)) {
      const now = docs.get(id);
      if (!now) continue;
      const [from, to] = direction === 'undo' ? [after, before] : [before, after];
      const next = reuseUnchanged(combineChapters(from, to, now, 'theirs'), now);
      if (next !== now) chapters[id] = next;
    }
    if (Object.keys(chapters).length === 0 && !step.book) return false;
    this.host.restore({ chapters, book: step.book });
    for (const [id, doc] of this.host.chapterDocs()) if (id in chapters) this.baselineChapters.set(id, doc);
    if (step.book) this.baselineBook = step.book;
    return true;
  }

  /** Takes back every step that touched this document. */
  forget(key: string): void {
    const touches = (e: HistoryEntry) => (key === BOOK_HISTORY_KEY ? !!e.book : key in e.chapters);
    this.stack = {
      ...this.stack,
      past: this.stack.past.filter((e) => !touches(e)),
      future: this.stack.future.filter((e) => !touches(e)),
    };
    this.onChange();
  }
}
