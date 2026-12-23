import { describe, expect, it } from 'vitest';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import type { JournalPageDocV2 } from './chapterDocument';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import { defaultBookDocument } from './bookDocument';
import { rowCapacity } from './contentsFit';
import { buildBookSequence, buildShareSequence, contentsPageRows, contentsRows, leafIndexOf, spreadAt } from './bookSequence';

const TODAY = '2026-06-15';
const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface TripOpts {
  title?: string;
  startDate?: string | null;
  dayDates?: (string | null)[];
  customAfterDay?: number;
}

function trip(n: number, opts: TripOpts = {}): JournalTripDto {
  const tripId = guid(n);
  const dayDates = opts.dayDates ?? ['2026-05-01', '2026-05-02'];
  const days: JournalDayDto[] = dayDates.map((date, i) => ({
    dayId: guid(1000 * n + i),
    dayNumber: i + 1,
    kind: 'Day',
    date,
    title: `Day ${i + 1}`,
    isUpcoming: false,
  }));
  const pages: unknown[] = [{ id: `op-${n}`, kind: 'opener', arrangedBy: 'auto', elements: [] }];
  days.forEach((d, i) => {
    pages.push({ id: `d-${n}-${i}`, kind: 'day', dayId: d.dayId, dayNumber: i + 1, arrangedBy: 'auto', elements: [] });
    if (opts.customAfterDay === i) {
      pages.push({ id: `c-${n}`, kind: 'custom', arrangedBy: 'user', elements: [] });
    }
  });
  return {
    tripId,
    title: opts.title ?? `Trip ${n}`,
    startDate: opts.startDate === undefined ? '2026-05-01' : opts.startDate,
    endDate: null,
    countries: [],
    stops: [],
    note: '',
    imageAttachmentIds: [],
    images: [],
    canUploadPhotos: true,
    days,
    activeChapter: {
      id: `ch-${n}`,
      tripId,
      isShared: false,
      ownerUserId: null,
      schemaVersion: 2,
      documentJson: JSON.stringify({ version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], pages }),
      revision: 1,
      canEdit: true,
      updatedByUserId: null,
      updatedByDisplayName: null,
      createdAt: '',
      updatedAt: '',
    },
  };
}

const book = defaultBookDocument();

