import { describe, expect, it } from 'vitest';
import type {
  JournalImageDto,
  JournalStopDto,
  JournalTripDto,
} from '@/lib/types';
import {
  MAX_JOURNAL_NOTE_LENGTH,
  MAX_STORY_STOPS,
  PHOTOS_PER_PAGE,
  buildJournalPages,
  computeJournalYearRange,
  findTripFirstPageIndex,
  formatJournalCountryList,
  getFirstUnderFoilCountry,
  getStoryStops,
  isTripUnderFoil,
  splitJournalNote,
} from './journalPagination';

function makeStops(count: number): JournalStopDto[] {
  return Array.from({ length: count }, (_, i) => ({
    title: `Stop ${i + 1}`,
    countryCode: 'AT',
    latitude: 47.0 + i * 0.1,
    longitude: 15.0 + i * 0.1,
  }));
}

function makeImages(count: number): JournalImageDto[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `img-${i + 1}`,
    label: `Photo ${i + 1}`,
  }));
}

function makeTrip(overrides: Partial<JournalTripDto> = {}): JournalTripDto {
  return {
    tripId: overrides.tripId ?? 'trip-1',
    title: overrides.title ?? 'Alpine Autumn',
    startDate: overrides.startDate !== undefined ? overrides.startDate : '2026-09-10',
    endDate: overrides.endDate !== undefined ? overrides.endDate : '2026-09-14',
    countries: overrides.countries ?? [
      { code: 'AT', state: 'Scratched', isFirstVisit: true },
    ],
    stops: overrides.stops ?? makeStops(3),
    note: overrides.note ?? '',
    imageAttachmentIds:
      overrides.imageAttachmentIds ??
      (overrides.images ? overrides.images.map((img) => img.id) : []),
    images: overrides.images ?? [],
    canUploadPhotos: overrides.canUploadPhotos ?? true,
  };
}

describe('journalPagination constants', () => {
  it('exposes spec constants', () => {
    expect(MAX_STORY_STOPS).toBe(8);
    expect(PHOTOS_PER_PAGE).toBe(3);
    expect(MAX_JOURNAL_NOTE_LENGTH).toBe(2000);
  });
});

