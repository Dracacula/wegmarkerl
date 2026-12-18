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
  /** The buttons that sit between Quick add and Done, in the order they fold (Share, Chapter settings). */
  afterQuickAdd?: readonly DeskAction[];
}

/** The book's actions in the app header, in the order of Sheet 0: status, undo and redo while designing, Quick add, then Done. */
export function deskActionItems({ book, chapters, design, history, onDone, afterQuickAdd = [] }: Inputs): DeskAction[] {
  return [
    { id: 'status', render: (folded) => <SaveStatus book={book} chapters={chapters} iconOnly={folded} /> },
    ...(design
      ? [
          { id: 'history', render: () => <UndoRedoButtons history={history} /> },
          { id: 'separator', render: () => <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[var(--book-desk-line)]" /> },
        ]
      : []),
    { id: 'quickAdd', render: (folded) => <QuickAdd book={book} variant="header" iconOnly={folded || design} /> },
    ...afterQuickAdd,
    ...(design ? [{ id: 'done', render: () => <DoneButton onDone={onDone} /> }] : []),
  ];
}
