import type { ReactNode } from 'react';
import { PAGE_H, PAGE_W, STAGE_UNIT_PX } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import { Folio } from './PageChrome';
import type { StageMode } from './PageRenderContext';

interface Props {
  leaf: BookLeaf;
  /** Design mode makes the page a place elements can be dropped on: it then needs the document and page it stands for. */
  mode?: StageMode;
  scope?: { tripId: string; pageId: string };
  overlay?: ReactNode;
  children?: ReactNode;
}

/** Paper for a leaf that holds no chapter page: padding, inside cover and contents (which draw on it). */
export function BlankPage({ leaf, mode = 'read', scope, overlay, children }: Props) {
  return (
    <div
      data-testid="book-page"
      data-book-page=""
      data-page-number={leaf.number ?? undefined}
      data-page-key={leaf.key}
      data-page-id={scope?.pageId}
      data-trip-id={scope?.tripId}
      data-page-kind={leaf.kind}
      data-mode={mode}
      data-upcoming="false"
      className="relative overflow-hidden"
      style={{ width: PAGE_W, height: PAGE_H, background: 'var(--book-grain), var(--book-paper)', '--ju': `${STAGE_UNIT_PX}px` } as React.CSSProperties}
    >
      {children}
      {leaf.number !== null && <Folio number={leaf.number} />}
      {overlay}
    </div>
  );
}
