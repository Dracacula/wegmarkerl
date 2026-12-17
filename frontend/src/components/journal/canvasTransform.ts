import {
  BASE_NOTE_FONT_CQW,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  NOTE_BOTTOM_MARGIN_PCT,
  NOTE_LINE_HEIGHT,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  type JournalElement,
  type JournalElementType,
  type NoteElement,
} from './journalDocument';

export type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';
export type EdgeHandle = 'n' | 'e' | 's' | 'w';

export interface ElementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ElementSizeBounds {
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PinchTwistDelta {
  scaleRatio: number;
  rotationDeltaDeg: number;
  centerDx: number;
  centerDy: number;
}

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export const MAX_HISTORY = 40;
export const MIN_VISIBLE_FRACTION = 0.12;
export const ROTATION_SNAP_THRESHOLD_DEG = 3;
export const ROTATION_SNAP_ANGLES = [
  0, 15, -15, 45, -45, 90, -90, 180, -180,
] as const;

export const DEFAULT_SIZE_BOUNDS: ElementSizeBounds = {
  minW: 6,
  minH: 4,
  maxW: 96,
  maxH: 92,
};

export const ELEMENT_SIZE_BOUNDS: Record<JournalElementType, ElementSizeBounds> =
  {
    map: { minW: 24, minH: 18, maxW: 96, maxH: 88 },
    stamp: { minW: 12, minH: 8, maxW: 60, maxH: 45 },
    stops: { minW: 22, minH: 12, maxW: 94, maxH: 88 },
    gallery: { minW: 20, minH: 12, maxW: 94, maxH: 88 },
    photo: { minW: 14, minH: 12, maxW: 92, maxH: 88 },
    note: { minW: 20, minH: 10, maxW: 94, maxH: 88 },
    sticker: { minW: 6, minH: 4, maxW: 70, maxH: 70 },
    stats: { minW: 36, minH: 16, maxW: 94, maxH: 60 },
    quote: { minW: 30, minH: 14, maxW: 94, maxH: 70 },
    ticket: { minW: 40, minH: 16, maxW: 94, maxH: 48 },
    weather: { minW: 24, minH: 14, maxW: 76, maxH: 48 },
    checklist: { minW: 24, minH: 14, maxW: 94, maxH: 76 },
    'location-pin': { minW: 24, minH: 8, maxW: 92, maxH: 30 },
    divider: { minW: 24, minH: 5, maxW: 96, maxH: 20 },
    'photo-strip': { minW: 14, minH: 24, maxW: 60, maxH: 88 },
  };

const PROPORTIONAL_CORNER_TYPES = new Set<JournalElementType>([
  'photo',
  'sticker',
  'stamp',
  'map',
  'note',
]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function getBounds(type?: JournalElementType): ElementSizeBounds {
  return type ? ELEMENT_SIZE_BOUNDS[type] : DEFAULT_SIZE_BOUNDS;
}

function clampPositionOnly(
  x: number,
  y: number,
  w: number,
  h: number
): { x: number; y: number } {
  const minX = -(w * (1 - MIN_VISIBLE_FRACTION));
  const maxX = 100 - w * MIN_VISIBLE_FRACTION;
  const minY = -(h * (1 - MIN_VISIBLE_FRACTION));
  const maxY = 100 - h * MIN_VISIBLE_FRACTION;
  return {
    x: round3(clamp(x, minX, maxX)),
    y: round3(clamp(y, minY, maxY)),
  };
}

/**
 * Enforces per-type min/max width & height bounds and keeps at least 12%
 * of the element's width and height reachable inside the [0, 100] page canvas.
 */
export function clampElementToPage(
  rect: ElementRect,
  type?: JournalElementType
): ElementRect {
  const bounds = getBounds(type);
  const w = round3(clamp(rect.w, bounds.minW, bounds.maxW));
  const h = round3(clamp(rect.h, bounds.minH, bounds.maxH));
  const pos = clampPositionOnly(rect.x, rect.y, w, h);
  return { x: pos.x, y: pos.y, w, h };
}

/**
 * Translates an element by (dxPct, dyPct) in spread percentage coordinates
 * (where left page is [0..100] and right page is [100..200], total width = spreadMaxX).
 * Nothing blocks or jumps at x = 100 (the center fold).
 */
export function applySpreadDrag(
  startSpreadX: number,
  startY: number,
  w: number,
  h: number,
  dxPct: number,
  dyPct: number,
  spreadMaxX = 200
): { spreadX: number; y: number } {
  const minX = -(w * (1 - MIN_VISIBLE_FRACTION));
  const maxX = spreadMaxX - w * MIN_VISIBLE_FRACTION;
  const minY = -(h * (1 - MIN_VISIBLE_FRACTION));
  const maxY = 100 - h * MIN_VISIBLE_FRACTION;
  return {
    spreadX: round3(clamp(startSpreadX + dxPct, minX, maxX)),
    y: round3(clamp(startY + dyPct, minY, maxY)),
  };
}

/**
 * Resolves which page of a 2-page spread owns an element based on its horizontal center,
 * returning exact page-relative `x` with zero screen jump across the center spine (100).
 */
export function resolveSpreadPageOwnership(
  spreadX: number,
  w: number,
  hasRightPage: boolean
): { side: 'left' | 'right'; pageX: number } {
  const centerX = spreadX + w / 2;
  if (hasRightPage && centerX >= 100) {
    return { side: 'right', pageX: round3(spreadX - 100) };
  }
  return { side: 'left', pageX: round3(spreadX) };
}

/**
 * Resizes an element from one of its four corners in spread coordinates, allowing
 * smooth resizing across the center fold (up to maxSpreadW = 192 when paired).
 */
export function applySpreadCornerResize<T extends JournalElement>(
  el: T,
  startSpreadX: number,
  handle: CornerHandle,
  dxPct: number,
  dyPct: number,
  spreadMaxX = 200
): { element: T; spreadX: number } {
  const baseBounds = getBounds(el.type);
  const maxW = spreadMaxX > 100 ? Math.min(192, baseBounds.maxW * 2) : baseBounds.maxW;
  const bounds: ElementSizeBounds = { ...baseBounds, maxW };

  const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
  const signY = handle === 'sw' || handle === 'se' ? 1 : -1;

  const anchorX = signX === 1 ? startSpreadX : startSpreadX + el.w;
  const anchorY = signY === 1 ? el.y : el.y + el.h;

  const startW = Math.max(el.w, 0.001);
  const startH = Math.max(el.h, 0.001);

  let newW: number;
  let newH: number;

  if (PROPORTIONAL_CORNER_TYPES.has(el.type)) {
    const ratioW = (startW + signX * dxPct) / startW;
    const ratioH = (startH + signY * dyPct) / startH;
    const rawScale = Math.abs(ratioW - 1) >= Math.abs(ratioH - 1) ? ratioW : ratioH;

    const minScale = Math.max(bounds.minW / startW, bounds.minH / startH);
    const maxScale = Math.min(bounds.maxW / startW, bounds.maxH / startH);

    if (minScale <= maxScale) {
      const scale = clamp(rawScale, minScale, maxScale);
      newW = round3(startW * scale);
      newH = round3(startH * scale);
    } else {
      newW = round3(clamp(startW * rawScale, bounds.minW, bounds.maxW));
      newH = round3(clamp(startH * rawScale, bounds.minH, bounds.maxH));
    }
  } else {
    newW = round3(clamp(startW + signX * dxPct, bounds.minW, bounds.maxW));
    newH = round3(clamp(startH + signY * dyPct, bounds.minH, bounds.maxH));
  }

  const rawX = signX === 1 ? anchorX : anchorX - newW;
  const rawY = signY === 1 ? anchorY : anchorY - newH;
  const minX = -(newW * (1 - MIN_VISIBLE_FRACTION));
  const maxX = spreadMaxX - newW * MIN_VISIBLE_FRACTION;
  const minY = -(newH * (1 - MIN_VISIBLE_FRACTION));
  const maxY = 100 - newH * MIN_VISIBLE_FRACTION;
  const spreadX = round3(clamp(rawX, minX, maxX));
  const y = round3(clamp(rawY, minY, maxY));

  if (el.type === 'note') {
    const nextFontScale = round3(
      clamp(el.fontScale * (newW / startW), MIN_FONT_SCALE, MAX_FONT_SCALE)
    );
    return {
      spreadX,
      element: {
        ...el,
        x: spreadX,
        y,
        w: newW,
        h: newH,
        fontScale: nextFontScale,
      },
    };
  }

  return {
    spreadX,
    element: {
      ...el,
      x: spreadX,
      y,
      w: newW,
      h: newH,
    },
  };
}

/**
 * Translates an element by (dxPct, dyPct) in page percentage coordinates,
 * clamping it to stay reachable on the page.
 */
export function applyDrag<T extends JournalElement>(
  el: T,
  dxPct: number,
  dyPct: number
): T {
  const clamped = clampElementToPage(
    {
      x: el.x + dxPct,
      y: el.y + dyPct,
      w: el.w,
      h: el.h,
    },
    el.type
  );

  return {
    ...el,
    ...clamped,
  };
}

/**
 * Resizes an element from one of its four corners around the opposite anchor corner.
 * - `photo`, `sticker`, `stamp`, `map`: strictly aspect-locked proportional scaling.
 * - `note`: proportionally scales `w`, `h`, and `fontScale` (clamped to `[0.65, 1.85]`).
 * - `stops`, `gallery`: free 2D corner resize clamped to per-type bounds.
 */
export function applyCornerResize<T extends JournalElement>(
  el: T,
  handle: CornerHandle,
  dxPct: number,
  dyPct: number
): T {
  const bounds = getBounds(el.type);
  const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
  const signY = handle === 'sw' || handle === 'se' ? 1 : -1;

  const anchorX = signX === 1 ? el.x : el.x + el.w;
  const anchorY = signY === 1 ? el.y : el.y + el.h;

  const startW = Math.max(el.w, 0.001);
  const startH = Math.max(el.h, 0.001);

  let newW: number;
  let newH: number;

  if (PROPORTIONAL_CORNER_TYPES.has(el.type)) {
    const ratioW = (startW + signX * dxPct) / startW;
    const ratioH = (startH + signY * dyPct) / startH;

    const deltaW = Math.abs(ratioW - 1);
    const deltaH = Math.abs(ratioH - 1);
    const rawScale = deltaW >= deltaH ? ratioW : ratioH;

    const minScale = Math.max(bounds.minW / startW, bounds.minH / startH);
    const maxScale = Math.min(bounds.maxW / startW, bounds.maxH / startH);

    if (minScale <= maxScale) {
      const scale = clamp(rawScale, minScale, maxScale);
      newW = round3(startW * scale);
      newH = round3(startH * scale);
    } else {
      newW = round3(clamp(startW * rawScale, bounds.minW, bounds.maxW));
      newH = round3(clamp(startH * rawScale, bounds.minH, bounds.maxH));
    }
  } else {
    newW = round3(clamp(startW + signX * dxPct, bounds.minW, bounds.maxW));
    newH = round3(clamp(startH + signY * dyPct, bounds.minH, bounds.maxH));
  }

  const rawX = signX === 1 ? anchorX : anchorX - newW;
  const rawY = signY === 1 ? anchorY : anchorY - newH;
  const pos = clampPositionOnly(rawX, rawY, newW, newH);

  if (el.type === 'note') {
    const nextFontScale = round3(
      clamp(el.fontScale * (newW / startW), MIN_FONT_SCALE, MAX_FONT_SCALE)
    );
    return {
      ...el,
      x: pos.x,
      y: pos.y,
      w: newW,
      h: newH,
      fontScale: nextFontScale,
    };
  }

  return {
    ...el,
    x: pos.x,
    y: pos.y,
    w: newW,
    h: newH,
  };
}

/**
 * Resizes a Note element's box width or height from an edge handle (`n`, `e`, `s`, `w`)
 * WITHOUT altering `fontScale`, enforcing minimum readable box dimensions.
 */
export function applyNoteEdgeResize(
  el: NoteElement,
  handle: EdgeHandle,
  dxPct: number,
  dyPct: number
): NoteElement {
  const bounds = ELEMENT_SIZE_BOUNDS.note;
  let x = el.x;
  let y = el.y;
  let w = el.w;
  let h = el.h;

  switch (handle) {
    case 'e':
      w = round3(clamp(el.w + dxPct, bounds.minW, bounds.maxW));
      break;
    case 'w': {
      const rightEdge = el.x + el.w;
      w = round3(clamp(el.w - dxPct, bounds.minW, bounds.maxW));
      x = rightEdge - w;
      break;
    }
    case 's':
      h = round3(clamp(el.h + dyPct, bounds.minH, bounds.maxH));
      break;
    case 'n': {
      const bottomEdge = el.y + el.h;
      h = round3(clamp(el.h - dyPct, bounds.minH, bounds.maxH));
      y = bottomEdge - h;
      break;
    }
  }

  const pos = clampPositionOnly(x, y, w, h);
  return {
    ...el,
    x: pos.x,
    y: pos.y,
    w,
    h,
    fontScale: el.fontScale,
  };
}

/**
 * Returns the height of a single ruled note line as a percentage of the page height
 * at the given `fontScale` (synchronized with `BASE_NOTE_FONT_CQW * NOTE_LINE_HEIGHT`).
 */
export function getNoteRuledLineHeightPct(fontScale: number): number {
  const clampedScale = clamp(fontScale, MIN_FONT_SCALE, MAX_FONT_SCALE);
  return (
    BASE_NOTE_FONT_CQW *
    NOTE_LINE_HEIGHT *
    clampedScale *
    (PAGE_WIDTH / PAGE_HEIGHT)
  );
}

/**
 * Computes the auto-grown height (in page %) for a Note element when its text
 * overflows the current box. Grows in whole ruled-line increments up to
 * `94 - el.y`, and never shrinks below `el.h`.
 */
export function computeNoteAutoGrowHeight(
  el: NoteElement,
  contentHeightPx: number,
  pageHeightPx: number
): number {
  if (
    !Number.isFinite(contentHeightPx) ||
    !Number.isFinite(pageHeightPx) ||
    pageHeightPx <= 0 ||
    contentHeightPx <= 0
  ) {
    return el.h;
  }

  const requiredPct = (contentHeightPx / pageHeightPx) * 100;
  if (requiredPct <= el.h + 1e-4) {
    return el.h;
  }

  const lineStepPct = getNoteRuledLineHeightPct(el.fontScale);
  const deficitPct = requiredPct - el.h;
  const lineSteps = Math.ceil(deficitPct / lineStepPct);
  const grownH = el.h + lineSteps * lineStepPct;
  const maxAllowedH = Math.max(el.h, NOTE_BOTTOM_MARGIN_PCT - el.y);

  return round3(Math.min(grownH, maxAllowedH));
}

/**
 * Wraps an arbitrary degree value into [-180, 180].
 */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180 && deg > 0) {
    wrapped = 180;
  }
  return Object.is(wrapped, -0) ? 0 : round3(wrapped);
}

