import type { StampDesignId } from './stampDesigns';

export type StampShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'polygon'; points: string }
  | { kind: 'path'; d: string };

export interface StampRule {
  x1: number;
  x2: number;
  y: number;
}

export interface FoilText {
  y: number;
  size: number;
  spacing: number;
  /** Widest the line may get before it is shrunk to fit. */
  maxWidth: number;
}

export interface FoilLayout {
  name: FoilText;
  /** Baseline of the first line; further lines follow at `lineHeight`. */
  unlock: FoilText & { lines: 1 | 2; lineHeight: number };
  press: FoilText;
}

/** Everything the ink stamp and the locked foil of one design share: the box they are drawn in, its outline, the hairline frame inside it and where the foil's words sit. */
export interface StampSilhouette {
  viewBox: { w: number; h: number };
  outline: StampShape;
  inner: StampShape;
  rules: readonly StampRule[];
  /** Extra hairlines only the foil draws. */
  foilExtras: readonly StampShape[];
  foil: FoilLayout;
}

const WAX_BLOB =
  'M65,6 C76,4 86,10 96,15 C106,20 116,28 120,40 C125,52 124,66 121,78 C118,90 112,102 101,110 C90,118 77,124 64,124 C50,124 37,118 27,110 C17,102 10,91 8,78 C5,65 6,51 11,39 C16,27 25,18 36,13 C46,8 55,8 65,6 Z';

export const STAMP_SILHOUETTES: Record<StampDesignId, StampSilhouette> = {
  visa: {
    viewBox: { w: 160, h: 104 },
    outline: { kind: 'rect', x: 3, y: 3, w: 154, h: 98, rx: 5 },
    inner: { kind: 'rect', x: 8.5, y: 8.5, w: 143, h: 87, rx: 2 },
    rules: [
      { x1: 8.5, x2: 151.5, y: 30 },
      { x1: 8.5, x2: 151.5, y: 77 },
    ],
    foilExtras: [],
    foil: {
      name: { y: 24, size: 13, spacing: 4, maxWidth: 136 },
      unlock: { y: 58, size: 17, spacing: 0, maxWidth: 136, lines: 1, lineHeight: 0 },
      press: { y: 90, size: 8.5, spacing: 2.5, maxWidth: 136 },
    },
  },
  round: {
    viewBox: { w: 140, h: 140 },
    outline: { kind: 'circle', cx: 70, cy: 70, r: 64 },
    inner: { kind: 'circle', cx: 70, cy: 70, r: 56 },
    rules: [],
    foilExtras: [{ kind: 'circle', cx: 70, cy: 70, r: 43 }],
    foil: {
      name: { y: 33, size: 10.5, spacing: 3, maxWidth: 66 },
      unlock: { y: 68, size: 18, spacing: 0, maxWidth: 74, lines: 2, lineHeight: 20 },
      press: { y: 111, size: 9.5, spacing: 2.4, maxWidth: 66 },
    },
  },
  rectangle: {
    viewBox: { w: 180, h: 118 },
    outline: { kind: 'rect', x: 5, y: 5, w: 170, h: 108, rx: 11 },
    inner: { kind: 'rect', x: 12, y: 12, w: 156, h: 94, rx: 6 },
    rules: [
      { x1: 20, x2: 160, y: 36 },
      { x1: 20, x2: 160, y: 84 },
    ],
    foilExtras: [],
    foil: {
      name: { y: 28, size: 12, spacing: 3.4, maxWidth: 138 },
      unlock: { y: 66, size: 20, spacing: 0, maxWidth: 142, lines: 1, lineHeight: 0 },
      press: { y: 99, size: 9, spacing: 2.8, maxWidth: 138 },
    },
  },
  oval: {
    viewBox: { w: 184, h: 118 },
    outline: { kind: 'ellipse', cx: 92, cy: 59, rx: 86, ry: 52 },
    inner: { kind: 'ellipse', cx: 92, cy: 59, rx: 77, ry: 44 },
    rules: [
      { x1: 24, x2: 160, y: 45 },
      { x1: 24, x2: 160, y: 74 },
    ],
    foilExtras: [],
    foil: {
      name: { y: 37, size: 10, spacing: 2.8, maxWidth: 112 },
      unlock: { y: 66, size: 16, spacing: 0, maxWidth: 124, lines: 1, lineHeight: 0 },
      press: { y: 91, size: 8, spacing: 2.2, maxWidth: 90 },
    },
  },
  diamond: {
    viewBox: { w: 160, h: 130 },
    outline: { kind: 'polygon', points: '80,5 154,65 80,125 6,65' },
    inner: { kind: 'polygon', points: '80,14 143,65 80,116 17,65' },
    rules: [
      { x1: 36, x2: 124, y: 50 },
      { x1: 36, x2: 124, y: 80 },
    ],
    foilExtras: [],
    foil: {
      name: { y: 44, size: 8.5, spacing: 2, maxWidth: 62 },
      unlock: { y: 70, size: 13, spacing: 0, maxWidth: 96, lines: 1, lineHeight: 0 },
      press: { y: 95, size: 7, spacing: 1.6, maxWidth: 50 },
    },
  },
  'wax-seal': {
    viewBox: { w: 130, h: 130 },
    outline: { kind: 'path', d: WAX_BLOB },
    inner: { kind: 'circle', cx: 65, cy: 65, r: 44 },
    rules: [],
    foilExtras: [],
    foil: {
      name: { y: 43, size: 8.5, spacing: 2.4, maxWidth: 64 },
      unlock: { y: 64, size: 14, spacing: 0, maxWidth: 62, lines: 2, lineHeight: 15 },
      press: { y: 94, size: 7.5, spacing: 1.8, maxWidth: 56 },
    },
  },
};
