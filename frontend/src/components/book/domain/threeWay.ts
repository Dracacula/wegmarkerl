import { isRecord } from './values';

/** Whose value stands when both sides changed the same thing. */
export type Preferred = 'mine' | 'theirs';

export interface Sides<T> {
  base: T | undefined;
  mine: T | undefined;
  theirs: T | undefined;
}

type Fields = Record<string, unknown>;
type FieldMerge = (sides: Sides<unknown>, prefer: Preferred) => unknown;

/** A missing field, `undefined` and `null` all mean "not set". */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b) || (a ?? null) === (b ?? null)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((entry, i) => sameValue(entry, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  return Object.keys({ ...a, ...b }).every((key) => sameValue(a[key], b[key]));
}

export function pick<T>({ base, mine, theirs }: { base: T; mine: T; theirs: T }, prefer: Preferred): T {
  if (sameValue(mine, base)) return theirs;
  if (sameValue(theirs, base)) return mine;
  return prefer === 'mine' ? mine : theirs;
}

/** Each field counts on its own, except the ones of a group, which always come from one side together. */
export function mergeFields(sides: Sides<object>, prefer: Preferred, groups: readonly (readonly string[])[] = [], special: Readonly<Record<string, FieldMerge>> = {}): Fields {
  const [base, mine, theirs] = [sides.base ?? {}, sides.mine ?? {}, sides.theirs ?? {}] as [Fields, Fields, Fields];
  const grouped = new Set(groups.flat());
  const singles = Object.keys({ ...theirs, ...mine }).filter((key) => !grouped.has(key));
  const result: Fields = {};
  for (const keys of [...singles.map((key) => [key]), ...groups]) {
    const part = (side: Fields) => Object.fromEntries(keys.map((key) => [key, side[key]]));
    const [key] = keys;
    const merged = keys.length === 1 && special[key] ? { [key]: special[key]({ base: base[key], mine: mine[key], theirs: theirs[key] }, prefer) } : pick({ base: part(base), mine: part(mine), theirs: part(theirs) }, prefer);
    for (const name of keys) if (merged[name] !== undefined) result[name] = merged[name];
  }
  return result;
}

/** The order of the side that changed it; entries only the other side has go behind the one they followed there. */
export function mergeOrder({ base, mine, theirs }: Record<keyof Sides<unknown>, readonly string[]>, alive: ReadonlySet<string>, prefer: Preferred): string[] {
  const reordered = (side: readonly string[]) => {
    const [inBase, inSide] = [new Set(base), new Set(side)];
    return !sameValue(base.filter((id) => inSide.has(id)), side.filter((id) => inBase.has(id)));
  };
  const spineIsMine = reordered(mine) && (prefer === 'mine' || !reordered(theirs));
  const [spine, other] = spineIsMine ? [mine, theirs] : [theirs, mine];
  const order = spine.filter((id) => alive.has(id));
  other.forEach((id, at) => {
    if (!alive.has(id) || order.includes(id)) return;
    const before = other.slice(0, at).filter((candidate) => order.includes(candidate)).pop();
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return order;
}

/** What one side deleted stays only when the other side changed it. */
export function mergeKeyed<T>(sides: Sides<readonly T[]>, keyOf: (entry: T) => string, mergeEntry: (entry: { base: T | undefined; mine: T; theirs: T }) => T, prefer: Preferred): T[] {
  const lists = { base: sides.base ?? [], mine: sides.mine ?? [], theirs: sides.theirs ?? [] };
  const maps = { base: new Map(lists.base.map((e) => [keyOf(e), e])), mine: new Map(lists.mine.map((e) => [keyOf(e), e])), theirs: new Map(lists.theirs.map((e) => [keyOf(e), e])) };
  const result = new Map<string, T>();
  for (const key of new Set([...maps.theirs.keys(), ...maps.mine.keys()])) {
    const [base, mine, theirs] = [maps.base.get(key), maps.mine.get(key), maps.theirs.get(key)];
    if (mine !== undefined && theirs !== undefined) result.set(key, mergeEntry({ base, mine, theirs }));
    else {
      const only = (mine ?? theirs) as T;
      if (base === undefined || !sameValue(only, base)) result.set(key, only);
    }
  }
  const keys = { base: lists.base.map(keyOf), mine: lists.mine.map(keyOf), theirs: lists.theirs.map(keyOf) };
  return mergeOrder(keys, new Set(result.keys()), prefer).map((key) => result.get(key)!);
}

export function mergeSet(base: readonly string[], mine: readonly string[], theirs: readonly string[]): string[] {
  const added = mine.filter((key) => !base.includes(key) && !theirs.includes(key));
  return [...theirs.filter((key) => mine.includes(key) || !base.includes(key)), ...added];
}

const idOf = (entry: unknown): unknown => (isRecord(entry) ? entry.id : undefined);

/** `next` with every part that equals `live` replaced by the part of `live`, so memoised views stay as they are. */
export function reuseUnchanged<T>(next: T, live: T): T {
  if (sameValue(next, live)) return live;
  if (Array.isArray(next) && Array.isArray(live)) {
    const byId = new Map(live.map((entry) => [idOf(entry), entry]));
    return next.map((entry) => (idOf(entry) !== undefined && byId.has(idOf(entry)) ? reuseUnchanged(entry, byId.get(idOf(entry))) : entry)) as T;
  }
  if (isRecord(next) && isRecord(live)) return Object.fromEntries(Object.entries(next).map(([key, value]) => [key, key in live ? reuseUnchanged(value, live[key]) : value])) as T;
  return next;
}
