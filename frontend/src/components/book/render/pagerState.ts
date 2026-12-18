import type { TFunction } from 'i18next';
import { pageLabel, stackSteps } from '../domain/bookNavigation';
import { spreadAt, type BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';

/** What the pager under the book shows for the visible leaves: the leaves, the label text and the page stacks at both edges. */
export function pagerState(t: TFunction, sequence: readonly BookLeaf[], shownIndex: number, mode: BookMode) {
  const view = spreadAt(sequence, shownIndex, mode);
  const shown = [view.left, view.right].filter((leaf): leaf is BookLeaf => leaf !== undefined);
  const label = pageLabel(sequence, shownIndex, mode);
  const total = Math.max(0, ...sequence.map((leaf) => leaf.number ?? 0));
  const pageText =
    label.kind === 'cover'
      ? t('book.nav.cover')
      : label.kind === 'insideCover'
        ? t('book.nav.insideCover')
        : label.kind === 'page'
          ? t('book.nav.pageOf', { page: label.numbers[0], total })
          : t('book.nav.pagesOf', { from: label.numbers[0], to: label.numbers[1], total });
  const before = Math.max(0, shownIndex);
  const stack = stackSteps(before, Math.max(0, sequence.length - before - shown.length));
  return { view, shown, pageText, stack };
}
