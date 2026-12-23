import { ApiError } from '@/lib/api';
import type { JournalChapterDto } from '@/lib/types';
import { RESCUE } from '../config/membership';

export interface UnsavedWork<T> {
  base: T;
  mine: T;
}

interface Rescue<T> {
  work: UnsavedWork<T>;
  /** The person's own copy of the chapter the work was made in. */
  copy(): Promise<JournalChapterDto>;
  combine(base: T, mine: T, theirs: T): T;
  parse(json: string): T;
  serialize(doc: T): string;
  save(chapterId: string, json: string, revision: number): Promise<unknown>;
  wait?(ms: number): Promise<void>;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Puts edits the shared chapter no longer takes into the person's own copy. False when they could not be saved. */
export async function rescueEdits<T>({ work, copy, combine, parse, serialize, save, wait = pause }: Rescue<T>): Promise<boolean> {
  for (let attempt = 1; attempt <= RESCUE.attempts; attempt++) {
    try {
      const target = await copy();
      await save(target.id, serialize(combine(work.base, work.mine, parse(target.documentJson))), target.revision);
      return true;
    } catch (err) {
      const refused = err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 409;
      if (refused || attempt === RESCUE.attempts) return false;
      await wait(RESCUE.retryMs * attempt);
    }
  }
  return false;
}
