export type PressTarget = 'empty-paper' | 'element' | 'turn-arrow' | 'control' | 'marker';
export type TurnIntent = 'turn' | 'deselect' | 'none';

export interface TurnIntentInput {
  mode: 'read' | 'design';
  hasSelection: boolean;
  isEditingText: boolean;
  pressTarget: PressTarget;
}

/** What a press may do to the page: a marker, being a book-level fixture, never turns it either; only empty paper or the arrow turns it, never during text editing, and never a design-mode press on an element. A selection turns a press on empty paper into a plain deselect. */
export function turnIntent({ mode, hasSelection, isEditingText, pressTarget }: TurnIntentInput): TurnIntent {
  if (isEditingText || pressTarget === 'control' || pressTarget === 'marker') return 'none';
  if (pressTarget === 'turn-arrow') return 'turn';
  if (pressTarget === 'element') return mode === 'design' ? 'none' : 'turn';
  return mode === 'design' && hasSelection ? 'deselect' : 'turn';
}

export interface EdgeTapInput {
  intent: TurnIntent;
  pointerType: 'mouse' | 'pen' | 'touch';
  x: number;
  box: { left: number; right: number };
  /** False for the gutter side of a page. */
  outerLeft: boolean;
  outerRight: boolean;
  px: number;
}

/** A touch tap on empty paper within `px` of the book's outer edge turns the page; fine pointers use the arrow. */
export function edgeTapDirection({ intent, pointerType, x, box, outerLeft, outerRight, px }: EdgeTapInput): 'prev' | 'next' | null {
  if (intent !== 'turn' || pointerType !== 'touch') return null;
  if (outerLeft && x - box.left < px) return 'prev';
  if (outerRight && box.right - x < px) return 'next';
  return null;
}