/**
 * Wraps rotation into [-180, 180] and softly snaps within +/-3 deg of
 * 0, +/-15, +/-45, +/-90, and +/-180 unless `disableSnap` is true.
 */
export function snapRotation(deg: number, disableSnap = false): number {
  const wrapped = normalizeAngle(deg);
  if (disableSnap) {
    return wrapped;
  }

  for (const target of ROTATION_SNAP_ANGLES) {
    if (Math.abs(wrapped - target) <= ROTATION_SNAP_THRESHOLD_DEG) {
      return target;
    }
  }

  return wrapped;
}

/**
 * Applies a fine rotation nudge (e.g. -5 / +5 deg on touch controls) without
 * magnetic snapping, wrapped cleanly to [-180, 180].
 */
export function nudgeRotation(deg: number, delta: number): number {
  return normalizeAngle(deg + delta);
}

/**
 * Computes scale ratio, signed rotation delta (degrees), and midpoint translation
 * from a two-finger touch gesture's start and current pointer positions.
 */
export function computePinchTwistDelta(
  p1Start: Point2D,
  p2Start: Point2D,
  p1Now: Point2D,
  p2Now: Point2D
): PinchTwistDelta {
  const startCenterX = (p1Start.x + p2Start.x) / 2;
  const startCenterY = (p1Start.y + p2Start.y) / 2;
  const nowCenterX = (p1Now.x + p2Now.x) / 2;
  const nowCenterY = (p1Now.y + p2Now.y) / 2;

  const centerDx = round3(nowCenterX - startCenterX);
  const centerDy = round3(nowCenterY - startCenterY);

  const startDx = p2Start.x - p1Start.x;
  const startDy = p2Start.y - p1Start.y;
  const nowDx = p2Now.x - p1Now.x;
  const nowDy = p2Now.y - p1Now.y;

  const startDist = Math.hypot(startDx, startDy);
  const nowDist = Math.hypot(nowDx, nowDy);

  if (startDist < 1e-6) {
    return {
      scaleRatio: 1,
      rotationDeltaDeg: 0,
      centerDx,
      centerDy,
    };
  }

  const scaleRatio = nowDist < 1e-6 ? 0 : round3(nowDist / startDist);
  const startAngleDeg = (Math.atan2(startDy, startDx) * 180) / Math.PI;
  const nowAngleDeg = (Math.atan2(nowDy, nowDx) * 180) / Math.PI;
  const rotationDeltaDeg = normalizeAngle(nowAngleDeg - startAngleDeg);

  return {
    scaleRatio,
    rotationDeltaDeg,
    centerDx,
    centerDy,
  };
}

