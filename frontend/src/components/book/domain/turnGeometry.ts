import { FLICK_VELOCITY, FOLLOW_MS, TURN_FLATTEN_WINDOW } from '../config/motion';

export interface Point {
  x: number;
  y: number;
}
export interface PageSize {
  w: number;
  h: number;
}
export interface FoldLine {
  a: Point;
  b: Point;
}
export type Matrix6 = readonly [number, number, number, number, number, number];

const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

function pull(p: Point, anchor: Point, max: number): Point {
  const d = dist(p, anchor);
  if (d <= max) return p;
  return { x: anchor.x + ((p.x - anchor.x) / d) * max, y: anchor.y + ((p.y - anchor.y) / d) * max };
}

/** The dragged corner cannot stretch the sheet: it stays within one page width of the spine at the grab height, and within the diagonal of the opposite spine corner. */
export function clampCorner(p: Point, hinge: Point, page: PageSize): Point {
  const near = pull(p, hinge, page.w);
  return pull(near, { x: hinge.x, y: page.h - hinge.y }, Math.hypot(page.w, page.h));
}

/** The crease is the perpendicular bisector of the segment from where the corner rests to where it is held. */
export function foldLine(corner: Point, origin: Point): FoldLine {
  const dx = origin.x - corner.x;
  const dy = origin.y - corner.y;
  const d = Math.hypot(dx, dy);
  const nx = d < 1e-9 ? 1 : dx / d;
  const ny = d < 1e-9 ? 0 : dy / d;
  const m = { x: (origin.x + corner.x) / 2, y: (origin.y + corner.y) / 2 };
  return { a: { x: m.x - ny, y: m.y + nx }, b: { x: m.x + ny, y: m.y - nx } };
}

function frame(fold: FoldLine) {
  const dx = fold.a.x - fold.b.x;
  const dy = fold.a.y - fold.b.y;
  const len = Math.hypot(dx, dy) || 1;
  return { n: { x: dy / len, y: -dx / len }, m: { x: (fold.a.x + fold.b.x) / 2, y: (fold.a.y + fold.b.y) / 2 } };
}

function clipToSide(fold: FoldLine, page: PageSize, keepNegative: boolean, bleed: number): Point[] {
  const { n, m } = frame(fold);
  const [right, bottom] = [page.w + bleed, page.h + bleed];
  const rect: Point[] = [{ x: -bleed, y: -bleed }, { x: right, y: -bleed }, { x: right, y: bottom }, { x: -bleed, y: bottom }];
  const side = (p: Point) => (p.x - m.x) * n.x + (p.y - m.y) * n.y;
  const keeps = (s: number) => (keepNegative ? s <= 0 : s >= 0);
  const out: Point[] = [];
  rect.forEach((a, i) => {
    const b = rect[(i + 1) % rect.length];
    const sa = side(a);
    const sb = side(b);
    if (keeps(sa)) out.push(a);
    if (keeps(sa) !== keeps(sb)) {
      const k = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    }
  });
  return out;
}

/** The part of the page still lying flat, with `bleed` around it for what sticks out past its edges. */
export const frontClip = (fold: FoldLine, page: PageSize, bleed = 0): Point[] => clipToSide(fold, page, true, bleed);
/** The part of the page that has lifted, in the page's own coordinates (before it is mirrored over the crease). */
export const backClip = (fold: FoldLine, page: PageSize, bleed = 0): Point[] => clipToSide(fold, page, false, bleed);

/** Reflection across the crease as a CSS `matrix()`. Applying it twice gives the identity. */
export function backMatrix(fold: FoldLine): Matrix6 {
  const { n, m } = frame(fold);
  const k = 2 * (m.x * n.x + m.y * n.y);
  return [1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.y, 1 - 2 * n.y * n.y, k * n.x, k * n.y];
}

/** The crease of a sheet that has not lifted: at the free edge, with the whole page on the lying side. */
export const FLAT_FOLD = (page: PageSize): FoldLine => ({ a: { x: page.w, y: 1 }, b: { x: page.w, y: -1 } });

/**
 * A square window of side `reach` with one edge on the crease, over the side where the sheet lies. The part still lying and the
 * lifted part turned over both show through it, so the fold is cut by moving a clipping box and never repaints the page.
 */
export function foldWindow(fold: FoldLine, reach: number): { toSheet: Matrix6; fromSheet: Matrix6 } {
  const { n, m } = frame(fold);
  const u = { x: -n.x, y: -n.y };
  const t = { x: -u.y, y: u.x };
  const o = { x: m.x - (t.x * reach) / 2, y: m.y - (t.y * reach) / 2 };
  return {
    toSheet: [u.x, u.y, t.x, t.y, o.x, o.y],
    fromSheet: [u.x, t.x, u.y, t.y, -(u.x * o.x + u.y * o.y), -(t.x * o.x + t.y * o.y)],
  };
}

/** Share of the gap to the finger that a frame of `ms` closes, the same pace at 60 and 120 Hz. */
export const followShare = (ms: number) => 1 - Math.exp(-ms / FOLLOW_MS);

const smoothstep = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** How far the swing has landed, 0..1 over its last stretch: page edges and gutter shading come in by this much. */
export const turnFlatness = (progress: number) => smoothstep((progress - (1 - TURN_FLATTEN_WINDOW)) / TURN_FLATTEN_WINDOW);
/** How much depth and turn shading show: none at either flat end of the swing. */
export const turnRelief = (progress: number) => smoothstep(progress / TURN_FLATTEN_WINDOW) * (1 - turnFlatness(progress));

/** `velocityX` is signed toward completion, in px/ms. */
export function shouldComplete(progress: number, velocityX: number): boolean {
  if (Math.abs(velocityX) > FLICK_VELOCITY) return velocityX > 0;
  return progress > 0.5;
}

export const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);
export const easeInOutQuad = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

/** The open layout is two leaves wide, the closed one a single leaf: this is how far the frame sits left of its open rest position at a given board angle. */
export function coverSlideOffset(angleDeg: number, openDeg: number, pageW: number): number {
  const openness = Math.min(1, Math.max(0, Math.abs(angleDeg / openDeg)));
  return -(pageW / 2) * (1 - openness);
}
