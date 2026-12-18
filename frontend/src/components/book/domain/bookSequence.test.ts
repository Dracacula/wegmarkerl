import { describe, expect, it } from 'vitest';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import { defaultBookDocument } from './bookDocument';
import { buildBookSequence, contentsRows, spreadAt } from './bookSequence';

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
    // contents ends on a right page, so the first chapter needs none; chapter 1 has 3 leaves, so the second does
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

  it('undated trip stays last when the server delivers it last, and trips are never re-sorted', () => {
    const late = trip(1, { startDate: '2026-09-01' });
    const early = trip(2, { startDate: '2026-03-01' });
    const undatedLast = trip(3, { title: 'Aaa', startDate: null, dayDates: [null] });
    const seq = buildBookSequence([late, early, undatedLast], book, TODAY);

    expect(seq.filter((l) => l.kind === 'opener').map((l) => l.tripId)).toEqual([
      late.tripId,
      early.tripId,
      undatedLast.tripId,
    ]);
  });

  it('keeps an undated trip where the server delivered it', () => {
    const undated = trip(1, { title: 'Zzz', startDate: null, dayDates: [null] });
    const dated = trip(2, { startDate: '2026-03-01' });
    const seq = buildBookSequence([undated, dated], book, TODAY);
    expect(seq.filter((l) => l.kind === 'opener').map((l) => l.tripId)).toEqual([
      undated.tripId,
      dated.tripId,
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