describe('buildJournalPages', () => {
  it('returns [title, toc] for empty trips', () => {
    const pages = buildJournalPages([]);
    expect(pages).toEqual([
      { kind: 'title', pageNumber: 1 },
      { kind: 'toc', pageNumber: 2 },
    ]);
  });

  it('produces [map, story] starting at even index 2 for 1 trip with no photos and short note', () => {
    const trip = makeTrip({ tripId: 't1', note: 'Crisp mountain air.' });
    const pages = buildJournalPages([trip]);

    expect(pages).toEqual([
      { kind: 'title', pageNumber: 1 },
      { kind: 'toc', pageNumber: 2 },
      { kind: 'map', pageNumber: 3, tripIndex: 0, tripId: 't1' },
      { kind: 'story', pageNumber: 4, tripIndex: 0, tripId: 't1' },
    ]);
    expect(findTripFirstPageIndex(pages, 't1')).toBe(2);
    expect(findTripFirstPageIndex(pages, 't1') % 2).toBe(0);
  });

  it.each([
    {
      photoCount: 1,
      expectedPhotoSlices: [{ offset: 0, count: 1, isLast: true }],
      expectedNotesFlags: [false],
      expectedTripPages: 4,
    },
    {
      photoCount: 3,
      expectedPhotoSlices: [{ offset: 0, count: 3, isLast: true }],
      expectedNotesFlags: [false],
      expectedTripPages: 4,
    },
    {
      photoCount: 4,
      expectedPhotoSlices: [
        { offset: 0, count: 3, isLast: false },
        { offset: 3, count: 1, isLast: true },
      ],
      expectedNotesFlags: [false, true],
      expectedTripPages: 6,
    },
    {
      photoCount: 6,
      expectedPhotoSlices: [
        { offset: 0, count: 3, isLast: false },
        { offset: 3, count: 3, isLast: true },
      ],
      expectedNotesFlags: [false, true],
      expectedTripPages: 6,
    },
    {
      photoCount: 7,
      expectedPhotoSlices: [
        { offset: 0, count: 3, isLast: false },
        { offset: 3, count: 3, isLast: false },
        { offset: 6, count: 1, isLast: true },
      ],
      expectedNotesFlags: [false],
      expectedTripPages: 6,
    },
  ])(
    'chunks $photoCount photos into 3-per-page with Notes and even trip page count so next trip starts on even index',
    ({ photoCount, expectedPhotoSlices, expectedNotesFlags, expectedTripPages }) => {
      const trip1 = makeTrip({
        tripId: 't1',
        images: makeImages(photoCount),
        note: 'Short note.',
      });
      const trip2 = makeTrip({
        tripId: 't2',
        images: [],
        note: '',
      });

      const pages = buildJournalPages([trip1, trip2]);

      // Sequential 1-based page numbers everywhere.
      expect(pages.map((p) => p.pageNumber)).toEqual(
        pages.map((_, idx) => idx + 1)
      );

      const t1Pages = pages.filter((p) => 'tripId' in p && p.tripId === 't1');
      expect(t1Pages).toHaveLength(expectedTripPages);
      expect(t1Pages.length % 2).toBe(0);

      const photoPages = t1Pages.filter((p) => p.kind === 'photos');
      expect(
        photoPages.map((p) => ({
          offset: p.photoOffset,
          count: p.photoCount,
          isLast: p.isLastPhotoPage,
        }))
      ).toEqual(expectedPhotoSlices);

      const notesPages = t1Pages.filter((p) => p.kind === 'notes');
      expect(notesPages.map((p) => p.isPadding)).toEqual(expectedNotesFlags);

      const t2Start = findTripFirstPageIndex(pages, 't2');
      expect(t2Start).toBe(2 + expectedTripPages);
      expect(t2Start % 2).toBe(0);
      expect(pages[t2Start].kind).toBe('map');
    }
  );

  it('adds Notes + padding page when 0 photos and note overflows Story, keeping next trip on even index', () => {
    const longNote = Array.from({ length: 12 }, (_, i) => `Journal line ${i + 1}`).join('\n');
    const trip1 = makeTrip({
      tripId: 't-overflow',
      stops: makeStops(6),
      images: [],
      note: longNote,
    });
    const trip2 = makeTrip({ tripId: 't-next' });

    const pages = buildJournalPages([trip1, trip2]);
    const t1Pages = pages.filter((p) => 'tripId' in p && p.tripId === 't-overflow');

    expect(t1Pages.map((p) => p.kind)).toEqual(['map', 'story', 'notes', 'notes']);
    const notesPages = t1Pages.filter((p) => p.kind === 'notes');
    expect(notesPages.map((p) => p.isPadding)).toEqual([false, true]);

    const t2Start = findTripFirstPageIndex(pages, 't-next');
    expect(t2Start).toBe(6);
    expect(t2Start % 2).toBe(0);
  });

  it('applies noteOverrides dynamically without mutating input trips', () => {
    const trip = makeTrip({
      tripId: 't-draft',
      stops: makeStops(8),
      images: [],
      note: 'Short saved note',
    });

    const basePages = buildJournalPages([trip]);
    expect(basePages).toHaveLength(4); // title, toc, map, story

    const overrides = new Map<string, string>([
      ['t-draft', 'Line 1\nLine 2\nLine 3\nLine 4\nLine 5'],
    ]);
    const draftPages = buildJournalPages([trip], overrides);

    expect(draftPages).toHaveLength(6); // title, toc, map, story, notes, notes(padding)
    expect(trip.note).toBe('Short saved note');

    // Clearing via override shrinks back to 2 trip pages.
    const clearedPages = buildJournalPages([trip], new Map([['t-draft', '']]));
    expect(clearedPages).toHaveLength(4);
  });

  it('returns -1 from findTripFirstPageIndex for unknown tripId', () => {
    const pages = buildJournalPages([makeTrip({ tripId: 't1' })]);
    expect(findTripFirstPageIndex(pages, 'missing')).toBe(-1);
  });
});