describe('buildBookSequence', () => {
  it('puts every chapter opener on a left page facing its first page', () => {
    const seq = buildBookSequence([trip(1), trip(2)], book, TODAY);

    expect(seq.slice(0, 3).map((l) => l.kind)).toEqual(['cover', 'inside-cover', 'contents']);
    const openers = seq.map((l, i) => ({ l, i })).filter(({ l }) => l.kind === 'opener');
    expect(openers).toHaveLength(2);
    for (const { l, i } of openers) {
      expect(i % 2).toBe(1);
      expect(seq[i + 1]).toMatchObject({ kind: 'day', tripId: l.tripId });
    }
    expect(seq.map((l) => l.kind)).toEqual([
      'cover', 'inside-cover', 'contents',
      'opener', 'day', 'day', 'padding',
      'opener', 'day', 'day',
    ]);
  });

  it('adds no padding when a chapter already ends on a right page', () => {
    const seq = buildBookSequence([trip(1, { dayDates: ['2026-05-01'] }), trip(2)], book, TODAY);
    const kinds = seq.map((l) => l.kind);
    expect(kinds.slice(3)).toEqual(['opener', 'day', 'opener', 'day', 'day']);
  });

  it('counts padding pages in the page numbers and skips cover and inside cover', () => {
    const seq = buildBookSequence([trip(1), trip(2)], book, TODAY);

    expect(seq[0].number).toBeNull();
    expect(seq[1].number).toBeNull();
    expect(seq.slice(2).map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(seq[6].kind).toBe('padding');
    expect(seq[7]).toMatchObject({ kind: 'opener', number: 6 });
  });

  it('gives every leaf a unique key', () => {
    const seq = buildBookSequence([trip(1), trip(2), trip(3)], book, TODAY);
    expect(new Set(seq.map((l) => l.key)).size).toBe(seq.length);
  });

  it('runs the contents onto more pages when the chapters do not fit', () => {
    const trips = Array.from({ length: CONTENTS_ROWS_PER_PAGE + 1 }, (_, i) => trip(i + 1));
    const seq = buildBookSequence(trips, book, TODAY);
    expect(seq.filter((l) => l.kind === 'contents')).toHaveLength(2);
    expect(seq.findIndex((l) => l.kind === 'opener') % 2).toBe(1);
  });

  it('keeps the order the server delivers, undated trips included, and never re-sorts', () => {
    const undatedFirst = trip(1, { title: 'Zzz', startDate: null, dayDates: [null] });
    const late = trip(2, { startDate: '2026-09-01' });
    const early = trip(3, { startDate: '2026-03-01' });
    const undatedLast = trip(4, { title: 'Aaa', startDate: null, dayDates: [null] });
    const seq = buildBookSequence([undatedFirst, late, early, undatedLast], book, TODAY);

    expect(seq.filter((l) => l.kind === 'opener').map((l) => l.tripId)).toEqual([
      undatedFirst.tripId,
      late.tripId,
      early.tripId,
      undatedLast.tripId,
    ]);
  });

  it('marks days after the server today as upcoming, and days without a date', () => {
    const t = trip(1, { dayDates: ['2026-06-14', '2026-06-15', '2026-06-16', null] });
    const seq = buildBookSequence([t], book, TODAY);
    const days = seq.filter((l) => l.kind === 'day');
    expect(days.map((l) => l.upcoming)).toEqual([false, false, true, true]);
    expect(seq.find((l) => l.kind === 'opener')!.upcoming).toBe(false);
  });

  it('lets a custom page follow the visibility of the day page before it', () => {
    const t = trip(1, { dayDates: ['2026-06-14', '2026-06-20'], customAfterDay: 1 });
    const seq = buildBookSequence([t], book, TODAY);
    const custom = seq.find((l) => l.kind === 'custom')!;
    expect(custom.upcoming).toBe(true);
    expect(custom.pageIndex).toBe(3);
  });

  it('keeps a chapter without a document as a single opener', () => {
    const t = { ...trip(1), activeChapter: null };
    const seq = buildBookSequence([t], book, TODAY);
    expect(seq.filter((l) => l.tripId === t.tripId).map((l) => l.kind)).toEqual(['opener']);
  });
});

describe('the contents with an archive', () => {
  const archived = (t: JournalTripDto, archivedChapterCount: number): JournalTripDto => ({ ...t, sharing: { archivedChapterCount } as JournalTripDto['sharing'] });
  const contentsLeaves = (trips: JournalTripDto[], dedication: string) => {
    const book = defaultBookDocument();
    book.contents.dedication = dedication;
    return buildBookSequence(trips, book, TODAY).filter((leaf) => leaf.kind === 'contents').length;
  };

  it('has room for the link behind the last chapter', () => {
    const fits = rowCapacity({ pageIndex: 0, hasDedication: true });
    const trips = Array.from({ length: fits }, (_, i) => trip(i + 1));
    expect(contentsLeaves(trips, 'For us')).toBe(1);
    expect(contentsLeaves([archived(trips[0], 0), ...trips.slice(1)], 'For us')).toBe(1);
    expect(contentsLeaves([archived(trips[0], 2), ...trips.slice(1)], 'For us')).toBe(2);
  });
});

describe('spreadAt', () => {
  const seq = buildBookSequence([trip(1)], book, TODAY);

  it('shows the cover alone, then left/right pairs', () => {
    expect(spreadAt(seq, 0, 'spread')).toEqual({ right: seq[0] });
    expect(spreadAt(seq, 1, 'spread')).toEqual({ left: seq[1], right: seq[2] });
    expect(spreadAt(seq, 2, 'spread')).toEqual({ left: seq[1], right: seq[2] });
    expect(spreadAt(seq, 3, 'spread')).toEqual({ left: seq[3], right: seq[4] });
  });

  it('leaves the right side empty when the last leaf is a left page', () => {
    const odd = buildBookSequence([trip(1)], book, TODAY);
    const last = odd.length - 1;
    expect(last % 2).toBe(1);
    expect(spreadAt(odd, last, 'spread')).toEqual({ left: odd[last], right: undefined });
  });

  it('shows one leaf at a time on a phone', () => {
    expect(spreadAt(seq, 4, 'single')).toEqual({ right: seq[4] });
  });
});

describe('contentsRows', () => {
  it('keeps a hidden chapter in the book but out of the contents rows', () => {
    const a = trip(1);
    const b = trip(2);
    const doc = defaultBookDocument();
    doc.contents.chapters[b.tripId] = { hidden: true };
    const seq = buildBookSequence([a, b], doc, TODAY);

    expect(seq.some((l) => l.tripId === b.tripId && l.kind === 'opener')).toBe(true);
    expect(contentsRows(seq, doc).map((r) => r.tripId)).toEqual([a.tripId]);

    const withHidden = contentsRows(seq, doc, undefined, { includeHidden: true });
    expect(withHidden.map((r) => [r.tripId, r.hidden])).toEqual([
      [a.tripId, false],
      [b.tripId, true],
    ]);
  });

  it('points rows at the opener number and carries the title override', () => {
    const a = trip(1);
    const doc = defaultBookDocument();
    doc.contents.chapters[a.tripId] = { title: 'The Alps' };
    const seq = buildBookSequence([a, trip(2)], doc, TODAY);
    const rows = contentsRows(seq, doc);

    expect(rows[0]).toMatchObject({ tripId: a.tripId, number: 2, titleOverride: 'The Alps' });
    expect(rows[1].titleOverride).toBeNull();
    expect(rows[1].number).toBe(seq.find((l) => l.tripId === rows[1].tripId && l.kind === 'opener')!.number);
  });

  it('folds out the days of the open chapter only', () => {
    const a = trip(1);
    const b = trip(2);
    const seq = buildBookSequence([a, b], defaultBookDocument(), TODAY);
    const rows = contentsRows(seq, defaultBookDocument(), a.tripId);

    expect(rows[0].days).toHaveLength(2);
    expect(rows[0].days.map((d) => d.pageIndex)).toEqual([1, 2]);
    expect(rows[1].days).toEqual([]);
  });

  it('marks a chapter planned when every day is ahead', () => {
    const planned = trip(1, { dayDates: ['2026-07-01', '2026-07-02'] });
    const past = trip(2, { dayDates: ['2026-05-01', '2026-07-02'] });
    const seq = buildBookSequence([planned, past], defaultBookDocument(), TODAY);
    expect(contentsRows(seq, defaultBookDocument()).map((r) => r.planned)).toEqual([true, false]);
  });
});

describe('contents pages with hidden chapters', () => {
  const CHAPTERS = CONTENTS_ROWS_PER_PAGE * 2 + 3;
  const trips = Array.from({ length: CHAPTERS }, (_, i) => trip(i + 1));

  function build(hide: number[]) {
    const doc = defaultBookDocument();
    for (const n of hide) doc.contents.chapters[trips[n].tripId] = { hidden: true };
    const seq = buildBookSequence(trips, doc, TODAY);
    return { doc, seq, rows: contentsRows(seq, doc, undefined, { includeHidden: true }) };
  }

  it('a contents page is cut from the chapters that are shown, so hiding a whole page leaves no empty leaf', () => {
    const everyShown = build([]);
    expect(everyShown.seq.filter((l) => l.kind === 'contents')).toHaveLength(3);

    const firstPageHidden = build(Array.from({ length: CONTENTS_ROWS_PER_PAGE }, (_, i) => i));
    const contents = firstPageHidden.seq.filter((l) => l.kind === 'contents');
    expect(contents).toHaveLength(2);
    for (const leaf of contents) {
      expect(contentsPageRows(firstPageHidden.rows, leaf.pageIndex!, false).some((row) => !row.hidden)).toBe(true);
    }
  });

  it('every shown chapter is on exactly one contents page and keeps the number of its opener', () => {
    const { seq, rows } = build([0, 1, 2, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);
    const contents = seq.filter((l) => l.kind === 'contents');
    const placed = contents.flatMap((leaf) => contentsPageRows(rows, leaf.pageIndex!, false).filter((row) => !row.hidden));
    expect(placed.map((row) => row.tripId)).toEqual(rows.filter((row) => !row.hidden).map((row) => row.tripId));
    for (const row of placed) {
      expect(row.number).toBe(seq.find((l) => l.tripId === row.tripId && l.kind === 'opener')!.number);
    }
  });

  it('a hidden chapter follows the page of the chapter before it and takes no room of its own', () => {
    const { rows } = build([CONTENTS_ROWS_PER_PAGE]);
    const first = contentsPageRows(rows, 0, false);
    expect(first.filter((row) => !row.hidden)).toHaveLength(CONTENTS_ROWS_PER_PAGE);
    expect(first.some((row) => row.hidden)).toBe(true);
    expect(contentsPageRows(rows, 1, false).some((row) => row.hidden)).toBe(false);
  });
});

describe('leafIndexOf', () => {
  const trips = Array.from({ length: CONTENTS_ROWS_PER_PAGE + 1 }, (_, i) => trip(i + 1));
  const seq = buildBookSequence(trips, defaultBookDocument(), TODAY);

  it('finds a leaf by key and says -1 for none', () => {
    expect(leafIndexOf(seq, 'contents-1')).toBe(3);
    expect(leafIndexOf(seq, null)).toBe(-1);
    expect(leafIndexOf(seq, 'nope')).toBe(-1);
  });

  it('a contents page that went away resolves to the last one left', () => {
    const doc = defaultBookDocument();
    doc.contents.chapters[trips[CONTENTS_ROWS_PER_PAGE].tripId] = { hidden: true };
    const shorter = buildBookSequence(trips, doc, TODAY);
    expect(shorter.filter((l) => l.kind === 'contents')).toHaveLength(1);
    expect(leafIndexOf(shorter, 'contents-1')).toBe(2);
  });
});

describe('the first contents page with a dedication and hidden chapters', () => {
  const trips = Array.from({ length: CONTENTS_ROWS_PER_PAGE + 2 }, (_, i) => trip(i + 1));
  const build = (dedication: string | undefined, hide: number[]) => {
    const doc = defaultBookDocument();
    doc.contents.dedication = dedication;
    for (const n of hide) doc.contents.chapters[trips[n].tripId] = { hidden: true };
    const seq = buildBookSequence(trips, doc, TODAY);
    return { seq, rows: contentsRows(seq, doc, undefined, { includeHidden: true }) };
  };
  const listedOn = (rows: ReturnType<typeof contentsRows>, page: number, dedication: boolean) => contentsPageRows(rows, page, dedication).filter((row) => !row.hidden).length;

  it('lists fewer chapters so the fold row of the hidden ones still fits, and the rest move to the next contents page', () => {
    const { seq, rows } = build('For Jonas', [10, 11]);
    const first = listedOn(rows, 0, true);
    expect(first + 1).toBeLessThanOrEqual(rowCapacity({ pageIndex: 0, hasDedication: true }));
    const contents = seq.filter((l) => l.kind === 'contents');
    expect(contents.length).toBeGreaterThan(1);
    const placed = contents.flatMap((leaf) => contentsPageRows(rows, leaf.pageIndex!, true).filter((row) => !row.hidden));
    expect(placed.map((row) => row.tripId)).toEqual(rows.filter((row) => !row.hidden).map((row) => row.tripId));
  });

  it('without a dedication, or without hidden chapters, the first page keeps its full row count', () => {
    expect(listedOn(build(undefined, [10, 11]).rows, 0, false)).toBe(CONTENTS_ROWS_PER_PAGE);
    expect(listedOn(build('For Jonas', []).rows, 0, true)).toBe(Math.min(CONTENTS_ROWS_PER_PAGE, rowCapacity({ pageIndex: 0, hasDedication: true })));
  });

  it('the contents leaves follow the same rule, so reading and designing have the same page numbers', () => {
    const contents = (dedication: string | undefined) => build(dedication, [10, 11]).seq.filter((l) => l.kind === 'contents').length;
    expect(contents(undefined)).toBe(1);
    expect(contents('For Jonas')).toBe(2);
  });
});

describe('buildShareSequence', () => {
  const pages = [
    { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [] },
    { id: 'd0', kind: 'day', dayId: 'day-0', dayNumber: 1, arrangedBy: 'auto', elements: [] },
    { id: 'd1', kind: 'day', dayId: 'day-1', dayNumber: 2, arrangedBy: 'auto', elements: [] },
  ] as unknown as JournalPageDocV2[];
  const days = [
    { dayId: 'day-0', dayNumber: 1, kind: 'Day', date: '2026-06-10', title: 'a', isUpcoming: false },
    { dayId: 'day-1', dayNumber: 2, kind: 'Day', date: '2026-06-12', title: 'b', isUpcoming: false },
  ] as JournalDayDto[];

  it('is the cover and the chapter, with no inside cover, contents or padding, numbered from the opener', () => {
    const seq = buildShareSequence('t', pages, days, '2026-06-11');
    expect(seq.map((leaf) => leaf.kind)).toEqual(['cover', 'opener', 'day', 'day']);
    expect(seq.map((leaf) => leaf.number)).toEqual([null, 1, 2, 3]);
  });

  it('decides upcoming by the given server date', () => {
    expect(buildShareSequence('t', pages, days, '2026-06-11').map((leaf) => leaf.upcoming)).toEqual([false, false, false, true]);
    expect(buildShareSequence('t', pages, days, '2026-06-20').some((leaf) => leaf.upcoming)).toBe(false);
  });

  it('keeps one opener when the chapter has no pages', () => {
    expect(buildShareSequence('t', [], [], '2026-06-11').map((leaf) => leaf.kind)).toEqual(['cover', 'opener']);
  });
});

describe('contentsRows days setting', () => {
  const trips = [trip(1), trip(2), trip(3)];
  const withDays = (days: 'none' | 'current' | 'all' | null | undefined) => {
    const doc = defaultBookDocument();
    doc.contents.days = days;
    return doc;
  };
  const listed = (doc = withDays(undefined), open?: string) => contentsRows(buildBookSequence(trips, doc, TODAY), doc, open).map((r) => r.days.length);

  it('none lists no day rows, even under the open chapter', () => {
    expect(listed(withDays('none'), trips[0].tripId)).toEqual([0, 0, 0]);
  });

  it('current lists the open chapter only', () => {
    expect(listed(withDays('current'), trips[1].tripId)).toEqual([0, 2, 0]);
    expect(listed(withDays('current'))).toEqual([0, 0, 0]);
  });

  it('all lists every chapter', () => {
    expect(listed(withDays('all'))).toEqual([2, 2, 2]);
  });

  it('absent days follow the auto rule: current up to six chapters, none beyond', () => {
    expect(listed(withDays(undefined), trips[0].tripId)).toEqual([2, 0, 0]);
    const many = Array.from({ length: 7 }, (_, i) => trip(i + 1));
    const doc = withDays(null);
    expect(contentsRows(buildBookSequence(many, doc, TODAY), doc, many[0].tripId).every((r) => r.days.length === 0)).toBe(true);
  });

  it('hidden chapters do not count towards the auto limit and never fold out', () => {
    const many = Array.from({ length: 8 }, (_, i) => trip(i + 1));
    const doc = withDays('all');
    doc.contents.chapters[many[0].tripId] = { hidden: true };
    const rows = contentsRows(buildBookSequence(many, doc, TODAY), doc, undefined, { includeHidden: true });
    expect(rows[0].days).toEqual([]);
    expect(rows[1].days).toHaveLength(2);
    const six = defaultBookDocument();
    for (const t of many.slice(0, 2)) six.contents.chapters[t.tripId] = { hidden: true };
    const open = many[3].tripId;
    expect(contentsRows(buildBookSequence(many, six, TODAY), six, open).find((r) => r.tripId === open)!.days).toHaveLength(2);
  });

  it('every row carries its day count for the index design', () => {
    const doc = withDays('none');
    expect(contentsRows(buildBookSequence(trips, doc, TODAY), doc).map((r) => r.dayCount)).toEqual([2, 2, 2]);
  });
});
