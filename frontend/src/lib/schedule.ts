import type { RouteCalculationStatus, TravelMode } from './types';

export const MINUTES_PER_DAY = 1440;

/**
 * Structural stop input accepted by the schedule engine.
 * Compatible with `TripStopDto` both before and after `isTimeFixed` is added.
 */
export interface ScheduleStop {
  id: string;
  sortOrder: number;
  title: string;
  startTime: string | null;
  endTime: string | null;
  isTimeFixed?: boolean;
  metadataJson?: string | null;
  rowVersion?: number;
}

export interface OpeningHoursWindow {
  from: string;
  to: string;
}

export const MAX_OPENING_HOURS_WINDOWS = 3;

export type StopOpeningWarning =
  | { kind: 'before-open'; nextOpenTime: string }
  | { kind: 'midday-break'; nextOpenTime: string }
  | { kind: 'after-close'; lastCloseTime: string }
  | { kind: 'runs-past-close'; closeTime: string };

/**
 * Structural travel leg input accepted by the schedule engine.
 * Compatible with `TravelLegDto`.
 */
export interface ScheduleLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode: TravelMode;
  durationMinutes: number | null;
  departureTime: string | null;
  arrivalTime: string | null;
  routingStatus?: RouteCalculationStatus;
}

/**
 * Structural day input accepted by the schedule engine.
 * Compatible with `TripDayDto`.
 */
export interface ScheduleDay {
  id: string;
  title: string;
  stops: readonly ScheduleStop[];
  legs: readonly ScheduleLeg[];
}

export interface DayCarryOver {
  sourceDayId: string;
  sourceDayTitle: string;
  sourceStopId: string;
  sourceStopTitle: string;
  kind: 'stop' | 'leg';
  legMode?: TravelMode;
  /** Next-day clock time in minutes from midnight (0..1439) on Day N+1. */
  untilMinutes: number;
  /** Formatted "HH:mm" representation of `untilMinutes`. */
  untilTime: string;
}

export type CarryOverStatus =
  | { kind: 'ok' }
  | { kind: 'short'; shortfallMinutes: number }
  | { kind: 'free-gap'; freeMinutes: number };

export type LegScheduleStatus =
  | { kind: 'ok' }
  | { kind: 'pending' }
  | { kind: 'free-gap'; freeMinutes: number }
  | { kind: 'short'; shortfallMinutes: number }
  | { kind: 'missed-departure'; shortfallMinutes: number }
  | { kind: 'out-of-order' };

export interface StopPairConflict {
  fromStopId: string;
  toStopId: string;
  kind: 'out-of-order' | 'short';
  shortfallMinutes?: number;
}

export interface DayScheduleAnalysis {
  hasPendingRoutes: boolean;
  carryOverStatus: CarryOverStatus | null;
  legStatuses: Record<string, LegScheduleStatus>;
  stopPairConflicts: StopPairConflict[];
  stopOpeningWarnings: Record<string, StopOpeningWarning>;
  conflictCount: number;
  carryOverToNextDay: DayCarryOver | null;
}

export interface AnchorStopEdit {
  stopId: string;
  startTime: string | null;
  endTime: string | null;
  isTimeFixed?: boolean;
}

export interface ProposeDayReflowOptions {
  prevDayCarryOver?: DayCarryOver | null;
  anchorEdit?: AnchorStopEdit | null;
}

export interface ReflowStopChange {
  stopId: string;
  title: string;
  rowVersion: number;
  oldStartTime: string | null;
  oldEndTime: string | null;
  newStartTime: string;
  newEndTime: string | null;
  crossesMidnight: boolean;
}

export interface ReflowFixedAnchor {
  stopId: string;
  title: string;
  startTime: string;
  endTime: string | null;
}

export type ReflowWarning =
  | {
      kind: 'crosses-midnight';
      stopId: string;
      stopTitle: string;
      endTime: string;
    }
  | {
      kind: 'past-midnight';
      stopId: string;
      stopTitle: string;
    }
  | {
      kind: 'hits-fixed-stop';
      stopId: string;
      stopTitle: string;
      targetTitle: string;
      targetTime: string;
      shortfallMinutes: number;
    }
  | {
      kind: 'missed-departure';
      stopId: string;
      stopTitle: string;
      targetTitle: string;
      targetTime: string;
      shortfallMinutes: number;
    }
  | {
      kind: 'outside-opening-hours';
      stopId: string;
      stopTitle: string;
      warning: StopOpeningWarning;
    };

export interface DayReflowProposal {
  changes: ReflowStopChange[];
  fixedAnchors: ReflowFixedAnchor[];
  warnings: ReflowWarning[];
}

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

const CLOCK_TIME_RE = /^\s*(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*$/;

/**
 * Parses `"HH:mm"` or `"HH:mm:ss"` (optionally with fractional seconds) into
 * minutes from midnight (`0..1439`). Returns `null` for empty or invalid input.
 */
export function parseClockMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const match = CLOCK_TIME_RE.exec(t);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] !== undefined ? Number(match[3]) : 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Formats a minute offset as `"HH:mm"`, wrapping modulo 1440 (`00:00..23:59`).
 */
