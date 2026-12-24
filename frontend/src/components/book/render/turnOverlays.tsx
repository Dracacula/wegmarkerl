import type { MutableRefObject, ReactNode } from 'react';
import { spreadAt, type BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';
import { CoverBoardTurn } from './CoverBoard';
import { FadeLayer } from './FadeLayer';
import { TurnLayer, type SpreadView, type TurnDirection, type TurnDriver } from './TurnLayer';
import type { TurnDrive } from './turnDrive';

export interface ActiveTurn {
  id: number;
  to: number;
  dir: TurnDirection;
  driver: TurnDriver;
  grab: 'top' | 'bottom';
  board: boolean;
}

interface Inputs {
  sequence: readonly BookLeaf[];
  mode: BookMode;
  index: number;
  shownIndex: number;
  turning: ActiveTurn | null;
  fadeFrom: SpreadView | null;
  drive: MutableRefObject<TurnDrive>;
  renderLeaf(leaf: BookLeaf | undefined): ReactNode;
  settleTurn(turn: ActiveTurn, completes: boolean): void;
  finishTurn(turn: ActiveTurn, completed: boolean): void;
}

/** What lies over each side of the book: the turning leaf or board, or the fade of reduced motion. */
export function turnOverlays({ sequence, mode, index, shownIndex, turning, fadeFrom, drive, renderLeaf, settleTurn, finishTurn }: Inputs) {
  const turnSide = turning && !turning.board && mode === 'spread' && turning.dir === 'prev' ? 'left' : 'right';
  const turnNode = turning ? (
    turning.board ? (
      <CoverBoardTurn
        key={turning.id}
        dir={turning.to === 0 ? 'close' : 'open'}
        mode={mode}
        driver={turning.driver}
        drive={drive}
        front={renderLeaf(sequence[0])}
        back={mode === 'spread' ? renderLeaf(spreadAt(sequence, shownIndex, mode).left) : null}
        onSettle={(completes) => settleTurn(turning, completes)}
        onDone={(completed) => finishTurn(turning, completed)}
      />
    ) : (
      <TurnLayer
        key={turning.id}
        from={spreadAt(sequence, index, mode)}
        to={spreadAt(sequence, turning.to, mode)}
        dir={turning.dir}
        driver={turning.driver}
        mode={mode}
        grab={turning.grab}
        drive={drive}
        renderLeaf={renderLeaf}
        onSettle={(completes) => settleTurn(turning, completes)}
        onDone={(completed) => finishTurn(turning, completed)}
      />
    )
  ) : null;
  const fadeNode = (leaf: BookLeaf | undefined) => (fadeFrom && leaf ? <FadeLayer>{renderLeaf(leaf)}</FadeLayer> : null);
  return {
    leftVoid: turning?.board === true && mode === 'spread',
    leftOverlay: turnSide === 'left' ? turnNode : fadeNode(fadeFrom?.left),
    rightOverlay: turnSide === 'right' ? turnNode : fadeNode(fadeFrom?.right),
  };
}
