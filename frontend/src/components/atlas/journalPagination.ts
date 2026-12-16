import type { JournalStopDto, JournalTripDto } from '@/lib/types';
import { getCountryName } from './atlasMath';
import {
  parseJournalDocument,
  type JournalDocumentV1,
  type JournalElement,
  type JournalPageDoc,
} from './journalDocument';

export const MAX_STORY_STOPS = 8;
export const PHOTOS_PER_PAGE = 3;
export const MAX_JOURNAL_NOTE_LENGTH = 4000;

const SPREAD_TOTAL_LINES = 16;
const SPREAD_HEADER_LINES = 2;
const SPREAD_GAP_LINES = 1;
const SPREAD_NOTES_LABEL_LINES = 2;
const MIN_STORY_LINE_BUDGET = 2;
const STORY_CHARS_PER_LINE = 46;

export type JournalPage =
  | { kind: 'title'; pageNumber: number }
  | { kind: 'toc'; pageNumber: number }
  | {
      kind: 'chapter-page';
      pageNumber: number;
      tripIndex: number;
      tripId: string;
      chapterPageIndex: number;
      pageDoc: JournalPageDoc;
      isChapterStart: boolean;
      isChapterOpenerRight: boolean;
    }
  | {
      kind: 'chapter-padding';
      pageNumber: number;
      tripIndex: number;
      tripId: string;
    };

export interface JournalNoteSplit {
  storyText: string;
  overflowText: string;
  hasOverflow: boolean;
  storyLineBudget: number;
}

export interface StoryStopsSlice {
  visible: JournalStopDto[];
  overflowCount: number;
}

export interface JournalYearRange {
  minYear: number;
  maxYear: number;
}

interface LineRange {
  start: number;
  end: number;
}

function wrapParagraphRanges(paragraph: string, maxChars: number): LineRange[] {
  if (paragraph.length === 0) {
    return [{ start: 0, end: 0 }];
  }

  const ranges: LineRange[] = [];
  let pos = 0;
  const len = paragraph.length;

  while (pos < len) {
    if (len - pos <= maxChars) {
      ranges.push({ start: pos, end: len });
      break;
    }

    let breakAt = -1;
    for (let i = pos + maxChars; i > pos; i--) {
      if (paragraph[i] === ' ' || paragraph[i] === '\t') {
        breakAt = i;
        break;
      }
    }

    if (breakAt > pos) {
      let lineEnd = breakAt;
      while (
        lineEnd > pos &&
        (paragraph[lineEnd - 1] === ' ' || paragraph[lineEnd - 1] === '\t')
      ) {
        lineEnd--;
      }
      ranges.push({ start: pos, end: lineEnd });

      let nextPos = breakAt + 1;
      while (
        nextPos < len &&
        (paragraph[nextPos] === ' ' || paragraph[nextPos] === '\t')
      ) {
        nextPos++;
      }
      pos = nextPos;
    } else {
      ranges.push({ start: pos, end: pos + maxChars });
      pos += maxChars;
    }
  }

  return ranges;
}

export function splitJournalNote(
  note: string,
  stopCount: number,
  _isSingle?: boolean
): JournalNoteSplit {
  const safeStopCount =
    Number.isFinite(stopCount) && stopCount > 0 ? Math.floor(stopCount) : 0;
  const stopRows =
    Math.min(safeStopCount, MAX_STORY_STOPS) +
    (safeStopCount > MAX_STORY_STOPS ? 1 : 0);
  const fixedLines =
    SPREAD_HEADER_LINES + SPREAD_GAP_LINES + SPREAD_NOTES_LABEL_LINES;
  const storyLineBudget = Math.max(
    MIN_STORY_LINE_BUDGET,
    SPREAD_TOTAL_LINES - fixedLines - stopRows
  );

  const normalized = note.replace(/\r\n?/g, '\n');
  if (normalized.length === 0) {
    return {
      storyText: '',
      overflowText: '',
      hasOverflow: false,
      storyLineBudget,
    };
  }

  const paragraphs = normalized.split('\n');
  const storyParts: string[] = [];
  const overflowParts: string[] = [];
  let remaining = storyLineBudget;

  for (const para of paragraphs) {
    if (remaining <= 0) {
      overflowParts.push(para);
      continue;
    }

    const lines = wrapParagraphRanges(para, STORY_CHARS_PER_LINE);
    if (lines.length <= remaining) {
      storyParts.push(para);
      remaining -= lines.length;
    } else {
      const splitLine = lines[remaining - 1];
      const nextLine = lines[remaining];
      storyParts.push(para.slice(0, splitLine.end));
      overflowParts.push(para.slice(nextLine.start));
      remaining = 0;
    }
  }

  if (overflowParts.length === 0) {
    return {
      storyText: normalized,
      overflowText: '',
      hasOverflow: false,
      storyLineBudget,
    };
  }

  const storyText = storyParts.join('\n');
  const overflowText = overflowParts.join('\n');

  if (overflowText.trim().length === 0) {
    return {
      storyText,
      overflowText: '',
      hasOverflow: false,
      storyLineBudget,
    };
  }

  return {
    storyText,
    overflowText,
    hasOverflow: true,
    storyLineBudget,
  };
}