describe('splitJournalNote', () => {
  it('computes canonical storyLineBudget independent of isSingle flag', () => {
    const spread0 = splitJournalNote('', 0, false);
    const single0 = splitJournalNote('', 0, true);
    expect(spread0.storyLineBudget).toBe(11);
    expect(single0.storyLineBudget).toBe(11);

    expect(splitJournalNote('', 5, false).storyLineBudget).toBe(6);
    expect(splitJournalNote('', 8, false).storyLineBudget).toBe(3);
    // 9+ stops add the "and N more" row, clamping at minimum 2 lines.
    expect(splitJournalNote('', 9, false).storyLineBudget).toBe(2);
    expect(splitJournalNote('', 25, true).storyLineBudget).toBe(2);
  });

  it('wraps long paragraphs on word boundaries and splits cleanly into story and overflow', () => {
    const paragraph =
      'We caught the early regional train out of Graz and climbed through misty pine forests until the ridge finally opened above the clouds.';
    // With 9 stops -> storyLineBudget = 2 lines (~92 chars).
    const split = splitJournalNote(paragraph, 9);

    expect(split.storyLineBudget).toBe(2);
    expect(split.hasOverflow).toBe(true);
    expect(split.storyText.length).toBeGreaterThan(0);
    expect(split.overflowText.length).toBeGreaterThan(0);
    // Recombining preserves all words without cutting mid-word.
    expect(`${split.storyText} ${split.overflowText}`).toBe(paragraph);
  });

  it('hard-breaks unbroken tokens longer than a single line', () => {
    const unbroken = 'a'.repeat(120);
    const split = splitJournalNote(unbroken, 9); // budget 2 -> 2 * 46 = 92 chars
    expect(split.hasOverflow).toBe(true);
    expect(split.storyText).toBe('a'.repeat(92));
    expect(split.overflowText).toBe('a'.repeat(28));
  });

  it('preserves explicit newlines and ignores trailing empty overflow lines', () => {
    const exact = 'Line 1\nLine 2\n';
    const split = splitJournalNote(exact, 9); // budget 2
    expect(split.hasOverflow).toBe(false);
    expect(split.overflowText).toBe('');
    expect(split.storyText).toBe('Line 1\nLine 2');

    const crlf = 'One\r\nTwo\r\nThree';
    const crlfSplit = splitJournalNote(crlf, 9);
    expect(crlfSplit.hasOverflow).toBe(true);
    expect(crlfSplit.storyText).toBe('One\nTwo');
    expect(crlfSplit.overflowText).toBe('Three');
  });
});

describe('getStoryStops', () => {
  it('caps visible stops at 8 and reports overflowCount', () => {
    const exact = getStoryStops(makeStops(8));
    expect(exact.visible).toHaveLength(8);
    expect(exact.overflowCount).toBe(0);

    const many = getStoryStops(makeStops(13));
    expect(many.visible).toHaveLength(8);
    expect(many.visible[7].title).toBe('Stop 8');
    expect(many.overflowCount).toBe(5);
  });
});

describe('computeJournalYearRange', () => {
  it('returns null for empty trips or trips without valid dates', () => {
    expect(computeJournalYearRange([])).toBeNull();
    expect(
      computeJournalYearRange([{ startDate: null, endDate: null }])
    ).toBeNull();
    expect(
      computeJournalYearRange([{ startDate: 'not-a-date', endDate: '2026-02-31' }])
    ).toBeNull();
  });

  it('handles single year, multi-year, and single-sided dates', () => {
    expect(
      computeJournalYearRange([
        { startDate: '2026-05-01', endDate: '2026-05-04' },
      ])
    ).toEqual({ minYear: 2026, maxYear: 2026 });

    expect(
      computeJournalYearRange([
        { startDate: '2023-12-28', endDate: '2024-01-03' },
        { startDate: '2026-07-10', endDate: null },
        { startDate: null, endDate: '2021-08-15' },
      ])
    ).toEqual({ minYear: 2021, maxYear: 2026 });
  });
});

describe('under-foil helpers & country list formatting', () => {
  it('detects under-foil trips and returns the first under-foil country code', () => {
    const scratchedTrip = makeTrip({
      countries: [
        { code: 'AT', state: 'Scratched', isFirstVisit: true },
        { code: 'IT', state: 'Scratched', isFirstVisit: false },
      ],
    });
    expect(isTripUnderFoil(scratchedTrip)).toBe(false);
    expect(getFirstUnderFoilCountry(scratchedTrip)).toBeNull();

    const mixedTrip = makeTrip({
      countries: [
        { code: 'AT', state: 'Scratched', isFirstVisit: false },
        { code: 'SI', state: 'UnderFoil', isFirstVisit: true },
        { code: 'HR', state: 'UnderFoil', isFirstVisit: true },
      ],
    });
    expect(isTripUnderFoil(mixedTrip)).toBe(true);
    expect(getFirstUnderFoilCountry(mixedTrip)).toBe('SI');
  });

  it('formats localized country lists in EN and DE', () => {
    expect(formatJournalCountryList([], 'en')).toBe('');
    expect(formatJournalCountryList(['AT'], 'en')).toBe('Austria');
    expect(formatJournalCountryList(['AT'], 'de')).toBe('Österreich');
    expect(formatJournalCountryList(['AT', 'IT'], 'en')).toBe('Austria and Italy');
    expect(formatJournalCountryList(['AT', 'IT'], 'de')).toBe(
      'Österreich und Italien'
    );
    expect(formatJournalCountryList(['AT', 'SI', 'IT'], 'de')).toBe(
      'Österreich, Slowenien und Italien'
    );
  });
});
