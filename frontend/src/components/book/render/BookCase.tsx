import { BOARD_RADIUS, BOOK_FRAME, BOOK_FRAME_STYLE, LEAF_RADIUS } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { stackShadow } from './leafStack';

interface BookCaseProps {
  leftVoid: boolean;
  closed: boolean;
  leftStack: number;
}

export function BookCase({ leftVoid, closed, leftStack }: BookCaseProps) {
  return (
    <>
      {leftVoid && (
        <span
          aria-hidden="true"
          data-turn-edges=""
          className="pointer-events-none absolute left-0"
          style={{ top: 0, bottom: 0, width: PAGE_W + BOOK_FRAME.margin, borderRadius: `${BOARD_RADIUS.open} 0 0 ${BOARD_RADIUS.open}`, boxShadow: BOOK_FRAME_STYLE.drop, opacity: 0 }}
        />
      )}
      <span
        aria-hidden="true"
        data-testid="book-case"
        data-half={leftVoid ? 'right' : undefined}
        className="pointer-events-none absolute"
        style={{
          top: 0,
          bottom: 0,
          right: 0,
          left: leftVoid ? PAGE_W : 0,
          borderRadius: leftVoid || closed ? BOARD_RADIUS.single : BOARD_RADIUS.open,
          background: BOOK_FRAME_STYLE.background,
          boxShadow: `${BOOK_FRAME_STYLE.edge}, ${BOOK_FRAME_STYLE.drop}`,
        }}
      />
      {leftVoid && (
        <div data-testid="book-left-void" data-turn-edges="" aria-hidden="true" style={{ width: PAGE_W, flex: 'none', borderRadius: LEAF_RADIUS.left, boxShadow: stackShadow('left', leftStack), opacity: 0 }} />
      )}
    </>
  );
}
