import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { CHAPTER_LIMITS } from '../config/stage';
import { firstFreeSlot } from '../domain/catalog';
import {
  createDefaultElement,
  isUpcoming,
  markUserArranged,
  type JournalDocumentV2,
  type JournalElement,
  type JournalPageDocV2,
} from '../domain/chapterDocument';

export type QuickAddRequest =
  | { kind: 'note'; text: string; title?: string }
  | { kind: 'photo'; attachmentId: string; caption?: string };

export interface QuickAddPlan {
  tripId: string;
  pageId: string;
  element: JournalElement;
}

interface Candidate {
  tripId: string;
  pageId: string;
  date: string;
  active: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function dayDates(days: readonly JournalDayDto[] | null | undefined): Map<string, string | null> {
  return new Map((days ?? []).map((d) => [d.dayId, d.date]));
}

function candidatesOf(
  trips: readonly JournalTripDto[],
  docs: ReadonlyMap<string, JournalDocumentV2>,
  today: string,
  onlyTripId: string | undefined
): Candidate[] {
  const out: Candidate[] = [];
  for (const trip of trips) {
    if (onlyTripId && trip.tripId !== onlyTripId) continue;
    const doc = docs.get(trip.tripId);
    if (!doc || !trip.activeChapter?.canEdit) continue;
    const dates = dayDates(trip.days);
    for (const page of doc.pages) {
      if (page.kind !== 'day' || page.elements.length >= CHAPTER_LIMITS.elementsPerPage) continue;
      const date = dates.get(page.dayId ?? '') ?? null;
      if (date === null || isUpcoming(date, today)) continue;
      out.push({ tripId: trip.tripId, pageId: page.id, date, active: trip.isActive === true });
    }
  }
  return out;
}

/** Today's page (the active trip first), else the latest past day in book order. */
function pickTarget(candidates: readonly Candidate[], today: string): Candidate | undefined {
  const onToday = candidates.filter((c) => c.date === today);
  if (onToday.length > 0) return onToday.find((c) => c.active) ?? onToday[0];
  let best: Candidate | undefined;
  for (const c of candidates) if (!best || c.date >= best.date) best = c;
  return best;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function build(page: JournalPageDocV2, request: QuickAddRequest): JournalElement {
  if (request.kind === 'note') {
    return createDefaultElement('note', page, {
      text: request.text,
      ...(request.title ? { title: request.title } : {}),
    });
  }
  return createDefaultElement('photo', page, {
    attachmentId: request.attachmentId,
    ...(request.caption ? { caption: request.caption } : {}),
  });
}

/** The first free slot that accepts the element, else where it already fits, else the page centre. Shared with the tray. */
export function place(page: JournalPageDocV2, element: JournalElement, kind: string): JournalElement {
  const slot = firstFreeSlot(page, kind);
  if (slot) return { ...element, x: slot.x, y: slot.y, w: slot.w, h: slot.h, rotation: 0, slotId: slot.id };
  if (!page.elements.some((other) => overlaps(element, other))) return element;
  return { ...element, x: (100 - element.w) / 2, y: (100 - element.h) / 2 };
}

interface TargetInput {
  trips: readonly JournalTripDto[];
  docs: ReadonlyMap<string, JournalDocumentV2>;
  today: string;
  tripId?: string;
}

/** The day page a quick add would land on, with what the notepad shows about it. */
export interface QuickAddTarget {
  tripId: string;
  pageId: string;
  date: string;
  dayNumber: number | null;
  title: string;
}

export function findQuickAddTarget(input: TargetInput): QuickAddTarget | null {
  const target = pickTarget(candidatesOf(input.trips, input.docs, input.today, input.tripId), input.today);
  if (!target) return null;
  const trip = input.trips.find((t) => t.tripId === target.tripId)!;
  const page = input.docs.get(target.tripId)!.pages.find((p) => p.id === target.pageId)!;
  const day = (trip.days ?? []).find((d) => d.dayId === page.dayId);
  return { tripId: target.tripId, pageId: target.pageId, date: target.date, dayNumber: page.dayNumber ?? day?.dayNumber ?? null, title: day?.title.trim() ?? '' };
}

export function planQuickAdd(input: TargetInput & { payload: QuickAddRequest }): QuickAddPlan | null {
  const target = pickTarget(candidatesOf(input.trips, input.docs, input.today, input.tripId), input.today);
  if (!target) return null;
  const page = input.docs.get(target.tripId)!.pages.find((p) => p.id === target.pageId)!;
  const element = place(page, build(page, input.payload), input.payload.kind);
  return { tripId: target.tripId, pageId: target.pageId, element };
}

/** The server cannot tell a deleted element from one that never existed, so the page is marked as the user's. */
export function applyQuickAdd(doc: JournalDocumentV2, plan: QuickAddPlan): JournalDocumentV2 {
  return {
    ...doc,
    pages: doc.pages.map((page) =>
      page.id === plan.pageId ? markUserArranged({ ...page, elements: [...page.elements, plan.element] }) : page
    ),
  };
}
