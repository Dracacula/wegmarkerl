import { PAGE_H, PAGE_W } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import { Folio } from './PageChrome';

/** Paper for a leaf that holds no chapter page (inside cover, contents, padding); those faces are drawn by their own task. */
export function BlankPage({ leaf }: { leaf: BookLeaf }) {
  return (
    <div
      data-testid="book-page"
      data-page-number={leaf.number ?? undefined}
      data-page-key={leaf.key}
      data-page-kind={leaf.kind}
      data-mode="read"
      data-upcoming="false"
      className="relative"
      style={{ width: PAGE_W, height: PAGE_H, background: 'var(--book-grain), var(--book-paper)' }}
    >
      {leaf.number !== null && <Folio number={leaf.number} />}
    </div>
  );
}
