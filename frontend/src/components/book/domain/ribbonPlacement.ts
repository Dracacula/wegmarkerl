import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { LeafSide } from './markerGeometry';
import { clamp } from './values';

const pct = (units: number) => (units / PAGE_W) * 100;
const round = (value: number) => Math.round(value * 100) / 100;

const RANGE = {
  left: { min: -pct(PAGE_W - RIBBON.edgePx), max: -pct(RIBBON.w + RIBBON.foldPx) },
  right: { min: pct(RIBBON.foldPx), max: pct(PAGE_W - RIBBON.edgePx - RIBBON.w) },
} as const;
const REST = { left: -pct(RIBBON.restPx + RIBBON.w), right: pct(RIBBON.restPx) } as const;

export function shownRibbonPct(x: number | undefined, side: LeafSide): number {
  if (x === undefined) return round(REST[side]);
  const onPage = side === 'left' ? (x < 0 ? x : x - 100) : x < 0 ? 100 + x : x;
  return round(clamp(onPage, RANGE[side].min, RANGE[side].max));
}

export const ribbonXAt = (offset: number, side: LeafSide): number => shownRibbonPct(offset - pct(RIBBON.w / 2) - (side === 'left' ? 100 : 0), side);

export function movedRibbonX(x: number | undefined, side: LeafSide, delta: number): number {
  return round(clamp(shownRibbonPct(x, side) + delta, RANGE[side].min, RANGE[side].max));
}

const LANE = { min: RIBBON.foldPx + RIBBON.w / 2, max: PAGE_W - RIBBON.edgePx - RIBBON.w / 2 } as const;
/** Rounding must not make a place that was just free look taken. */
const LANE_SLACK = 0.05;
const CROWDED_SHRINK = 0.7;

export function freeLane(wish: number, others: readonly number[], folded: boolean, gap: number, beyond?: { from: number; dir: 1 | -1 }): number | undefined {
  const taken = folded ? others.flatMap((at) => [at, PAGE_W - at]) : others;
  const at = Math.min(LANE.max, Math.max(LANE.min, wish));
  return [at, ...taken.flatMap((other) => [other - gap, other + gap])]
    .filter((lane) => lane >= LANE.min && lane <= LANE.max && (!beyond || (lane - beyond.from) * beyond.dir > LANE_SLACK) && taken.every((other) => Math.abs(other - lane) >= gap - LANE_SLACK))
    .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
}

export function ribbonLanes(distances: readonly number[], folded = false): number[] {
  const lanes: number[] = [];
  for (const wish of distances) {
    let gap: number = RIBBON.gap;
    let lane = freeLane(wish, lanes, folded, gap);
    while (lane === undefined) {
      gap *= CROWDED_SHRINK;
      lane = freeLane(wish, lanes, folded, gap);
    }
    lanes.push(lane);
  }
  return lanes;
}