export function formatClockMinutes(min: number): string {
  const wrapped = ((Math.round(min) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Returns `true` when both times parse cleanly and `endTime` is strictly earlier
 * than `startTime`, indicating an overnight range that crosses midnight.
 */
export function isOvernightRange(
  startTime: string | null | undefined,
  endTime: string | null | undefined
): boolean {
  const startMin = parseClockMinutes(startTime);
  const endMin = parseClockMinutes(endTime);
  if (startMin === null || endMin === null) return false;
  return endMin < startMin;
}

/**
 * Returns the stay duration in minutes, treating `endTime < startTime` as an
 * overnight range `(1440 - start) + end`. Returns `null` if either time is missing.
 */
export function computeStopDurationMinutes(
  startTime: string | null | undefined,
  endTime: string | null | undefined
): number | null {
  const startMin = parseClockMinutes(startTime);
  const endMin = parseClockMinutes(endTime);
  if (startMin === null || endMin === null) return null;
  return endMin < startMin ? MINUTES_PER_DAY - startMin + endMin : endMin - startMin;
}

/**
 * Safely parses `openingHours` from a stop's `metadataJson`.
 * Keeps only valid `{ from, to }` pairs where both times parse cleanly and
 * `from !== to`, normalizes them to `"HH:mm"`, and caps at 3 windows.
 */
export function parseOpeningHours(
  metadataJson: string | null | undefined
): OpeningHoursWindow[] {
  if (!metadataJson) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(metadataJson);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const rawList = (parsed as { openingHours?: unknown }).openingHours;
  if (!Array.isArray(rawList)) return [];

  const result: OpeningHoursWindow[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const { from, to } = item as { from?: unknown; to?: unknown };
    if (typeof from !== 'string' || typeof to !== 'string') continue;
    const fromMin = parseClockMinutes(from);
    const toMin = parseClockMinutes(to);
    if (fromMin === null || toMin === null || fromMin === toMin) continue;
    result.push({
      from: formatClockMinutes(fromMin),
      to: formatClockMinutes(toMin),
    });
    if (result.length >= MAX_OPENING_HOURS_WINDOWS) break;
  }
  return result;
}

/**
 * Evaluates a stop's planned visit interval against its optional opening hours.
 * Returns `null` when the stop is untimed, has no opening hours, or fits fully
 * inside an opening window (including overnight windows like `18:00–02:00`).
 */
export function evaluateStopOpeningHours(
  stop: Pick<ScheduleStop, 'startTime' | 'endTime' | 'metadataJson'>,
  overrideTimes?: { startTime?: string | null; endTime?: string | null }
): StopOpeningWarning | null {
  const rawStart =
    overrideTimes && 'startTime' in overrideTimes
      ? overrideTimes.startTime
      : stop.startTime;
  const rawEnd =
    overrideTimes && 'endTime' in overrideTimes
      ? overrideTimes.endTime
      : stop.endTime;

  const startMin = parseClockMinutes(rawStart);
  if (startMin === null) return null;

  const windows = parseOpeningHours(stop.metadataJson);
  if (windows.length === 0) return null;

  const endMin = parseClockMinutes(rawEnd);
  const visitStart = startMin;
  const visitEnd =
    endMin !== null
      ? endMin < startMin
        ? endMin + MINUTES_PER_DAY
        : endMin
      : startMin;

  interface NormalizedWindow {
    from: string;
    to: string;
    fromMin: number;
    toMin: number;
    effectiveEnd: number;
  }

  interface OpenInterval {
    wStart: number;
    wEnd: number;
    closeTime: string;
  }

  const parsedWindows: NormalizedWindow[] = [];
  const intervals: OpenInterval[] = [];

  for (const w of windows) {
    const fromMin = parseClockMinutes(w.from)!;
    const toMin = parseClockMinutes(w.to)!;
    const isOvernight = toMin < fromMin;
    const effectiveEnd = isOvernight ? toMin + MINUTES_PER_DAY : toMin;
    parsedWindows.push({ from: w.from, to: w.to, fromMin, toMin, effectiveEnd });
    intervals.push({ wStart: fromMin, wEnd: effectiveEnd, closeTime: w.to });
    if (isOvernight) {
      // Previous-evening overnight tail (e.g. 18:00–02:00 covers 00:00–02:00)
      intervals.push({
        wStart: fromMin - MINUTES_PER_DAY,
        wEnd: toMin,
        closeTime: w.to,
      });
    }
  }

  // 1. Completely open if visit fits inside any normalized window.
  for (const iv of intervals) {
    if (visitStart >= iv.wStart && visitStart < iv.wEnd && visitEnd <= iv.wEnd) {
      return null;
    }
  }

  // 2. Visit starts during an open window but runs past closing time.
  let bestPastClose: OpenInterval | null = null;
  for (const iv of intervals) {
    if (visitStart >= iv.wStart && visitStart < iv.wEnd && visitEnd > iv.wEnd) {
      if (!bestPastClose || iv.wEnd > bestPastClose.wEnd) {
        bestPastClose = iv;
      }
    }
  }
  if (bestPastClose) {
    return { kind: 'runs-past-close', closeTime: bestPastClose.closeTime };
  }

  // 3. Visit starts while closed.
  const sorted = [...parsedWindows].sort((a, b) => a.fromMin - b.fromMin);
  if (visitStart < sorted[0].fromMin) {
    return { kind: 'before-open', nextOpenTime: sorted[0].from };
  }

  const nextWindow = sorted.find((w) => w.fromMin > visitStart);
  if (nextWindow) {
    return { kind: 'midday-break', nextOpenTime: nextWindow.from };
  }

  let lastWindow = sorted[sorted.length - 1];
  for (const w of sorted) {
    if (w.effectiveEnd > lastWindow.effectiveEnd) {
      lastWindow = w;
    }
  }
  return { kind: 'after-close', lastCloseTime: lastWindow.to };
}

/**
 * Returns `true` when a `LegScheduleStatus` represents a schedule conflict.
 */
export function isLegConflict(status: LegScheduleStatus | undefined): boolean {
  if (!status) return false;
  return (
    status.kind === 'short' ||
    status.kind === 'missed-departure' ||
    status.kind === 'out-of-order'
  );
}

function effectiveEndMinutes(startMin: number, endMin: number | null): number {
  if (endMin === null) return startMin;
  return endMin < startMin ? endMin + MINUTES_PER_DAY : endMin;
}

function safeTravelMinutes(durationMinutes: number | null | undefined): number {
  if (durationMinutes == null || !Number.isFinite(durationMinutes)) return 0;
  return Math.max(0, Math.round(durationMinutes));
}

function getOrderedStops<T extends ScheduleStop>(stops: readonly T[]): T[] {
  return [...stops].sort((a, b) => a.sortOrder - b.sortOrder);
}

function buildLegMap(legs: readonly ScheduleLeg[]): Map<string, ScheduleLeg> {
  const map = new Map<string, ScheduleLeg>();
  for (const leg of legs) {
    map.set(`${leg.fromStopId}\0${leg.toStopId}`, leg);
  }
  return map;
}

function getLegBetween(
  legMap: Map<string, ScheduleLeg>,
  fromStopId: string,
  toStopId: string
): ScheduleLeg | undefined {
  return legMap.get(`${fromStopId}\0${toStopId}`);
}

function isOvernightNonFlightLeg(leg: ScheduleLeg | undefined): {
  depMin: number;
  arrMin: number;
} | null {
  if (!leg || leg.mode === 'Flight') return null;
  const depMin = parseClockMinutes(leg.departureTime);
  const arrMin = parseClockMinutes(leg.arrivalTime);
  if (depMin === null || arrMin === null || arrMin >= depMin) return null;
  return { depMin, arrMin };
}

// ---------------------------------------------------------------------------
// Overnight carry-over (Day N -> Day N+1)
// ---------------------------------------------------------------------------

/**
 * Computes the read-only carry-over from Day N into Day N+1 when Day N ends
 * after midnight:
 *
 * 1. If there is a non-flight overnight leg (`arrivalTime < departureTime`)
 *    after the day's final timed stop (leading to an untimed stop or the end of
 *    the day), carries over `kind: 'leg'` with `untilMinutes = leg.arrivalMin`.
 * 2. Else if the day's final timed stop itself crosses midnight
 *    (`endTime < startTime`), carries over `kind: 'stop'` with
 *    `untilMinutes = stop.endMin`.
 * 3. Else if the final timed stop is immediately preceded (ignoring untimed
 *    stops) by a non-flight overnight leg (`arrivalTime < departureTime`), then
 *    that final timed stop runs on Day N+1 morning:
 *    - If the stop finishes strictly after the leg arrival (`stopEnd > arrMin`),
 *      carries over `kind: 'stop'` with `untilMinutes = stopEnd`.
 *    - Otherwise carries over `kind: 'leg'` with `untilMinutes = arrMin`.
 *
 * `Flight` legs with `arrivalTime < departureTime` are intentionally excluded
 * because westbound flights can land at an earlier local clock time on the same
 * calendar day without stored timezones.
 */
export function computeDayCarryOver(day: ScheduleDay): DayCarryOver | null {
  const stops = getOrderedStops(day.stops);
  if (stops.length === 0) return null;

  const legMap = buildLegMap(day.legs);

  let lastTimedIdx = -1;
  for (let i = stops.length - 1; i >= 0; i--) {
    if (parseClockMinutes(stops[i].startTime) !== null) {
      lastTimedIdx = i;
      break;
    }
  }

  // 1. Check for a non-flight overnight leg at or after the last timed stop
  //    (e.g. Stop 1 22:00–22:30 -> Night train 22:30–07:15 -> Stop 2 untimed).
  const searchFrom = Math.max(0, lastTimedIdx);
  for (let i = stops.length - 2; i >= searchFrom; i--) {
    const leg = getLegBetween(legMap, stops[i].id, stops[i + 1].id);
    const overnight = isOvernightNonFlightLeg(leg);
    if (leg && overnight) {
      const destStop = stops[i + 1];
      return {
        sourceDayId: day.id,
        sourceDayTitle: day.title,
        sourceStopId: destStop.id,
        sourceStopTitle: destStop.title,
        kind: 'leg',
        legMode: leg.mode,
        untilMinutes: overnight.arrMin,
        untilTime: formatClockMinutes(overnight.arrMin),
      };
    }
  }

  if (lastTimedIdx === -1) return null;

  const lastTimed = stops[lastTimedIdx];
  const lastStart = parseClockMinutes(lastTimed.startTime)!;
  const lastEnd = parseClockMinutes(lastTimed.endTime);

  // 2. Final timed stop itself crosses midnight (e.g. 22:00–01:00).
  if (lastEnd !== null && lastEnd < lastStart) {
    return {
      sourceDayId: day.id,
      sourceDayTitle: day.title,
      sourceStopId: lastTimed.id,
      sourceStopTitle: lastTimed.title,
      kind: 'stop',
      untilMinutes: lastEnd,
      untilTime: formatClockMinutes(lastEnd),
    };
  }

  // 3. Final timed stop is a next-morning stop immediately following an
  //    overnight non-flight leg (allowing untimed stops between the leg and it).
  let prevTimedIdx = -1;
  for (let i = lastTimedIdx - 1; i >= 0; i--) {
    if (parseClockMinutes(stops[i].startTime) !== null) {
      prevTimedIdx = i;
      break;
    }
  }
  const enterSearchStart = Math.max(0, prevTimedIdx);
  for (let i = lastTimedIdx - 1; i >= enterSearchStart; i--) {
    const leg = getLegBetween(legMap, stops[i].id, stops[i + 1].id);
    const overnight = isOvernightNonFlightLeg(leg);
    if (leg && overnight) {
      const stopEndNextDay = lastEnd ?? lastStart;
      if (stopEndNextDay > overnight.arrMin) {
        return {
          sourceDayId: day.id,
          sourceDayTitle: day.title,
          sourceStopId: lastTimed.id,
          sourceStopTitle: lastTimed.title,
          kind: 'stop',
          untilMinutes: stopEndNextDay,
          untilTime: formatClockMinutes(stopEndNextDay),
        };
      }
      const destStop = stops[i + 1];
      return {
        sourceDayId: day.id,
        sourceDayTitle: day.title,
        sourceStopId: destStop.id,
        sourceStopTitle: destStop.title,
        kind: 'leg',
        legMode: leg.mode,
        untilMinutes: overnight.arrMin,
        untilTime: formatClockMinutes(overnight.arrMin),
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Day schedule analysis
// ---------------------------------------------------------------------------

function analyzeLeg(
  leg: ScheduleLeg,
  prev: ScheduleStop,
  next: ScheduleStop
): LegScheduleStatus {
  if (leg.routingStatus === 'Pending') {
    return { kind: 'pending' };
  }

  const prevStart = parseClockMinutes(prev.startTime);
  const prevEndRaw = parseClockMinutes(prev.endTime);
  const prevEnd = prevStart !== null ? effectiveEndMinutes(prevStart, prevEndRaw) : null;
  const nextStart = parseClockMinutes(next.startTime);
  const depMin = parseClockMinutes(leg.departureTime);
  const arrMin = parseClockMinutes(leg.arrivalTime);

  // Flight boundary exception: local wall-clock times have no stored timezones,
  // so westbound flights can land at an earlier local clock time than departure.
  if (leg.mode === 'Flight') {
    if (depMin === null && arrMin === null) {
      return { kind: 'ok' };
    }
    if (depMin !== null && prevEnd !== null && prevEnd > depMin) {
      return { kind: 'missed-departure', shortfallMinutes: prevEnd - depMin };
    }
    if (arrMin !== null && nextStart !== null) {
      if (arrMin > nextStart) {
        return { kind: 'short', shortfallMinutes: arrMin - nextStart };
      }
      if (nextStart - arrMin >= 1) {
        return { kind: 'free-gap', freeMinutes: nextStart - arrMin };
      }
    }
    return { kind: 'ok' };
  }

  // Non-flight legs: check explicit departure constraint first.
  if (depMin !== null && prevEnd !== null && prevEnd > depMin) {
    return { kind: 'missed-departure', shortfallMinutes: prevEnd - depMin };
  }

  // Overnight non-flight leg (e.g. night train 22:30 -> 07:15):
  // next.startTime is on the arrival morning, so compare against raw arrMin
  // rather than flagging a bogus out-of-order conflict.
  if (depMin !== null && arrMin !== null && arrMin < depMin) {
    if (nextStart === null) {
      return { kind: 'ok' };
    }
    if (arrMin > nextStart) {
      return { kind: 'short', shortfallMinutes: arrMin - nextStart };
    }
    if (nextStart - arrMin >= 1) {
      return { kind: 'free-gap', freeMinutes: nextStart - arrMin };
    }
    return { kind: 'ok' };
  }

  if (nextStart === null) {
    return { kind: 'ok' };
  }

  // Out-of-order check when prev did not cross midnight and leg has no explicit arrival.
  if (
    prevStart !== null &&
    prevEnd !== null &&
    prevEnd < MINUTES_PER_DAY &&
    arrMin === null &&
    nextStart < prevStart
  ) {
    return { kind: 'out-of-order' };
  }

  // Compute earliest arrival at `next`.
  let earliestArrival: number | null = null;
  if (arrMin !== null) {
    earliestArrival = arrMin;
  } else if (prevEnd !== null) {
    const departAt = depMin !== null ? Math.max(prevEnd, depMin) : prevEnd;
    earliestArrival = departAt + safeTravelMinutes(leg.durationMinutes);
  } else if (depMin !== null) {
    earliestArrival = depMin + safeTravelMinutes(leg.durationMinutes);
  }

  if (earliestArrival === null) {
    return { kind: 'ok' };
  }

  if (earliestArrival > nextStart) {
    return { kind: 'short', shortfallMinutes: earliestArrival - nextStart };
  }
  if (nextStart - earliestArrival >= 1) {
    return { kind: 'free-gap', freeMinutes: nextStart - earliestArrival };
  }
  return { kind: 'ok' };
}

/**
 * Analyzes a single day's stops and legs (plus optional carry-over from Day N-1)
 * for pending routes, free gaps (`>= 1 min`), travel/chronology conflicts,
 * untimed-gap chronology conflicts, and carry-over into Day N+1.
 */
export function analyzeDaySchedule(
  day: ScheduleDay,
  prevDayCarryOver: DayCarryOver | null = null
): DayScheduleAnalysis {
  const stops = getOrderedStops(day.stops);
  const legMap = buildLegMap(day.legs);

  const hasPendingRoutes = day.legs.some((leg) => leg.routingStatus === 'Pending');

  // 1. Carry-over from Day N-1 into Day N's first timed stop.
  let carryOverStatus: CarryOverStatus | null = null;
  if (prevDayCarryOver) {
    const firstTimed = stops.find((s) => parseClockMinutes(s.startTime) !== null);
    if (firstTimed) {
      const firstStart = parseClockMinutes(firstTimed.startTime)!;
      if (firstStart < prevDayCarryOver.untilMinutes) {
        carryOverStatus = {
          kind: 'short',
          shortfallMinutes: prevDayCarryOver.untilMinutes - firstStart,
        };
      } else if (firstStart > prevDayCarryOver.untilMinutes) {
        carryOverStatus = {
          kind: 'free-gap',
          freeMinutes: firstStart - prevDayCarryOver.untilMinutes,
        };
      } else {
        carryOverStatus = { kind: 'ok' };
      }
    }
  }

  // 2. Per-leg statuses for consecutive stops.
  const legStatuses: Record<string, LegScheduleStatus> = {};
  for (let i = 0; i < stops.length - 1; i++) {
    const prev = stops[i];
    const next = stops[i + 1];
    const leg = getLegBetween(legMap, prev.id, next.id);
    if (!leg) continue;
    legStatuses[leg.id] = analyzeLeg(leg, prev, next);
  }

  // 3. Stop-pair chronology conflicts when untimed stops (or missing legs) sit
  //    between two timed stops A and C with C.start < A.end.
  const stopPairConflicts: StopPairConflict[] = [];
  const timedIndices: number[] = [];
  for (let i = 0; i < stops.length; i++) {
    if (parseClockMinutes(stops[i].startTime) !== null) {
      timedIndices.push(i);
    }
  }

  for (let t = 0; t < timedIndices.length - 1; t++) {
    const idxA = timedIndices[t];
    const idxC = timedIndices[t + 1];

    // Direct pair with an existing leg is already evaluated in legStatuses.
    if (idxC === idxA + 1 && getLegBetween(legMap, stops[idxA].id, stops[idxC].id)) {
      continue;
    }

    // Check legs spanning A -> ... -> C for flight exception, overnight legs,
    // or already-reported leg conflicts (avoid double-counting).
    let skipPair = false;
    for (let k = idxA; k < idxC; k++) {
      const leg = getLegBetween(legMap, stops[k].id, stops[k + 1].id);
      if (!leg) continue;
      if (leg.mode === 'Flight') {
        skipPair = true;
        break;
      }
      if (isOvernightNonFlightLeg(leg)) {
        skipPair = true;
        break;
      }
      if (isLegConflict(legStatuses[leg.id])) {
        skipPair = true;
        break;
      }
    }
    if (skipPair) continue;

    const stopA = stops[idxA];
    const stopC = stops[idxC];
    const startA = parseClockMinutes(stopA.startTime)!;
    const endA = effectiveEndMinutes(startA, parseClockMinutes(stopA.endTime));
    const startC = parseClockMinutes(stopC.startTime)!;

    if (endA < MINUTES_PER_DAY && startC < startA) {
      stopPairConflicts.push({
        fromStopId: stopA.id,
        toStopId: stopC.id,
        kind: 'out-of-order',
      });
    } else if (startC < endA) {
      stopPairConflicts.push({
        fromStopId: stopA.id,
        toStopId: stopC.id,
        kind: 'short',
        shortfallMinutes: endA - startC,
      });
    }
  }

  // 4. Stop opening hours warnings (kept separate from travel conflictCount).
  const stopOpeningWarnings: Record<string, StopOpeningWarning> = {};
  for (const stop of stops) {
    const openingWarning = evaluateStopOpeningHours(stop);
    if (openingWarning) {
      stopOpeningWarnings[stop.id] = openingWarning;
    }
  }

  // 5. Total conflict count.
  let conflictCount = 0;
  if (carryOverStatus?.kind === 'short') {
    conflictCount += 1;
  }
  for (const status of Object.values(legStatuses)) {
    if (isLegConflict(status)) {
      conflictCount += 1;
    }
  }
  conflictCount += stopPairConflicts.length;

  return {
    hasPendingRoutes,
    carryOverStatus,
    legStatuses,
    stopPairConflicts,
    stopOpeningWarnings,
    conflictCount,
    carryOverToNextDay: computeDayCarryOver(day),
  };
}

// ---------------------------------------------------------------------------
// Stateless Reflow Proposal ("Free Gaps Absorb Delays")
// ---------------------------------------------------------------------------

interface WorkingTimedStop {
  stopIndex: number;
  stop: ScheduleStop;
  startMin: number;
  endMin: number | null;
  durationMin: number | null;
  /** True when immutable during reflow (fixed stop OR anchorEdit stop). */
  isImmutable: boolean;
  /** True when the stop has `isTimeFixed === true` (shown in fixedAnchors). */
  isTimeFixed: boolean;
}

interface TransitionInfo {
  isDirect: boolean;
  isFlight: boolean;
  isPending: boolean;
  departureMin: number | null;
  departureTargetTitle: string;
  arrivalMin: number | null;
  travelMinutes: number;
  /** True when this transition splits flexible normalization segments. */
  isSegmentBoundary: boolean;
}

function buildTransition(
  stops: readonly ScheduleStop[],
  legMap: Map<string, ScheduleLeg>,
  fromStopIndex: number,
  toStopIndex: number
): TransitionInfo {
  const isDirect = toStopIndex === fromStopIndex + 1;
  if (isDirect) {
    const leg = getLegBetween(legMap, stops[fromStopIndex].id, stops[toStopIndex].id);
    if (!leg) {
      return {
        isDirect: true,
        isFlight: false,
        isPending: false,
        departureMin: null,
        departureTargetTitle: stops[toStopIndex].title,
        arrivalMin: null,
        travelMinutes: 0,
        isSegmentBoundary: false,
      };
    }
    const isFlight = leg.mode === 'Flight';
    const isPending = leg.routingStatus === 'Pending';
    const depMin = isPending ? null : parseClockMinutes(leg.departureTime);
    const arrMin = isPending ? null : parseClockMinutes(leg.arrivalTime);
    const travelMinutes =
      isPending || isFlight ? 0 : safeTravelMinutes(leg.durationMinutes);
    return {
      isDirect: true,
      isFlight,
      isPending,
      departureMin: depMin,
      departureTargetTitle: stops[toStopIndex].title,
      arrivalMin: arrMin,
      travelMinutes,
      isSegmentBoundary: isFlight || depMin !== null || arrMin !== null,
    };
  }

  // Indirect transition spanning one or more untimed stops.
  // Do not invent travel durations across untimed stops, but respect explicit
  // departure on the first leg, explicit arrival on the last leg with one,
  // and flight boundaries.
  let isFlight = false;
  let isPending = false;
  let departureMin: number | null = null;
  let departureTargetTitle = stops[fromStopIndex + 1].title;
  let arrivalMin: number | null = null;

  for (let k = fromStopIndex; k < toStopIndex; k++) {
    const leg = getLegBetween(legMap, stops[k].id, stops[k + 1].id);
    if (!leg) continue;
    if (leg.routingStatus === 'Pending') {
      isPending = true;
      continue;
    }
    if (leg.mode === 'Flight') {
      isFlight = true;
    }
    if (k === fromStopIndex) {
      const dep = parseClockMinutes(leg.departureTime);
      if (dep !== null) {
        departureMin = dep;
        departureTargetTitle = stops[k + 1].title;
      }
    }
    const arr = parseClockMinutes(leg.arrivalTime);
    if (arr !== null) {
      arrivalMin = arr;
    }
  }

  return {
    isDirect: false,
    isFlight,
    isPending,
    departureMin,
    departureTargetTitle,
    arrivalMin,
    travelMinutes: 0,
    isSegmentBoundary: isFlight || departureMin !== null || arrivalMin !== null,
  };
}

/**
 * Statelessly proposes minimal time adjustments to resolve schedule conflicts
 * on a day while keeping fixed stops (and an optional `anchorEdit` from the
 * time popover) immutable and letting free gaps absorb upstream delays.
 *
 * When `anchorEdit` is provided, reflow is anchored at that stop and adjusts
 * only following stops (matching "Save and adjust following").
 */
export function proposeDayReflow(
  day: ScheduleDay,
  options: ProposeDayReflowOptions = {}
): DayReflowProposal {
  const { prevDayCarryOver = null, anchorEdit = null } = options;
  const orderedStops = getOrderedStops(day.stops);
  const legMap = buildLegMap(day.legs);

  // Locate anchor stop index in orderedStops when anchorEdit is supplied.
  const anchorStopIndex = anchorEdit
    ? orderedStops.findIndex((s) => s.id === anchorEdit.stopId)
    : -1;

  // Build working timed stops list.
  const timedStops: WorkingTimedStop[] = [];
  for (let i = 0; i < orderedStops.length; i++) {
    const raw = orderedStops[i];
    const isAnchorEditStop = anchorEdit !== null && raw.id === anchorEdit.stopId;
    const effectiveStartStr = isAnchorEditStop ? anchorEdit.startTime : raw.startTime;
    const effectiveEndStr = isAnchorEditStop ? anchorEdit.endTime : raw.endTime;
    const startMin = parseClockMinutes(effectiveStartStr);
    if (startMin === null) continue;

    const endMin = parseClockMinutes(effectiveEndStr);
    const effectiveFixed = isAnchorEditStop
      ? (anchorEdit.isTimeFixed ?? Boolean(raw.isTimeFixed))
      : Boolean(raw.isTimeFixed);

    timedStops.push({
      stopIndex: i,
      stop: raw,
      startMin,
      endMin,
      durationMin: computeStopDurationMinutes(effectiveStartStr, effectiveEndStr),
      isImmutable: effectiveFixed || isAnchorEditStop,
      isTimeFixed: effectiveFixed,
    });
  }

  const changes: ReflowStopChange[] = [];
  const fixedAnchors: ReflowFixedAnchor[] = [];
  const warnings: ReflowWarning[] = [];

  if (timedStops.length === 0) {
    return { changes, fixedAnchors, warnings };
  }

  // Determine starting index in `timedStops`:
  // - Full-day reflow: start at 0 with optional prevDayCarryOver floor.
  // - Anchor-edit reflow ("Save and adjust following"): start at the anchor
  //   stop (or first timed stop strictly after anchorStopIndex if anchor was
  //   cleared to untimed), never mutating stops prior to the anchor.
  let startTimedIdx = 0;
  let initialCursor: number | null = prevDayCarryOver
    ? prevDayCarryOver.untilMinutes
    : null;

  if (anchorEdit !== null && anchorStopIndex !== -1) {
    const anchorInTimed = timedStops.findIndex((t) => t.stopIndex === anchorStopIndex);
    if (anchorInTimed !== -1) {
      startTimedIdx = anchorInTimed;
      initialCursor = null;
    } else {
      // Anchor stop was cleared to untimed; nothing downstream is pushed by it,
      // and stops before it remain untouched.
      return { changes, fixedAnchors, warnings };
    }
  }

  // Precompute transitions between consecutive timed stops in range.
  const transitions: (TransitionInfo | null)[] = new Array(timedStops.length).fill(null);
  for (let k = startTimedIdx + 1; k < timedStops.length; k++) {
    transitions[k] = buildTransition(
      orderedStops,
      legMap,
      timedStops[k - 1].stopIndex,
      timedStops[k].stopIndex
    );
  }

  // Partition flexible timed stops into segments bounded by immutable stops
  // or boundary transitions (fixed-departure/arrival or flight legs).
  const isFirstInSegment = new Array<boolean>(timedStops.length).fill(false);
  const minLaterStartInSegment = new Array<number | null>(timedStops.length).fill(null);

  let segStart = startTimedIdx;
  while (segStart < timedStops.length) {
    if (timedStops[segStart].isImmutable) {
      segStart += 1;
      continue;
    }
    // Collect maximal contiguous flexible segment [segStart .. segEnd].
    let segEnd = segStart;
    while (
      segEnd + 1 < timedStops.length &&
      !timedStops[segEnd + 1].isImmutable &&
      !transitions[segEnd + 1]?.isSegmentBoundary
    ) {
      segEnd += 1;
    }

    isFirstInSegment[segStart] = true;
    let runningMin = Number.POSITIVE_INFINITY;
    for (let j = segEnd; j >= segStart; j--) {
      if (j < segEnd) {
        minLaterStartInSegment[j] = runningMin;
      }
      if (timedStops[j].startMin < runningMin) {
        runningMin = timedStops[j].startMin;
      }
    }

    segStart = segEnd + 1;
  }

  // Forward pass ("Free Gaps Absorb Delays").
  let cursor: number | null = initialCursor;
  let prevPlacedEnd: number | null = null;
  let prevPlacedStop: WorkingTimedStop | null = null;
  let prevExcludedPastMidnight = false;

  for (let k = startTimedIdx; k < timedStops.length; k++) {
    const item = timedStops[k];
    const trans = k > startTimedIdx ? transitions[k] : null;

    // Advance cursor across the incoming transition and check missed-departure.
    let missedDepartureOnTrans = false;
    if (trans !== null && prevPlacedStop !== null && prevPlacedEnd !== null) {
      if (
        !prevExcludedPastMidnight &&
        trans.departureMin !== null &&
        prevPlacedEnd > trans.departureMin
      ) {
        missedDepartureOnTrans = true;
        warnings.push({
          kind: 'missed-departure',
          stopId: prevPlacedStop.stop.id,
          stopTitle: prevPlacedStop.stop.title,
          targetTitle: trans.departureTargetTitle,
          targetTime: formatClockMinutes(trans.departureMin),
          shortfallMinutes: prevPlacedEnd - trans.departureMin,
        });
      }

      if (trans.arrivalMin !== null) {
        cursor = trans.arrivalMin;
      } else if (trans.isFlight) {
        cursor = null;
      } else {
        const departAt =
          trans.departureMin !== null
            ? Math.max(prevPlacedEnd, trans.departureMin)
            : prevPlacedEnd;
        cursor = departAt + trans.travelMinutes;
      }
    }

    if (item.isImmutable) {
      if (item.isTimeFixed) {
        fixedAnchors.push({
          stopId: item.stop.id,
          title: item.stop.title,
          startTime: formatClockMinutes(item.startMin),
          endTime: item.endMin !== null ? formatClockMinutes(item.endMin) : null,
        });
      }

      if (anchorEdit !== null && item.stop.id === anchorEdit.stopId) {
        const anchorOpeningWarning = evaluateStopOpeningHours(item.stop, {
          startTime: formatClockMinutes(item.startMin),
          endTime: item.endMin !== null ? formatClockMinutes(item.endMin) : null,
        });
        if (anchorOpeningWarning) {
          warnings.push({
            kind: 'outside-opening-hours',
            stopId: item.stop.id,
            stopTitle: item.stop.title,
            warning: anchorOpeningWarning,
          });
        }
      }

      // Check collision against this immutable stop.
      if (k === startTimedIdx) {
        // Carry-over from Day N-1 colliding with Day N's first fixed stop.
        if (
          prevDayCarryOver &&
          cursor !== null &&
          cursor > item.startMin
        ) {
          warnings.push({
            kind: 'hits-fixed-stop',
            stopId: prevDayCarryOver.sourceStopId,
            stopTitle: prevDayCarryOver.sourceStopTitle,
            targetTitle: item.stop.title,
            targetTime: formatClockMinutes(item.startMin),
            shortfallMinutes: cursor - item.startMin,
          });
        }
      } else if (
        trans !== null &&
        prevPlacedStop !== null &&
        !prevExcludedPastMidnight &&
        !trans.isPending &&
        !(missedDepartureOnTrans && trans.arrivalMin === null) &&
        cursor !== null &&
        cursor > item.startMin
      ) {
        warnings.push({
          kind: 'hits-fixed-stop',
          stopId: prevPlacedStop.stop.id,
          stopTitle: prevPlacedStop.stop.title,
          targetTitle: item.stop.title,
          targetTime: formatClockMinutes(item.startMin),
          shortfallMinutes: cursor - item.startMin,
        });
      }

      prevPlacedEnd = effectiveEndMinutes(item.startMin, item.endMin);
      prevPlacedStop = item;
      prevExcludedPastMidnight = false;
      continue;
    }

    // Flexible timed stop.
    const minLater = minLaterStartInSegment[k];
    const isStale = minLater !== null && item.startMin > minLater;

    let targetStart: number;
    if (isStale) {
      if (isFirstInSegment[k]) {
        targetStart = Math.max(cursor ?? 0, minLater);
      } else {
        targetStart = cursor ?? item.startMin;
      }
    } else if (cursor !== null && cursor > item.startMin) {
      targetStart = cursor;
    } else {
      // Free gap absorbed any upstream shift — keep existing times.
      targetStart = item.startMin;
    }

    const targetEnd =
      item.durationMin !== null ? targetStart + item.durationMin : null;

    if (targetStart >= MINUTES_PER_DAY) {
      // Entire stop overflows past midnight: exclude from changes, keep unchanged,
      // and advance virtual end so subsequent stops in this segment also know
      // they are past midnight.
      warnings.push({
        kind: 'past-midnight',
        stopId: item.stop.id,
        stopTitle: item.stop.title,
      });
      prevPlacedEnd = targetEnd ?? targetStart;
      prevPlacedStop = item;
      prevExcludedPastMidnight = true;
      continue;
    }

    const crossesMidnight = targetEnd !== null && targetEnd >= MINUTES_PER_DAY;
    const wrappedNewEnd =
      targetEnd !== null
        ? ((targetEnd % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
        : null;
    const didChange = targetStart !== item.startMin || wrappedNewEnd !== item.endMin;

    if (didChange) {
      const newStartTime = formatClockMinutes(targetStart);
      const newEndTime = targetEnd !== null ? formatClockMinutes(targetEnd) : null;
      changes.push({
        stopId: item.stop.id,
        title: item.stop.title,
        rowVersion: item.stop.rowVersion ?? 0,
        oldStartTime: formatClockMinutes(item.startMin),
        oldEndTime: item.endMin !== null ? formatClockMinutes(item.endMin) : null,
        newStartTime,
        newEndTime,
        crossesMidnight,
      });

      if (crossesMidnight && newEndTime !== null) {
        warnings.push({
          kind: 'crosses-midnight',
          stopId: item.stop.id,
          stopTitle: item.stop.title,
          endTime: newEndTime,
        });
      }

      const openingWarning = evaluateStopOpeningHours(item.stop, {
        startTime: newStartTime,
        endTime: newEndTime,
      });
      if (openingWarning) {
        warnings.push({
          kind: 'outside-opening-hours',
          stopId: item.stop.id,
          stopTitle: item.stop.title,
          warning: openingWarning,
        });
      }
    }

    prevPlacedEnd = targetEnd ?? targetStart;
    prevPlacedStop = item;
    prevExcludedPastMidnight = false;
  }

  // Check if the last timed stop is followed by an untimed stop with an
  // explicit departure leg that the last timed stop now misses.
  if (
    prevPlacedStop !== null &&
    prevPlacedEnd !== null &&
    !prevExcludedPastMidnight &&
    prevPlacedStop.stopIndex < orderedStops.length - 1
  ) {
    const nextStop = orderedStops[prevPlacedStop.stopIndex + 1];
    const trailingLeg = getLegBetween(legMap, prevPlacedStop.stop.id, nextStop.id);
    if (trailingLeg && trailingLeg.routingStatus !== 'Pending') {
      const depMin = parseClockMinutes(trailingLeg.departureTime);
      if (depMin !== null && prevPlacedEnd > depMin) {
        warnings.push({
          kind: 'missed-departure',
          stopId: prevPlacedStop.stop.id,
          stopTitle: prevPlacedStop.stop.title,
          targetTitle: nextStop.title,
          targetTime: formatClockMinutes(depMin),
          shortfallMinutes: prevPlacedEnd - depMin,
        });
      }
    }
  }

  return { changes, fixedAnchors, warnings };
}
