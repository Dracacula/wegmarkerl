export type PressTarget = 'empty-paper' | 'element' | 'turn-curl' | 'control' | 'marker';
export type TurnIntent = 'turn' | 'deselect' | 'none';

export interface TurnIntentInput {
  mode: 'read' | 'design';
  hasSelection: boolean;
  isEditingText: boolean;
  pressTarget: PressTarget;
  pointerType: 'mouse' | 'pen' | 'touch';
}

/** What a press may do to the page. A mouse or pen turns it by the page curl only; a finger also by the paper, never from an item in design mode. A selection turns a press on empty paper into a plain deselect. */
export function turnIntent({ mode, hasSelection, isEditingText, pressTarget, pointerType }: TurnIntentInput): TurnIntent {
  if (isEditingText || pressTarget === 'control' || pressTarget === 'marker') return 'none';
  if (pressTarget === 'turn-curl') return 'turn';
  if (pressTarget === 'element' && mode === 'design') return 'none';
  if (pressTarget === 'empty-paper' && mode === 'design' && hasSelection) return 'deselect';
  return pointerType === 'touch' ? 'turn' : 'none';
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

/** A touch tap on empty paper within `px` of the book's outer edge turns the page; fine pointers use the page curl. */
export function edgeTapDirection({ intent, pointerType, x, box, outerLeft, outerRight, px }: EdgeTapInput): 'prev' | 'next' | null {
  if (intent !== 'turn' || pointerType !== 'touch') return null;
  if (outerLeft && x - box.left < px) return 'prev';
  if (outerRight && box.right - x < px) return 'next';
  return null;
}