/**
 * Synthesizes a clean 2-page scrapbook intro spread when a trip DTO does not carry
 * a persisted `activeChapter.documentJson` (e.g. legacy fixtures or before first load).
 */
export function buildFallbackChapterDocument(
  trip: JournalTripDto
): JournalDocumentV1 {
  const firstDay =
    trip.days?.find((d) => d.kind === 'Day') ?? trip.days?.[0] ?? null;

  const leftElements: JournalElement[] = [
    {
      id: `fallback-map-${trip.tripId}`,
      type: 'map',
      x: 8,
      y: 12,
      w: 84,
      h: 52,
      rotation: 0,
      zIndex: 1,
      style: 'taped',
    },
  ];

  if (trip.countries.length > 0) {
    leftElements.push({
      id: `fallback-stamp-${trip.tripId}`,
      type: 'stamp',
      x: 56,
      y: 56,
      w: 34,
      h: 18,
      rotation: -2,
      zIndex: 2,
      countryCode: null,
    });
  }

  const rightElements: JournalElement[] = [
    {
      id: `fallback-stops-${trip.tripId}`,
      type: 'stops',
      x: 8,
      y: 16,
      w: trip.images.length > 0 ? 50 : 84,
      h: 32,
      rotation: 0,
      zIndex: 1,
      scope: 'all',
      dayId: null,
      dayNumber: null,
    },
  ];

  if (trip.images.length > 0) {
    rightElements.push({
      id: `fallback-gallery-${trip.tripId}`,
      type: 'gallery',
      x: 60,
      y: 16,
      w: 32,
      h: 28,
      rotation: 0,
      zIndex: 2,
      scope: 'all',
      dayId: null,
      dayNumber: null,
    });
  }

  rightElements.push({
    id: `fallback-note-${trip.tripId}`,
    type: 'note',
    x: 8,
    y: 52,
    w: 84,
    h: 34,
    rotation: 0,
    zIndex: 3,
    text: trip.note ?? '',
    fontScale: 1.0,
  });

  return {
    version: 1,
    generatedDayKeys: ['intro'],
    pages: [
      {
        id: `fallback-page-0-${trip.tripId}`,
        dayId: firstDay?.dayId ?? null,
        dayNumber: firstDay?.dayNumber ?? null,
        elements: leftElements,
      },
      {
        id: `fallback-page-1-${trip.tripId}`,
        dayId: firstDay?.dayId ?? null,
        dayNumber: firstDay?.dayNumber ?? null,
        elements: rightElements,
      },
    ],
  };
}

export function resolveTripChapterDocument(
  trip: JournalTripDto,
  documentOverrides?: ReadonlyMap<string, JournalDocumentV1>
): JournalDocumentV1 {
  const override = documentOverrides?.get(trip.tripId);
  if (override) {
    return override;
  }
  const rawJson = trip.activeChapter?.documentJson;
  if (rawJson && rawJson.trim().length > 0) {
    const parsed = parseJournalDocument(rawJson);
    if (parsed.pages.length > 0) {
      return parsed;
    }
  }
  return buildFallbackChapterDocument(trip);
}

type DistributiveOmit<T, K extends keyof T> = T extends unknown
  ? Omit<T, K>
  : never;

/**
 * Builds the flat sequence of journal pages across all started trips:
 * - Page 0: Title, Page 1: Contents (1-based pageNumber = index + 1)
 * - Each trip chapter always starts on an even 0-based index (left page in a 2-page spread),
 *   rendering its `JournalPageDoc` pages plus a quiet right-hand `chapter-padding` leaf
 *   whenever the chapter has an odd number of pages.
 */
