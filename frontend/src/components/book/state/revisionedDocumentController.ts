import { ApiError } from '@/lib/api';
import { SYNC_CONFIG } from '../config/sync';

export type RevisionedStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export const isFailed = (status: RevisionedStatus | undefined): boolean => status === 'conflict' || status === 'error';

export interface RevisionedConflict {
  latestJson: string;
  latestRevision: number;
}

export interface RevisionedSaveResult {
  revision: number;
  json: string;
}

export interface RevisionedDocumentOptions<T> {
  key: string;
  revision: number;
  json: string;
  readOnly?: boolean;
  parse(json: string): T;
  serialize(doc: T): string;
  /** Must return the same object when nothing changes. */
  normalize?(doc: T): T;
  save(json: string, expectedRevision: number): Promise<RevisionedSaveResult>;
  debounceMs?: number;
  onReplaced?(doc: T): void;
  /** With it, newer server versions are combined with local edits instead of becoming a conflict. */
  combining?: Combining<T>;
}

export interface News<T> {
  base: T;
  theirs: T;
  before: T;
  after: T;
}

export interface Combining<T> {
  /** Must return `mine` or parts of it where nothing changes. */
  combine(base: T, mine: T, theirs: T): T;
  fits(doc: T): boolean;
  /** While true, the document on screen stays as it is. `settle` takes over what came in meanwhile. */
  held(): boolean;
  onNews(news: News<T>): void;
}

export interface RevisionedDocView<T> {
  doc: T;
  update(fn: (d: T) => T, o?: { immediate?: boolean }): void;
  status: RevisionedStatus;
  unsaved: boolean;
  conflict?: RevisionedConflict;
  loadLatest(): void;
  overwrite(): void;
  flush(): Promise<void>;
  getDoc(): T;
  getRevision(): number;
}

function latestOf(err: unknown): RevisionedConflict | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const latest = err.latestChapter ?? err.latestBook;
  return latest ? { latestJson: latest.documentJson, latestRevision: latest.revision } : null;
}

export class RevisionedDocumentController<T> {
  private opts: RevisionedDocumentOptions<T>;
  private doc: T;
  /** What `doc` and the server's version both came from. */
  private base: T;
  /** The server's version while `doc` hasn't taken it over yet. */
  private theirs: { doc: T } | null = null;
  private sending = false;
  private abandoned = false;
  private serverRevision: number;
  private version = 0;
  private dirty = false;
  private status: RevisionedStatus = 'idle';
  private conflict: RevisionedConflict | undefined;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: Promise<void> | null = null;
  private view: RevisionedDocView<T> | null = null;
  private listeners = new Set<() => void>();

  constructor(opts: RevisionedDocumentOptions<T>) {
    this.opts = opts;
    this.doc = opts.parse(opts.json);
    this.base = this.doc;
    this.serverRevision = opts.revision;
  }

  configure(opts: Partial<RevisionedDocumentOptions<T>>): void {
    this.opts = { ...this.opts, ...opts };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): RevisionedDocView<T> => {
    if (!this.view) {
      this.view = {
        doc: this.doc,
        status: this.status,
        unsaved: this.dirty || this.status === 'saving',
        conflict: this.conflict,
        update: this.update,
        loadLatest: this.loadLatest,
        overwrite: this.overwrite,
        flush: this.flush,
        getDoc: this.getDoc,
        getRevision: this.getRevision,
      };
    }
    return this.view;
  };

  getDoc = (): T => this.doc;

  getRevision = (): number => this.serverRevision;

  update = (fn: (d: T) => T, o: { immediate?: boolean } = {}): void => {
    if (this.opts.readOnly) return;
    const edited = fn(this.doc);
    const next = edited === this.doc ? edited : (this.opts.normalize?.(edited) ?? edited);
    if (next === this.doc) return;
    this.doc = next;
    this.version++;
    this.dirty = true;
    this.clearTimer();
    if (this.status !== 'conflict') {
      this.status = 'idle';
      if (o.immediate) void this.persist();
      else this.timer = setTimeout(() => void this.persist(), this.opts.debounceMs ?? SYNC_CONFIG.debounceMs);
    }
    this.emit();
  };

  flush = async (): Promise<void> => {
    this.clearTimer();
    await this.persist();
    while (this.dirty && !isFailed(this.status)) {
      await this.persist();
    }
  };

  loadLatest = (): void => {
    if (!this.conflict) return;
    this.replace(this.opts.parse(this.conflict.latestJson), this.conflict.latestRevision);
  };

