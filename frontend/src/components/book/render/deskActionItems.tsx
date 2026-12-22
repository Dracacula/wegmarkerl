import type { UseBookResult, BookHistoryApi } from '../state/useBook';
import { DESK_MODE_SLOT, DESK_STATUS_SLOT } from '../config/shell';
import { UndoRedoButtons } from '../controls/DesignControls';
import type { DeskAction } from './DeskActions';
import { QuickAdd } from './QuickAdd';
import { SaveStatus } from './SaveStatus';
import { ShareUnavailable } from './ShareUnavailable';
import type { SyncBarEntry } from './SyncBar';

interface Inputs {
  book: UseBookResult;
  chapters: readonly SyncBarEntry[];
  design: boolean;
  history: BookHistoryApi;
  /** Share and, for a role without Share, the chapter settings button. Without any, Share stays as a quiet placeholder. */
  chapterActions?: readonly DeskAction[];
}

/** The header group's fixed slots after Atlas and Journal: save status, one mode slot, Share. Only the mode slot changes with the mode. */
export function deskActionItems({ book, chapters, design, history, chapterActions = [] }: Inputs): DeskAction[] {
  const hasShare = chapterActions.some((action) => action.id === 'share');
  return [
    {
      id: 'status',
      render: (folded) => (
        <span data-testid="status-slot" className={`inline-flex items-center gap-2.5 ${folded ? DESK_STATUS_SLOT.folded : DESK_STATUS_SLOT.wide}`}>
          <span aria-hidden="true" className={DESK_STATUS_SLOT.separator} />
          <SaveStatus book={book} chapters={chapters} iconOnly={folded} design={design} />
        </span>
      ),
    },
    {
      id: 'mode',
      render: (folded) => (
        <span data-testid="mode-slot" className={`inline-flex justify-end ${folded ? DESK_MODE_SLOT.folded : DESK_MODE_SLOT.wide}`}>
          {design ? <UndoRedoButtons history={history} /> : <QuickAdd book={book} iconOnly={folded} />}
        </span>
      ),
    },
    ...(hasShare ? [] : [{ id: 'share', render: (folded: boolean) => <ShareUnavailable iconOnly={folded} /> }]),
    ...chapterActions,
  ];
}
