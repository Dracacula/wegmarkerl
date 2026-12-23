import type { RefObject } from 'react';
import type { BookMode } from '../domain/stageScale';
import { ModeSwitch } from '../controls/DesignControls';
import type { BookHeaderChrome } from '../JournalBook';
import type { UseBookResult } from '../state/useBook';
import { DeskActions, type DeskAction } from './DeskActions';
import { deskActionItems } from './deskActionItems';
import { saveState } from './saveState';
import type { SyncBarEntry } from './SyncBar';

interface Inputs {
  mode: BookMode;
  design: boolean;
  setMode(design: boolean): void;
  switchAnchor: RefObject<HTMLDivElement | null>;
  language: string;
  book: UseBookResult;
  chapters: SyncBarEntry[];
  chapterActions: DeskAction[];
}

/** What the app header shows for the book; the phone has its own header. */
export function deskHeader({ mode, design, setMode, switchAnchor, language, book, chapters, chapterActions }: Inputs): BookHeaderChrome {
  if (mode !== 'spread') return { design };
  return {
    design,
    center: (
      <div ref={switchAnchor} data-testid="desk-switch" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <ModeSwitch design={design} onChange={setMode} />
      </div>
    ),
    actions: (
      <DeskActions
        anchor={switchAnchor}
        watch={`${language}|${saveState(book, chapters.map((entry) => entry.tripId))}`}
        items={deskActionItems({ book, chapters, design, history: book.history, chapterActions })}
      />
    ),
  };
}
