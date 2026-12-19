export interface TurnArrowInput {
  side: 'prev' | 'next';
  /** Pointer and page box in the same (screen) pixels. */
  pointer: { x: number; y: number };
  box: { left: number; top: number; width: number; height: number };
  near: number;
  inset: number;
  size: number;
}

export interface TurnArrowPlacement {
  near: boolean;
  /** Top-left of the disc relative to the page box, in screen pixels. */
  left: number;
  top: number;
}

/** Whether the pointer is within `near` of the page's outer edge, and where the disc floats: `inset` inside that edge, following the pointer vertically but kept inside the page. */
export function turnArrowPlacement({ side, pointer, box, near, inset, size }: TurnArrowInput): TurnArrowPlacement {
  const x = pointer.x - box.left;
  const y = pointer.y - box.top;
  const inside = x >= 0 && x <= box.width && y >= 0 && y <= box.height;
  const edgeDistance = side === 'prev' ? x : box.width - x;
  const maxTop = Math.max(inset, box.height - inset - size);
  return {
    near: inside && edgeDistance <= near,
    left: side === 'prev' ? inset : box.width - inset - size,
    top: Math.min(maxTop, Math.max(inset, y - size / 2)),
  };
}

/** The arrow stays away while an element is selected or text is being edited. */
export function turnArrowAllowed({ hasSelection, isEditingText }: { hasSelection: boolean; isEditingText: boolean }): boolean {
  return !hasSelection && !isEditingText;
}
