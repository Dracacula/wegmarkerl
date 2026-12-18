import type { UseBookResult } from '../state/useBook';

export type SaveState = 'saved' | 'saving' | 'failing';

/** What the visible chapters say about their saves: a refused save wins over one in flight. */
export function saveState(book: Pick<UseBookResult, 'chapter'>, chapterIds: readonly string[]): SaveState {
  const statuses = chapterIds.flatMap((id) => {
    const doc = book.chapter(id);
    return doc ? [doc.status] : [];
  });
  if (statuses.some((status) => status === 'conflict' || status === 'error')) return 'failing';
  return statuses.includes('saving') ? 'saving' : 'saved';
}
