import { useCallback, useRef, useState } from 'react';
import type {
  BookDesignState,
  HardcoverDesign,
  Page1AuthorDesign,
  Page2IndexDesign,
} from '../bookDesign';
import {
  canRedoHistory,
  canUndoHistory,
  createHistoryStack,
  pushHistoryState,
  redoHistoryState,
  undoHistoryState,
  type HistoryStack,
} from '../domain/historyStack';

export interface UseUnifiedJournalHistoryOptions {
  contextMode: 'cover' | 'front-matter' | 'chapter';
  activeTripId: string | null;
  bookDesign: BookDesignState;
  applyBookDesignCover: (patch: Partial<HardcoverDesign>) => void;
  applyBookDesignPage1: (
    updater: (prev: Page1AuthorDesign) => Page1AuthorDesign
  ) => void;
  applyBookDesignPage2: (
    updater: (prev: Page2IndexDesign) => Page2IndexDesign
  ) => void;
  chapterCanUndo: boolean;
  chapterCanRedo: boolean;
  chapterUndo: () => void;
  chapterRedo: () => void;
}

export function useUnifiedJournalHistory({
  contextMode,
  activeTripId,
  bookDesign,
  applyBookDesignCover,
  applyBookDesignPage1,
  applyBookDesignPage2,
  chapterCanUndo,
  chapterCanRedo,
  chapterUndo,
  chapterRedo,
}: UseUnifiedJournalHistoryOptions) {
  const [designHistory, setDesignHistory] = useState<HistoryStack<BookDesignState>>(
    () => createHistoryStack<BookDesignState>()
  );
  const designRef = useRef(bookDesign);
  designRef.current = bookDesign;

  const updateCoverWithHistory = useCallback(
    (patch: Partial<HardcoverDesign>) => {
      const current = designRef.current;
      setDesignHistory((prev) => pushHistoryState(prev, current));
      applyBookDesignCover(patch);
    },
    [applyBookDesignCover]
  );

  const updatePage1WithHistory = useCallback(
    (updater: (prev: Page1AuthorDesign) => Page1AuthorDesign) => {
      const current = designRef.current;
      const nextPage1 = updater(current.page1);
      if (nextPage1 === current.page1) return;
      setDesignHistory((prev) => pushHistoryState(prev, current));
      applyBookDesignPage1(() => nextPage1);
    },
    [applyBookDesignPage1]
  );

  const updatePage2WithHistory = useCallback(
    (updater: (prev: Page2IndexDesign) => Page2IndexDesign) => {
      const current = designRef.current;
      const nextPage2 = updater(current.page2);
      if (nextPage2 === current.page2) return;
      setDesignHistory((prev) => pushHistoryState(prev, current));
      applyBookDesignPage2(() => nextPage2);
    },
    [applyBookDesignPage2]
  );

  const restoreBookDesign = useCallback(
    (target: BookDesignState) => {
      applyBookDesignCover(target.cover);
      applyBookDesignPage1(() => target.page1);
      applyBookDesignPage2(() => target.page2);
    },
    [applyBookDesignCover, applyBookDesignPage1, applyBookDesignPage2]
  );

  const canUndoDesign = canUndoHistory(designHistory);
  const canRedoDesign = canRedoHistory(designHistory);

  const canUndo =
    contextMode === 'chapter' && activeTripId ? chapterCanUndo : canUndoDesign;
  const canRedo =
    contextMode === 'chapter' && activeTripId ? chapterCanRedo : canRedoDesign;

  const undo = useCallback(() => {
    if (contextMode === 'chapter' && activeTripId) {
      chapterUndo();
      return;
    }
    setDesignHistory((prev) => {
      const result = undoHistoryState(prev, designRef.current);
      if (!result) return prev;
      restoreBookDesign(result.value);
      return result.stack;
    });
  }, [activeTripId, chapterUndo, contextMode, restoreBookDesign]);

  const redo = useCallback(() => {
    if (contextMode === 'chapter' && activeTripId) {
      chapterRedo();
      return;
    }
    setDesignHistory((prev) => {
      const result = redoHistoryState(prev, designRef.current);
      if (!result) return prev;
      restoreBookDesign(result.value);
      return result.stack;
    });
  }, [activeTripId, chapterRedo, contextMode, restoreBookDesign]);

  return {
    canUndo,
    canRedo,
    undo,
    redo,
    updateCoverWithHistory,
    updatePage1WithHistory,
    updatePage2WithHistory,
  };
}
