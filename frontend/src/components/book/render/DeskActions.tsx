import { useRef, type ReactNode, type RefObject } from 'react';
import { useHeaderFold } from './useHeaderFold';

export interface DeskAction {
  id: string;
  render(folded: boolean): ReactNode;
}

interface Props {
  items: readonly DeskAction[];
  anchor: RefObject<HTMLElement | null>;
  watch: string;
}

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
