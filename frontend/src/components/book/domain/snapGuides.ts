import { SNAP_THRESHOLD_PCT } from '../config/editing';
import { PAGE_MARGIN_PCT } from '../config/stage';
import type { JournalPageDocV2 } from './chapterTypes';
import type { ElementRect } from './geometry';

export type Guide = {
  axis: 'x' | 'y';
  at: number;
  kind: 'margin' | 'center' | 'item-edge' | 'item-center';
};

export type ResizeEdges = { x?: 'lo' | 'hi'; y?: 'lo' | 'hi' };

const EPS = 1e-6;

export function guidesFor(page: JournalPageDocV2, movingId: string): Guide[] {
  const guides: Guide[] = [];
  for (const axis of ['x', 'y'] as const) {
    guides.push(
      { axis, at: PAGE_MARGIN_PCT, kind: 'margin' },
      { axis, at: 50, kind: 'center' },
      { axis, at: 100 - PAGE_MARGIN_PCT, kind: 'margin' },
    );
  }
  for (const el of page.elements) {
    if (el.id === movingId) continue;
    guides.push(
      { axis: 'x', at: el.x, kind: 'item-edge' },
      { axis: 'x', at: el.x + el.w, kind: 'item-edge' },
      { axis: 'x', at: el.x + el.w / 2, kind: 'item-center' },
      { axis: 'y', at: el.y, kind: 'item-edge' },
      { axis: 'y', at: el.y + el.h, kind: 'item-edge' },
      { axis: 'y', at: el.y + el.h / 2, kind: 'item-center' },
    );
  }
  return guides;
}

function snapAxis(
  lo: number,
  size: number,
  guides: readonly Guide[],
  threshold: number,
  edge: 'lo' | 'hi' | undefined,
): { lo: number; size: number } {
  const points = (l: number, s: number) =>
    edge === 'lo' ? [l] : edge === 'hi' ? [l + s] : [l, l + s / 2, l + s];

  let best: number | null = null;
  for (const g of guides) {
    for (const p of points(lo, size)) {
      const d = g.at - p;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  if (best === null) return { lo, size };
  if (edge === 'lo') return size - best > 0 ? { lo: lo + best, size: size - best } : { lo, size };
  if (edge === 'hi') return size + best > 0 ? { lo, size: size + best } : { lo, size };
  return { lo: lo + best, size };
}

/** Without `resize` the whole box moves to the nearest guide; with it only the named edges move and the box grows or shrinks. */
export function snapBox(
  box: ElementRect,
  guides: readonly Guide[],
  thresholdPct = SNAP_THRESHOLD_PCT,
  resize?: ResizeEdges,
): { box: ElementRect; hits: Guide[] } {
  const gx = guides.filter((g) => g.axis === 'x');
  const gy = guides.filter((g) => g.axis === 'y');
  const sx = snapAxis(box.x, box.w, gx, thresholdPct, resize?.x);
  const sy = snapAxis(box.y, box.h, gy, thresholdPct, resize?.y);
  const snapped: ElementRect = { x: sx.lo, y: sy.lo, w: sx.size, h: sy.size };

  const hitsOn = (list: readonly Guide[], lo: number, size: number, edge: 'lo' | 'hi' | undefined) => {
    const pts = edge === 'lo' ? [lo] : edge === 'hi' ? [lo + size] : [lo, lo + size / 2, lo + size];
    return list.filter((g) => pts.some((p) => Math.abs(g.at - p) < EPS));
  };
  const hits = [...hitsOn(gx, sx.lo, sx.size, resize?.x), ...hitsOn(gy, sy.lo, sy.size, resize?.y)];
  return { box: snapped, hits };
}
