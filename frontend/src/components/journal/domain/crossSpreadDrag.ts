export type SpreadSide = 'left' | 'right';

export interface BoxRectPct {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface SpreadDropTarget {
  readonly side: SpreadSide;
  readonly xPct: number;
  readonly yPct: number;
}

export interface SpreadBoundsRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface SpreadAvailability {
  readonly hasLeft: boolean;
  readonly hasRight: boolean;
  readonly isSinglePage: boolean;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function pageRectToSpreadRect(
  side: SpreadSide,
  pageRect: BoxRectPct
): BoxRectPct {
  const offsetX = side === 'right' ? 50 : 0;
  return {
    x: round2(offsetX + pageRect.x / 2),
    y: round2(pageRect.y),
    w: round2(pageRect.w / 2),
    h: round2(pageRect.h),
  };
}

export function spreadRectToTargetPage(
  spreadRect: BoxRectPct,
  hasLeft: boolean,
  hasRight: boolean
): { readonly side: SpreadSide; readonly rect: BoxRectPct } {
  const centerX = spreadRect.x + spreadRect.w / 2;
  let side: SpreadSide = centerX >= 50 ? 'right' : 'left';
  if (side === 'right' && !hasRight && hasLeft) {
    side = 'left';
  } else if (side === 'left' && !hasLeft && hasRight) {
    side = 'right';
  }

  const pageW = clamp(round2(spreadRect.w * 2), 4, 100);
  const pageH = clamp(round2(spreadRect.h), 4, 100);
  const rawPageX = side === 'right' ? (spreadRect.x - 50) * 2 : spreadRect.x * 2;
  const clampedX = round2(clamp(rawPageX, 0, Math.max(0, 100 - pageW)));
  const clampedY = round2(clamp(spreadRect.y, 0, Math.max(0, 100 - pageH)));

  return {
    side,
    rect: {
      x: clampedX,
      y: clampedY,
      w: pageW,
      h: pageH,
    },
  };
}

export function resolveSpreadDropTarget(
  clientX: number,
  clientY: number,
  bounds: SpreadBoundsRect,
  availability: SpreadAvailability
): SpreadDropTarget | null {
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  if (
    clientX < bounds.left ||
    clientX > bounds.left + bounds.width ||
    clientY < bounds.top ||
    clientY > bounds.top + bounds.height
  ) {
    return null;
  }

  const yPct = round2(clamp(((clientY - bounds.top) / bounds.height) * 100, 0, 100));

  if (availability.isSinglePage) {
    const xPct = round2(clamp(((clientX - bounds.left) / bounds.width) * 100, 0, 100));
    const side: SpreadSide = availability.hasLeft ? 'left' : 'right';
    return { side, xPct, yPct };
  }

  const relX = (clientX - bounds.left) / bounds.width;
  if (relX < 0.5) {
    if (!availability.hasLeft) return null;
    return {
      side: 'left',
      xPct: round2(clamp(relX * 200, 0, 100)),
      yPct,
    };
  }

  if (!availability.hasRight) return null;
  return {
    side: 'right',
    xPct: round2(clamp((relX - 0.5) * 200, 0, 100)),
    yPct,
  };
}
