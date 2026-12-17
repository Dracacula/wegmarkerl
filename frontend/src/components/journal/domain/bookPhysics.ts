import { BOOK_PHYSICS_CONFIG } from '../config/bookPhysicsConfig';

export type BookTurnKind = 'open-cover' | 'close-cover' | 'next' | 'prev' | null;

export interface HardcoverStageVisibilityInput {
  readonly hasCover: boolean;
  readonly isCoverClosed: boolean;
  readonly activeTurnKind: BookTurnKind;
  readonly turnProgress: number;
  readonly isSinglePage: boolean;
}

export interface HardcoverStageVisibility {
  readonly showClosedCoverOnly: boolean;
  readonly showLeftBackingBoard: boolean;
  readonly showRightBackingBoard: boolean;
  readonly showLeftDeck: boolean;
  readonly showRightDeck: boolean;
  readonly showCenterSpine: boolean;
  readonly leftBoardOpacity: number;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeHardcoverStageVisibility(
  input: HardcoverStageVisibilityInput
): HardcoverStageVisibility {
  const { hasCover, isCoverClosed, activeTurnKind, isSinglePage } = input;
  const p = clampUnit(input.turnProgress);
  const midpoint = BOOK_PHYSICS_CONFIG.coverMidpointThreshold;
  const deckThreshold = BOOK_PHYSICS_CONFIG.coverDeckRevealThreshold;

  if (!hasCover) {
    return {
      showClosedCoverOnly: false,
      showLeftBackingBoard: !isSinglePage,
      showRightBackingBoard: true,
      showLeftDeck: !isSinglePage,
      showRightDeck: true,
      showCenterSpine: !isSinglePage,
      leftBoardOpacity: isSinglePage ? 0 : 1,
    };
  }

  if (activeTurnKind === null) {
    if (isCoverClosed) {
      return {
        showClosedCoverOnly: true,
        showLeftBackingBoard: false,
        showRightBackingBoard: true,
        showLeftDeck: false,
        showRightDeck: true,
        showCenterSpine: false,
        leftBoardOpacity: 0,
      };
    }

    return {
      showClosedCoverOnly: false,
      showLeftBackingBoard: !isSinglePage,
      showRightBackingBoard: true,
      showLeftDeck: !isSinglePage,
      showRightDeck: true,
      showCenterSpine: !isSinglePage,
      leftBoardOpacity: isSinglePage ? 0 : 1,
    };
  }

  if (isSinglePage) {
    return {
      showClosedCoverOnly: false,
      showLeftBackingBoard: false,
      showRightBackingBoard: true,
      showLeftDeck: false,
      showRightDeck: true,
      showCenterSpine: false,
      leftBoardOpacity: 0,
    };
  }

  if (activeTurnKind === 'open-cover') {
    if (p < midpoint) {
      return {
        showClosedCoverOnly: false,
        showLeftBackingBoard: false,
        showRightBackingBoard: true,
        showLeftDeck: false,
        showRightDeck: true,
        showCenterSpine: false,
        leftBoardOpacity: 0,
      };
    }
    const openRatio = clampUnit((p - midpoint) / (0.92 - midpoint));
    return {
      showClosedCoverOnly: false,
      showLeftBackingBoard: true,
      showRightBackingBoard: true,
      showLeftDeck: p >= deckThreshold,
      showRightDeck: true,
      showCenterSpine: true,
      leftBoardOpacity: openRatio,
    };
  }

  if (activeTurnKind === 'close-cover') {
    if (p >= midpoint) {
      return {
        showClosedCoverOnly: false,
        showLeftBackingBoard: false,
        showRightBackingBoard: true,
        showLeftDeck: false,
        showRightDeck: true,
        showCenterSpine: false,
        leftBoardOpacity: 0,
      };
    }
    const remainingOpen = clampUnit(1 - p / midpoint);
    return {
      showClosedCoverOnly: false,
      showLeftBackingBoard: true,
      showRightBackingBoard: true,
      showLeftDeck: p < 1 - deckThreshold,
      showRightDeck: true,
      showCenterSpine: remainingOpen > 0.15,
      leftBoardOpacity: remainingOpen,
    };
  }

  return {
    showClosedCoverOnly: false,
    showLeftBackingBoard: true,
    showRightBackingBoard: true,
    showLeftDeck: true,
    showRightDeck: true,
    showCenterSpine: true,
    leftBoardOpacity: 1,
  };
}
