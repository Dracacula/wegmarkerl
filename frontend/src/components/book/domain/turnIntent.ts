/** `marker` and `idle-text` (a text field nobody types in) take presses in design mode only. */
export type PressTarget = 'empty-paper' | 'element' | 'turn-curl' | 'control' | 'marker' | 'idle-text';
export type TurnIntent = 'turn' | 'deselect' | 'none';

export interface TurnIntentInput {
  mode: 'read' | 'design';
  hasSelection: boolean;
  isEditingText: boolean;
  pressTarget: PressTarget;
  pointerType: 'mouse' | 'pen' | 'touch';
  /** The press lies on a line of readable text. */
  onText: boolean;
}

/** What a press may do to the page when dragged. In design mode a finger swipes over items as over paper, while a mouse or pen press belongs to the item. A selection turns a press on empty paper into a plain deselect. While reading, a mouse or pen on text selects it. */
export function turnIntent({ mode, hasSelection, isEditingText, pressTarget, pointerType, onText }: TurnIntentInput): TurnIntent {
  if (isEditingText || pressTarget === 'control') return 'none';
  if (pressTarget === 'turn-curl') return 'turn';
  const designItem = pressTarget === 'marker' || pressTarget === 'idle-text' || (pressTarget === 'element' && mode === 'design');
  if (designItem) return pointerType === 'touch' && !hasSelection ? 'turn' : 'none';
  if (pressTarget === 'empty-paper' && mode === 'design' && hasSelection) return 'deselect';
  return mode === 'read' && pointerType !== 'touch' && onText ? 'none' : 'turn';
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

/** A touch tap on empty paper within `px` of the book's outer edge turns the page; fine pointers click the page curl. */
export function edgeTapDirection({ intent, pointerType, x, box, outerLeft, outerRight, px }: EdgeTapInput): 'prev' | 'next' | null {
  if (intent !== 'turn' || pointerType !== 'touch') return null;
  if (outerLeft && x - box.left < px) return 'prev';
  if (outerRight && box.right - x < px) return 'next';
  return null;
}
