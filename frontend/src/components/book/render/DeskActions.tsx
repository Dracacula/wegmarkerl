import { useRef, type ReactNode, type RefObject } from 'react';
import { useHeaderFold } from './useHeaderFold';

export interface DeskAction {
  id: string;
  /** Items that give way to their icon (see `HEADER_FOLD.order`) are drawn by this flag. */
  render(folded: boolean): ReactNode;
}

interface Props {
  items: readonly DeskAction[];
  /** The centred switch: the group keeps its clearance from it. */
  anchor: RefObject<HTMLElement | null>;
  /** Anything outside the items that changes their natural width: the language, the save state. */
  watch: string;
}

/** The book's actions at the right of the app header, folding to icons as the room runs out. */
export function DeskActions({ items, anchor, watch }: Props) {
  const group = useRef<HTMLDivElement>(null);
  const { isFolded } = useHeaderFold(group, anchor, `${watch}|${items.map((item) => item.id).join()}`);
  return (
    <div ref={group} data-testid="desk-actions" className="flex shrink-0 items-center gap-1.5">
      {items.map((item) => (
        <span key={item.id} data-fold-item={item.id} className="inline-flex items-center empty:hidden">
          {item.render(isFolded(item.id))}
        </span>
      ))}
    </div>
  );
}