  overwrite = (): void => {
    if (!this.conflict) return;
    this.serverRevision = this.conflict.latestRevision;
    this.conflict = undefined;
    this.status = 'idle';
    this.dirty = true;
    this.emit();
    void this.persist();
  };

  /** Without `combining` it never adopts over unsaved local edits: those surface as a 409 on save. */
  syncServer(json: string, revision: number): void {
    if (revision <= this.serverRevision) return;
    if (this.opts.combining) {
      if (this.pending) return;
      this.receive(json, revision);
      if (this.dirty && this.status === 'error') void this.persist();
      return;
    }
    if (this.dirty || this.pending || this.conflict) return;
    this.replace(this.opts.parse(json), revision);
  }

  /** False when the last edits could not be saved. */
  async detach(): Promise<boolean> {
    await this.persist();
    return !this.dirty;
  }

  /** Stops saving and hands over what the server does not have yet. */
  abandon(): { base: T; mine: T } | null {
    this.clearTimer();
    const work = this.dirty || this.sending ? { base: this.base, mine: this.doc } : null;
    this.dirty = false;
    this.opts = { ...this.opts, readOnly: true };
    this.abandoned = true;
    return work;
  }

  settle = (): void => {
    const { combining } = this.opts;
    if (!this.theirs || !combining || this.sending || combining.held()) return;
    const [base, before, theirs] = [this.base, this.doc, this.theirs.doc];
    this.base = theirs;
    this.theirs = null;
    this.doc = this.combined(combining, base, before, theirs);
    if (this.doc !== before) this.version++;
    combining.onNews({ base, theirs, before, after: this.doc });
    this.emit();
  };

  private receive(json: string, revision: number): void {
    this.theirs = { doc: this.opts.parse(json) };
    this.serverRevision = revision;
    this.settle();
  }

  private combined(combining: Combining<T>, base: T, mine: T, theirs: T): T {
    const doc = combining.combine(base, mine, theirs);
    return this.opts.normalize?.(doc) ?? doc;
  }

  private replace(doc: T, revision: number): void {
    this.clearTimer();
    this.doc = doc;
    this.serverRevision = revision;
    this.version++;
    this.dirty = false;
    this.conflict = undefined;
    this.status = 'idle';
    this.emit();
    this.opts.onReplaced?.(doc);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private persist(): Promise<void> {
    this.clearTimer();
    if (this.pending) return this.pending;
    if (!this.dirty || this.conflict || this.abandoned) return Promise.resolve();
    this.pending = this.drain().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  // Edits made during a save either wait for their debounce timer or, when immediate, go out right after.
  private async drain(): Promise<void> {
    let attempts = 0;
    while (this.dirty && !this.conflict && !this.abandoned && this.timer === null) {
      const outcome = await this.saveOnce();
      if (outcome === 'failed') return;
      attempts = outcome === 'combined' ? attempts + 1 : 0;
      if (attempts >= SYNC_CONFIG.combineAttempts) {
        this.status = 'error';
        this.emit();
        return;
      }
    }
  }

  private async saveOnce(): Promise<'saved' | 'combined' | 'failed'> {
    const { combining } = this.opts;
    const version = this.version;
    const expectedRevision = this.serverRevision;
    const local = this.doc;
    const sent = combining && this.theirs ? this.combined(combining, this.base, local, this.theirs.doc) : local;
    if (combining && !combining.fits(sent)) {
      this.status = 'error';
      this.emit();
      return 'failed';
    }
    this.dirty = false;
    this.status = 'saving';
    this.sending = true;
    this.emit();
    try {
      const saved = await this.opts.save(this.opts.serialize(sent), expectedRevision);
      this.serverRevision = saved.revision;
      this.base = local;
      if (this.theirs) this.theirs = { doc: sent };
      this.status = this.version === version ? 'saved' : 'idle';
      this.sending = false;
      this.settle();
      this.emit();
      return 'saved';
    } catch (err) {
      this.dirty = true;
      this.sending = false;
      const latest = latestOf(err);
      if (latest && combining) {
        this.receive(latest.latestJson, latest.latestRevision);
        return 'combined';
      }
      if (latest) {
        this.conflict = latest;
        this.status = 'conflict';
      } else {
        this.status = 'error';
      }
      this.settle();
      this.emit();
      return 'failed';
    }
  }

  private emit(): void {
    this.view = null;
    for (const listener of this.listeners) listener();
  }
}
