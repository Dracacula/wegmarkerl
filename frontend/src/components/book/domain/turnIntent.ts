export type PressTarget = 'empty-paper' | 'element' | 'turn-curl' | 'control' | 'press' | 'marker' | 'idle-text';
export type TurnIntent = 'turn' | 'deselect' | 'none';

export interface TurnIntentInput {
  mode: 'read' | 'design';
  hasSelection: boolean;
  isEditingText: boolean;
  pressTarget: PressTarget;
  pointerType: 'mouse' | 'pen' | 'touch';
  onText: boolean;
}

export function turnIntent({ mode, hasSelection, isEditingText, pressTarget, pointerType, onText }: TurnIntentInput): TurnIntent {
  if (isEditingText || pressTarget === 'control') return 'none';
  if (pressTarget === 'turn-curl') return 'turn';
  const designItem = pressTarget === 'press' || pressTarget === 'marker' || pressTarget === 'idle-text' || (pressTarget === 'element' && mode === 'design');
  if (designItem) return pointerType === 'touch' && !hasSelection ? 'turn' : 'none';
  if (pressTarget === 'empty-paper' && mode === 'design' && hasSelection) return 'deselect';
  return mode === 'read' && pointerType !== 'touch' && onText ? 'none' : 'turn';
}

export interface EdgeTapInput {
  intent: TurnIntent;
  pointerType: 'mouse' | 'pen' | 'touch';
  x: number;
  box: { left: number; right: number };
  outerLeft: boolean;
  outerRight: boolean;
  px: number;
}

export function edgeTapDirection({ intent, pointerType, x, box, outerLeft, outerRight, px }: EdgeTapInput): 'prev' | 'next' | null {
  if (intent !== 'turn' || pointerType !== 'touch') return null;
  if (outerLeft && x - box.left < px) return 'prev';
  if (outerRight && box.right - x < px) return 'next';
  return null;
}
