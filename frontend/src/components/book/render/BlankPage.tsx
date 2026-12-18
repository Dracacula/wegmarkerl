import type { ReactNode } from 'react';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import { Folio } from './PageChrome';

/** Paper for a leaf that holds no chapter page: padding, inside cover and contents (which draw on it). */
export function BlankPage({ leaf, children }: { leaf: BookLeaf; children?: ReactNode }) {
  return (
    <div
      data-testid="book-page"
      data-page-number={leaf.number ?? undefined}
      data-page-key={leaf.key}
      data-page-kind={leaf.kind}
      data-mode="read"
      data-upcoming="false"
      className="relative overflow-hidden"
      style={{ width: PAGE_W, height: PAGE_H, background: 'var(--book-grain), var(--book-paper)' }}
    >
      {children}
      {leaf.number !== null && <Folio number={leaf.number} />}
    </div>
  );
}
