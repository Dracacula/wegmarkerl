/** What a box shows of a content that is too long for it. `clip` is the height of the whole rows, `zone` the room below them for the line that counts the rest. */
export interface Fit {
  readonly shown: number;
  readonly total: number;
  readonly bottoms: readonly number[];
  readonly clip: number;
  readonly zone: number;
}

const ROUNDING_PX = 1;

interface RowsInput {
  /** Lower edge of every drawn row, from the top of the content. */
  bottoms: readonly number[];
  /** All rows there are, also the ones that were not drawn. */
  total: number;
  gap: number;
  pad: number;
  more: number;
  room: number;
}

/** `null` when everything fits. */
export function fitRows({ bottoms, total, gap, pad, more, room }: RowsInput): Fit | null {
  if (bottoms.length === 0) return null;
  const limit = room + ROUNDING_PX;
  if (bottoms.length >= total && bottoms[bottoms.length - 1] + pad <= limit) return null;
  let shown = 0;
  while (shown < bottoms.length && bottoms[shown] + pad + gap + more <= limit) shown++;
  return { shown, total, bottoms, clip: shown > 0 ? bottoms[shown - 1] + pad : 0, zone: shown > 0 ? gap + more : more };
}

interface LinesInput {
  total: number;
  fitting: number;
  line: number;
  /** The last line is given to the count of the rest. */
  more: boolean;
  isBlank(line: number): boolean;
}

/** `null` when everything fits. One line of text says more than a count alone, so a box for a single line has no count. */
export function fitLines({ total, fitting, line, more, isBlank }: LinesInput): Fit | null {
  if (total <= fitting) return null;
  const counts = more && fitting > 1;
  let shown = counts ? fitting - 1 : fitting;
  if (counts && shown > 1 && isBlank(shown)) shown--;
  const bottoms = Array.from({ length: total }, (_, i) => (i + 1) * line);
  return { shown, total, bottoms, clip: shown * line, zone: counts ? line : 0 };
}

export function leftBelow({ bottoms, total, clip }: Fit, scrolled: number): number {
  const edge = scrolled + clip + ROUNDING_PX;
  return total - bottoms.filter((bottom) => bottom <= edge).length;
}

export const sameFit = (a: Fit | null, b: Fit | null): boolean =>
  a === b || (a !== null && b !== null && a.shown === b.shown && a.total === b.total && a.clip === b.clip && a.zone === b.zone && a.bottoms.length === b.bottoms.length && a.bottoms.every((bottom, i) => bottom === b.bottoms[i]));
