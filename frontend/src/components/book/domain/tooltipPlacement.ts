interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Input {
  anchor: Box;
  size: { w: number; h: number };
  viewport: { w: number; h: number };
  gap: number;
  margin: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));

export function placeTooltip({ anchor, size, viewport, gap, margin }: Input): { left: number; top: number } {
  const fitsRight = anchor.right + gap + size.w <= viewport.w - margin;
  const fitsLeft = anchor.left - gap - size.w >= margin;
  const clampTop = (top: number) => clamp(top, margin, viewport.h - margin - size.h);
  if (fitsRight) return { left: anchor.right + gap, top: clampTop(anchor.top) };
  if (fitsLeft) return { left: anchor.left - gap - size.w, top: clampTop(anchor.top) };
  return { left: clamp(anchor.left, margin, viewport.w - margin - size.w), top: clampTop(anchor.bottom + gap) };
}
