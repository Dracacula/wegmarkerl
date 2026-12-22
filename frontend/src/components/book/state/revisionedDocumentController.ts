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
  /** Server revision the `json` belongs to. */
  revision: number;
  json: string;
  readOnly?: boolean;
  parse(json: string): T;
  serialize(doc: T): string;
  /** Applied to the result of every local update, so an invariant holds for every edit path. Must return the same object when nothing changes. */
  normalize?(doc: T): T;
  save(json: string, expectedRevision: number): Promise<RevisionedSaveResult>;
  debounceMs?: number;
  /** Called when the doc is replaced from outside the local edits (server adoption or loadLatest). */
  onReplaced?(doc: T): void;
}

export interface RevisionedDocView<T> {
  doc: T;
  update(fn: (d: T) => T, o?: { immediate?: boolean }): void;
  status: RevisionedStatus;
  /** An edit is waiting for its debounce, or a save is in flight: closing the tab now would lose it. */
  unsaved: boolean;
  conflict?: RevisionedConflict;
  loadLatest(): void;
  overwrite(): void;
  flush(): Promise<void>;
  /** Live document, current even before the next render. */
  getDoc(): T;
}

function latestOf(err: unknown): RevisionedConflict | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const latest = err.latestChapter ?? err.latestBook;
  return latest ? { latestJson: latest.documentJson, latestRevision: latest.revision } : null;
}

/** Framework-free so a registry can hold one per trip. A save is in flight at most once per document. */
export class RevisionedDocumentController<T> {
  private opts: RevisionedDocumentOptions<T>;
  private doc: T;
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
      };
    }
    return this.view;
  };

  getDoc = (): T => this.doc;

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

  /** Adopts a newer server copy, but never over unsaved local edits: those surface as a 409 on save. */
  syncServer(json: string, revision: number): void {
    if (revision <= this.serverRevision) return;
    if (this.dirty || this.pending || this.conflict) return;
    this.replace(this.opts.parse(json), revision);
  }

  detach(): void {
    this.clearTimer();
    if (this.dirty && !this.conflict) void this.persist();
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
    if (!this.dirty || this.conflict) return Promise.resolve();
    this.pending = this.drain().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  // Edits made during a save either wait for their debounce timer or, when immediate, go out right after.
  private async drain(): Promise<void> {
    while (this.dirty && !this.conflict && this.timer === null) {
      if (!(await this.saveOnce())) return;
    }
  }

  private async saveOnce(): Promise<boolean> {
    const version = this.version;
    const expectedRevision = this.serverRevision;
    this.dirty = false;
    this.status = 'saving';
    this.emit();
    try {
      const saved = await this.opts.save(this.opts.serialize(this.doc), expectedRevision);
      this.serverRevision = saved.revision;
      this.status = this.version === version ? 'saved' : 'idle';
      this.emit();
      return true;
    } catch (err) {
      this.dirty = true;
      const latest = latestOf(err);
      if (latest) {
        this.conflict = latest;
        this.status = 'conflict';
      } else {
        this.status = 'error';
      }
      this.emit();
      return false;
    }
  }

  private emit(): void {
    this.view = null;
    for (const listener of this.listeners) listener();
  }
}
