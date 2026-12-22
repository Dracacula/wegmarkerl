import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { COVER_FACE, coverLinenColor } from '../config/frontMatter';
import { BOOK_FRAME } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalBookDocument } from '../domain/bookDocument';
import { CoverBoard } from '../render/CoverBoard';
import { CoverFace } from '../render/CoverFace';

export interface CoverSubject {
  book: JournalBookDocument;
  displayName: string;
}

/** The cover window from the board's top left corner, in stage px. */
const WINDOW = (() => {
  const { margin } = BOOK_FRAME;
  const { inset, windowW, windowRatio, windowBottom } = COVER_FACE;
  const [boardW, boardH] = [PAGE_W + 2 * margin, PAGE_H + 2 * margin];
  return { left: inset.left + (boardW - inset.left - inset.right - windowW) / 2, top: boardH - inset.bottom - windowBottom - windowW / windowRatio };
})();

/** The book's own cover behind the fit step's photo, laid so that its window is exactly the box it is put in. */
export function CoverWindowStage({ cover: { book, displayName } }: { cover: CoverSubject }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current?.parentElement;
    if (!node) return;
    const measure = () => setScale(node.clientWidth / COVER_FACE.windowW);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const style = {
    left: -WINDOW.left * scale,
    top: -WINDOW.top * scale,
    transform: `scale(${scale})`,
    transformOrigin: '0 0',
    '--book-linen': coverLinenColor(book.cover.linen),
  } as CSSProperties;
  return (
    <div ref={ref} aria-hidden="true" data-testid="fit-cover" className="pointer-events-none absolute" style={style}>
      <div style={{ padding: BOOK_FRAME.margin }}>
        <CoverBoard>
          <CoverFace book={{ ...book, cover: { ...book.cover, front: 'photo' } }} displayName={displayName} />
        </CoverBoard>
      </div>
    </div>
  );
}