export function buildJournalPages(
  trips: readonly JournalTripDto[],
  documentOverrides?: ReadonlyMap<string, JournalDocumentV1>
): JournalPage[] {
  const pages: JournalPage[] = [
    { kind: 'title', pageNumber: 1 },
    { kind: 'toc', pageNumber: 2 },
  ];

  const pushPage = (page: DistributiveOmit<JournalPage, 'pageNumber'>): void => {
    pages.push({
      ...page,
      pageNumber: pages.length + 1,
    } as JournalPage);
  };

  for (let tripIndex = 0; tripIndex < trips.length; tripIndex++) {
    const trip = trips[tripIndex];
    const doc = resolveTripChapterDocument(trip, documentOverrides);
    const chapterPages: JournalPageDoc[] =
      doc.pages.length > 0
        ? doc.pages
        : [{ id: `empty-${trip.tripId}`, elements: [] }];

    for (let i = 0; i < chapterPages.length; i++) {
      pushPage({
        kind: 'chapter-page',
        tripIndex,
        tripId: trip.tripId,
        chapterPageIndex: i,
        pageDoc: chapterPages[i],
        isChapterStart: i === 0,
        isChapterOpenerRight: i === 1 || (chapterPages.length === 1 && i === 0),
      });
    }

    if (chapterPages.length % 2 === 1) {
      pushPage({
        kind: 'chapter-padding',
        tripIndex,
        tripId: trip.tripId,
      });
    }
  }

  return pages;
}

/**
 * Builds a single-chapter page sequence for public `ShareScopeType.Journal` or
 * `IncludeJournal` shared views (no Title/TOC cover pages; opens directly on the chapter).
 */
export function buildSingleChapterPages(
  trip: JournalTripDto,
  doc: JournalDocumentV1
): JournalPage[] {
  const pages: JournalPage[] = [];
  const chapterPages: JournalPageDoc[] =
    doc.pages.length > 0
      ? doc.pages
      : [{ id: `empty-${trip.tripId}`, elements: [] }];

  for (let i = 0; i < chapterPages.length; i++) {
    pages.push({
      kind: 'chapter-page',
      pageNumber: i + 1,
      tripIndex: 0,
      tripId: trip.tripId,
      chapterPageIndex: i,
      pageDoc: chapterPages[i],
      isChapterStart: i === 0,
      isChapterOpenerRight: i === 1 || (chapterPages.length === 1 && i === 0),
    });
  }

  if (chapterPages.length % 2 === 1) {
    pages.push({
      kind: 'chapter-padding',
      pageNumber: pages.length + 1,
      tripIndex: 0,
      tripId: trip.tripId,
    });
  }

  return pages;
}

export function getStoryStops(stops: readonly JournalStopDto[]): StoryStopsSlice {
  if (stops.length <= MAX_STORY_STOPS) {
    return { visible: [...stops], overflowCount: 0 };
  }
  return {
    visible: stops.slice(0, MAX_STORY_STOPS),
    overflowCount: stops.length - MAX_STORY_STOPS,
  };
}

export function findTripFirstPageIndex(
  pages: readonly JournalPage[],
  tripId: string
): number {
  return pages.findIndex((page) => 'tripId' in page && page.tripId === tripId);
}

function parseIsoYear(value: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return year;
}

export function computeJournalYearRange(
  trips: readonly Pick<JournalTripDto, 'startDate' | 'endDate'>[]
): JournalYearRange | null {
  let minYear = Infinity;
  let maxYear = -Infinity;

  for (const trip of trips) {
    const startYear = parseIsoYear(trip.startDate);
    if (startYear !== null) {
      if (startYear < minYear) minYear = startYear;
      if (startYear > maxYear) maxYear = startYear;
    }
    const endYear = parseIsoYear(trip.endDate);
    if (endYear !== null) {
      if (endYear < minYear) minYear = endYear;
      if (endYear > maxYear) maxYear = endYear;
    }
  }

  if (!Number.isFinite(minYear) || !Number.isFinite(maxYear)) {
    return null;
  }
  return { minYear, maxYear };
}

export function isTripUnderFoil(trip: Pick<JournalTripDto, 'countries'>): boolean {
  return trip.countries.some((c) => c.state === 'UnderFoil');
}

export function getFirstUnderFoilCountry(
  trip: Pick<JournalTripDto, 'countries'>
): string | null {
  const found = trip.countries.find((c) => c.state === 'UnderFoil');
  return found ? found.code : null;
}

const listFormatterCache = new Map<string, Intl.ListFormat | null>();

function getListFormatter(locale: string): Intl.ListFormat | null {
  const key = locale || 'en';
  if (listFormatterCache.has(key)) {
    return listFormatterCache.get(key) ?? null;
  }
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function') {
      const formatter = new Intl.ListFormat(key, {
        style: 'long',
        type: 'conjunction',
      });
      listFormatterCache.set(key, formatter);
      return formatter;
    }
  } catch {
    // Fall back to comma separation if locale is unsupported.
  }
  listFormatterCache.set(key, null);
  return null;
}

export function formatJournalCountryList(
  codes: readonly string[],
  locale: string
): string {
  const names = codes
    .map((code) => getCountryName(code, locale))
    .filter((name) => name.length > 0);

  if (names.length === 0) return '';
  if (names.length === 1) return names[0];

  const formatter = getListFormatter(locale);
  if (formatter) {
    try {
      return formatter.format(names);
    } catch {
      return names.join(', ');
    }
  }
  return names.join(', ');
}
