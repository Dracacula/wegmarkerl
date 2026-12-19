import type { UseBookResult, BookHistoryApi } from '../state/useBook';
import { DoneButton, UndoRedoButtons } from '../edit/DesignControls';
import type { DeskAction } from './DeskActions';
import { QuickAdd } from './QuickAdd';
import { SaveStatus } from './SaveStatus';
import type { SyncBarEntry } from './SyncBar';

interface Inputs {
  book: UseBookResult;
  chapters: readonly SyncBarEntry[];
  design: boolean;
  history: BookHistoryApi;
  onDone(): void;
  /** Share, or the chapter settings button of a role without Share. */
  chapterActions?: readonly DeskAction[];
}

export function deskActionItems({ book, chapters, design, history, onDone, chapterActions = [] }: Inputs): DeskAction[] {
  return [
    { id: 'status', render: (folded) => <SaveStatus book={book} chapters={chapters} iconOnly={folded} /> },
    ...(design
      ? [
          { id: 'history', render: () => <UndoRedoButtons history={history} /> },
          { id: 'separator', render: (folded: boolean) => (folded ? null : <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[var(--book-desk-line)]" />) },
        ]
      : []),
    ...(design ? [] : [{ id: 'quickAdd', render: (folded: boolean) => <QuickAdd book={book} variant="header" iconOnly={folded} /> }]),
    ...chapterActions,
    ...(design ? [{ id: 'done', render: () => <DoneButton onDone={onDone} iconOnly /> }] : []),
  ];
}
