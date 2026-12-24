import { ChapterSheet } from '../ChapterSurface';
import { TogetherBody } from './TogetherBody';
import { useTogetherHeading, type TogetherProps } from './useTogetherPanel';

interface Props extends TogetherProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  onCloseAutoFocus(event: Event): void;
}

export function TogetherSheet({ open, onOpenChange, onCloseAutoFocus, ...together }: Props) {
  const heading = useTogetherHeading(together);
  return (
    <ChapterSheet open={open} onOpenChange={onOpenChange} {...heading} testId="together-sheet" onCloseAutoFocus={onCloseAutoFocus}>
      <TogetherBody {...together} sheet />
    </ChapterSheet>
  );
}
