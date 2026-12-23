export function pickNextWaiting(
  codes: readonly string[],
  cursor: number,
  activeCode: string | null
): { code: string; cursor: number } | null {
  if (codes.length === 0) return null;

  let index = cursor % codes.length;
  if (activeCode && codes.length > 1 && codes[index] === activeCode) {
    index = (index + 1) % codes.length;
  }
  return { code: codes[index], cursor: (index + 1) % codes.length };
}

export function pinsInState<P extends { code: string }>(
  pins: readonly P[],
  countriesByCode: ReadonlyMap<string, { state: string }>,
  state: string
): P[] {
  return pins.filter((pin) => countriesByCode.get(pin.code)?.state === state);
}