function reorderElements(
  elements: readonly JournalElement[],
  elementId: string,
  move: (index: number, length: number) => number
): JournalElement[] {
  if (elements.length === 0) return [];

  const ordered = elements
    .map((el, index) => ({ el, index }))
    .sort((a, b) => a.el.zIndex - b.el.zIndex || a.index - b.index)
    .map((entry) => entry.el);

  const currentIdx = ordered.findIndex((el) => el.id === elementId);
  if (currentIdx !== -1) {
    const targetIdx = clamp(
      move(currentIdx, ordered.length),
      0,
      ordered.length - 1
    );
    if (targetIdx !== currentIdx) {
      const [moved] = ordered.splice(currentIdx, 1);
      ordered.splice(targetIdx, 0, moved);
    }
  }

  const zIndexById = new Map<string, number>();
  ordered.forEach((el, idx) => {
    zIndexById.set(el.id, idx + 1);
  });

  return elements.map((el) => ({
    ...el,
    zIndex: zIndexById.get(el.id) ?? el.zIndex,
  }));
}

export function normalizeZIndices(
  elements: readonly JournalElement[]
): JournalElement[] {
  return reorderElements(elements, '', (idx) => idx);
}

export function bringForward(
  elements: readonly JournalElement[],
  elementId: string
): JournalElement[] {
  return reorderElements(elements, elementId, (idx, len) =>
    Math.min(len - 1, idx + 1)
  );
}

export function sendBackward(
  elements: readonly JournalElement[],
  elementId: string
): JournalElement[] {
  return reorderElements(elements, elementId, (idx) => Math.max(0, idx - 1));
}

export function bringToFront(
  elements: readonly JournalElement[],
  elementId: string
): JournalElement[] {
  return reorderElements(elements, elementId, (_idx, len) => len - 1);
}

export function sendToBack(
  elements: readonly JournalElement[],
  elementId: string
): JournalElement[] {
  return reorderElements(elements, elementId, () => 0);
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  maxHistory = MAX_HISTORY
): HistoryState<T> {
  if (Object.is(next, history.present)) {
    return history;
  }

  const limit = Math.max(0, Math.floor(maxHistory));
  const nextPast =
    limit === 0
      ? []
      : [...history.past, history.present].slice(-limit);

  return {
    past: nextPast,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) {
    return history;
  }

  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) {
    return history;
  }

  const [next, ...restFuture] = history.future;
  return {
    past: [...history.past, history.present],
    present: next,
    future: restFuture,
  };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0;
}
