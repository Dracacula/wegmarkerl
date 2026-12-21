import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import { defaultBookDocument } from '../domain/bookDocument';
import { buildBookSequence, contentsRows } from '../domain/bookSequence';
import { CONTENTS_OPTIONS } from '../domain/catalog';
import { ContentsPage } from './ContentsPage';
import { CONTENTS_DESIGNS } from './contents';

const TODAY = '2026-06-15';
const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function manyDays(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `2026-06-${String(10 + (i % 15)).padStart(2, '0')}`);
}

function trip(n: number, title: string, dayDates: string[], startDate: string | null = dayDates[0] ?? null): JournalTripDto {
  const tripId = guid(n);
  const days = dayDates.map((date, i) => ({
    dayId: guid(1000 * n + i),
    dayNumber: i + 1,
    kind: 'Day',
    date,
    title: `Spot ${n}.${i + 1}`,
    isUpcoming: false,
  }));
  const pages = [
    { id: `op-${n}`, kind: 'opener', arrangedBy: 'auto', elements: [] },
    ...days.map((d, i) => ({ id: `d-${n}-${i}`, kind: 'day', dayId: d.dayId, dayNumber: i + 1, arrangedBy: 'auto', elements: [] })),
  ];
  return {
    tripId,
    title,
    startDate,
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
  } as unknown as JournalTripDto;
}

const PAST = trip(1, 'Lake Garda', ['2026-05-01', '2026-05-02']);
const NOW = trip(2, 'Lisbon & Porto', ['2026-06-14', TODAY, '2026-06-16']);
const AHEAD = trip(3, 'Kyoto', ['2026-10-01']);

interface Setup {
  trips?: JournalTripDto[];
  openTripId?: string;
  mode?: 'read' | 'design';
  pageIndex?: number;
  edit?: (doc: ReturnType<typeof defaultBookDocument>, trips: JournalTripDto[]) => void;
  onJump?: (leafKey: string) => void;
}

function setup({ trips = [PAST, NOW, AHEAD], openTripId, mode = 'read', pageIndex = 0, edit, onJump = vi.fn() }: Setup = {}) {
  const book = defaultBookDocument();
  edit?.(book, trips);
  const sequence = buildBookSequence(trips, book, TODAY);
  const rows = contentsRows(sequence, book, openTripId, { includeHidden: true });
  render(<ContentsPage rows={rows} trips={trips} book={book} today={TODAY} pageIndex={pageIndex} mode={mode} onJump={onJump} />);
  return { sequence, onJump };
}

beforeEach(() => setAppLocale('en'));

describe('ContentsPage', () => {
  it('lists chapters with display-title override and page numbers', () => {
    const { sequence } = setup({
      edit: (doc) => {
        doc.contents.chapters[PAST.tripId] = { title: 'The Alps' };
      },
    });

    const items = screen.getAllByTestId('contents-row');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText('The Alps')).toBeInTheDocument();
    expect(screen.queryByText('Lake Garda')).toBeNull();
    expect(within(items[1]).getByText('Lisbon & Porto')).toBeInTheDocument();
    for (const [i, t] of [PAST, NOW, AHEAD].entries()) {
      const opener = sequence.find((l) => l.tripId === t.tripId && l.kind === 'opener')!;
      expect(within(items[i]).getByTestId('contents-page-number')).toHaveTextContent(String(opener.number));
    }
  });

  it('open chapter folds out its days', () => {
    setup({ openTripId: NOW.tripId });

    const days = screen.getAllByTestId('contents-day');
    expect(days).toHaveLength(3);
    expect(within(days[0]).getByText('Spot 2.1')).toBeInTheDocument();
    expect(days[1]).toHaveAttribute('data-today', 'true');
    expect(within(days[1]).getByText('Today')).toBeInTheDocument();
    expect(within(screen.getAllByTestId('contents-row')[1]).queryByText('Today')).toBeNull();
    expect(screen.getAllByText('Today')).toHaveLength(1);
    expect(screen.getAllByTestId('contents-row').filter((row) => row.getAttribute('data-open') === 'true')).toHaveLength(1);
  });

  it('planned chapter is pencil style', () => {
    setup();
    const [past, now, ahead] = screen.getAllByTestId('contents-row');
    expect(ahead).toHaveAttribute('data-planned', 'true');
    expect(past).not.toHaveAttribute('data-planned');
    expect(now).not.toHaveAttribute('data-planned');
  });

  it('hidden chapter not listed in read mode', () => {
    const hide = (doc: ReturnType<typeof defaultBookDocument>) => {
      doc.contents.chapters[NOW.tripId] = { hidden: true };
    };
    setup({ edit: hide });
    expect(screen.queryByText('Lisbon & Porto')).toBeNull();
    expect(screen.getAllByTestId('contents-row')).toHaveLength(2);
  });

  it('shows a hidden chapter struck through while designing', () => {
    setup({
      mode: 'design',
      edit: (doc) => {
        doc.contents.chapters[NOW.tripId] = { hidden: true };
      },
    });
    const rows = screen.getAllByTestId('contents-row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveAttribute('data-hidden', 'true');
  });

  it('row click jumps to the chapter page', () => {
    const { sequence, onJump } = setup({ openTripId: NOW.tripId });

    fireEvent.click(within(screen.getAllByTestId('contents-row')[2]).getByRole('button'));
    expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === AHEAD.tripId && l.kind === 'opener')!.key);

    fireEvent.click(within(screen.getAllByTestId('contents-day')[0]).getByRole('button'));
    expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === NOW.tripId && l.kind === 'day')!.key);
  });

  it('continues the list on the next contents page', () => {
    const many = Array.from({ length: CONTENTS_ROWS_PER_PAGE + 2 }, (_, i) => trip(10 + i, `Trip ${i + 1}`, ['2026-05-01']));
    setup({ trips: many, pageIndex: 1 });
    const rows = screen.getAllByTestId('contents-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText(`Trip ${CONTENTS_ROWS_PER_PAGE + 1}`)).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('long German title truncates with ellipsis, no overflow', () => {
    setAppLocale('de');
    const long = 'Rundreise durch die Dolomiten, Südtirol und das Trentino mit vielen langen Wanderungen im Herbst';
    expect(long.length).toBeGreaterThanOrEqual(80);
    setup({ trips: [trip(30, long, ['2026-05-01'])], openTripId: guid(30) });

    const title = screen.getByText(long);
    expect(title).toHaveStyle({ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' });
    const row = screen.getByTestId('contents-row');
    expect(title.closest('[data-testid="contents-row"]')).toBe(row);
    expect(screen.getByTestId('contents-page-number')).toBeVisible();
  });

  describe('fold-out that does not fit', () => {
    const BIG = trip(40, 'Grand tour', manyDays(30));

    it('shows the rows that fit plus "+N more days" and no scroll container', () => {
      setup({ trips: [PAST, BIG], openTripId: BIG.tripId });
      const days = screen.getAllByTestId('contents-day');
      const more = screen.getByTestId('contents-more-days');
      expect(days.length).toBeGreaterThan(3);
      expect(days.length).toBeLessThan(30);
      expect(more).toHaveTextContent(`+${30 - days.length} more`);
      expect(screen.getByTestId('book-contents').querySelector('ol')!.className).not.toMatch(/overflow-y-auto|overflow-auto/);
    });

    it('"+N more days" jumps to the chapter opener', () => {
      const { sequence, onJump } = setup({ trips: [PAST, BIG], openTripId: BIG.tripId });
      fireEvent.click(within(screen.getByTestId('contents-more-days')).getByRole('button'));
      expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === BIG.tripId && l.kind === 'opener')!.key);
    });

    it('never adds contents pages: the page count is the same whichever chapter is open', () => {
      const trips = [PAST, BIG, AHEAD];
      const book = defaultBookDocument();
      const count = (open?: string) => {
        const seq = buildBookSequence(trips, book, TODAY);
        contentsRows(seq, book, open);
        return seq.filter((l) => l.kind === 'contents').length;
      };
      expect(count(BIG.tripId)).toBe(count(PAST.tripId));
      expect(count(undefined)).toBe(1);
    });

    it('shows every day when they all fit', () => {
      setup({ trips: [PAST, NOW], openTripId: NOW.tripId });
      expect(screen.getAllByTestId('contents-day')).toHaveLength(3);
      expect(screen.queryByTestId('contents-more-days')).toBeNull();
    });
  });
});

describe('contents designs', () => {
  const design = (id: string, days?: 'none' | 'current' | 'all') => (doc: ReturnType<typeof defaultBookDocument>) => {
    doc.contents.design = id;
    if (days) doc.contents.days = days;
  };
  const BIG = trip(40, 'Grand tour', manyDays(30));

  it('has a renderer for every design of the catalog and none besides', () => {
    expect(Object.keys(CONTENTS_DESIGNS).sort()).toEqual([...CONTENTS_OPTIONS.designs].sort());
  });

  it.each(CONTENTS_OPTIONS.designs)('draws the %s design from the book document', (id) => {
    setup({ openTripId: NOW.tripId, edit: design(id) });
    expect(screen.getByTestId('contents-list')).toHaveAttribute('data-design', id);
    expect(screen.getAllByTestId('contents-row')).toHaveLength(3);
  });

  it('an unknown design falls back to the ledger', () => {
    setup({ edit: design('mystery') });
    expect(within(screen.getAllByTestId('contents-row')[0]).getByTestId('contents-page-number')).toBeVisible();
  });

  it.each(CONTENTS_OPTIONS.designs)('%s: pressing a chapter goes to its opener', (id) => {
    const { sequence, onJump } = setup({ edit: design(id) });
    fireEvent.click(within(screen.getAllByTestId('contents-row')[2]).getAllByRole('button')[0]);
    expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === AHEAD.tripId && l.kind === 'opener')!.key);
  });

  it.each(['ledger', 'route'])('%s: Days none draws no day rows, even under the open chapter', (id) => {
    setup({ openTripId: NOW.tripId, edit: design(id, 'none') });
    expect(screen.queryAllByTestId('contents-day')).toHaveLength(0);
  });

  it.each(['ledger', 'route'])('%s: Days all lists days under every chapter, capped so each chapter gets some', (id) => {
    setup({ trips: [PAST, BIG, AHEAD], edit: design(id, 'all') });
    const open = screen.getAllByTestId('contents-row').map((row) => row.getAttribute('data-open'));
    expect(open).toEqual(['true', 'true', 'true']);
    expect(screen.getAllByTestId('contents-day').length).toBeGreaterThan(3);
    expect(screen.getAllByTestId('contents-more-days')).toHaveLength(1);
  });

  it.each(['ledger', 'route'])('%s: "+N more" counts what is left and opens the chapter', (id) => {
    const { sequence, onJump } = setup({ trips: [PAST, BIG], edit: design(id, 'all') });
    const more = screen.getByTestId('contents-more-days');
    expect(more).toHaveTextContent(/^\+\d+ more$/);
    fireEvent.click(within(more).getByRole('button'));
    expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === BIG.tripId && l.kind === 'opener')!.key);
  });

  it('Today shows on the day row of today, never on a chapter row, in every design', () => {
    for (const id of CONTENTS_OPTIONS.designs) {
      const { unmount } = renderDesign(id);
      const rows = screen.getAllByTestId('contents-row');
      for (const row of rows) expect(within(row).queryByText('Today')).toBeNull();
      expect(screen.queryAllByText('Today').length).toBeLessThanOrEqual(1);
      unmount();
    }
    function renderDesign(id: string) {
      const book = defaultBookDocument();
      book.contents.design = id;
      book.contents.days = 'all';
      const trips = [PAST, NOW];
      const rows = contentsRows(buildBookSequence(trips, book, TODAY), book, NOW.tripId);
      return render(<ContentsPage rows={rows} trips={trips} book={book} today={TODAY} pageIndex={0} mode="read" onJump={() => {}} />);
    }
  });

  describe('route', () => {
    it('has a waypoint per chapter in its tab colour and numbers the days as stops', () => {
      setup({
        openTripId: NOW.tripId,
        edit: (doc) => {
          doc.contents.design = 'route';
          doc.contents.chapters[PAST.tripId] = { colour: 'oxblood' };
        },
      });
      const waypoints = screen.getAllByTestId('route-waypoint');
      expect(waypoints).toHaveLength(3);
      expect(waypoints[0]).toHaveStyle({ background: 'var(--book-linen-oxblood)' });
      expect(screen.getByTestId('route-line')).toBeInTheDocument();
      expect(screen.getAllByTestId('route-stop-number').map((n) => n.textContent)).toEqual(['1', '2', '3']);
    });

    it('writes the chapter line as month, year and page', () => {
      setup({ edit: design('route') });
      expect(screen.getAllByTestId('contents-row')[0]).toHaveTextContent(/May 2026, p\. \d+/);
    });

    it('draws no line for an empty book', () => {
      setup({ trips: [], edit: design('route') });
      expect(screen.queryByTestId('route-line')).toBeNull();
    });
  });

  describe('index', () => {
    it('writes zero-padded folios and a colour key per chapter', () => {
      setup({ edit: design('index') });
      const folios = screen.getAllByTestId('contents-page-number').map((n) => n.textContent);
      expect(folios.every((f) => /^\d{2,}$/.test(f ?? ''))).toBe(true);
      expect(screen.getAllByTestId('index-key')).toHaveLength(3);
    });

    it('collapses days to a range with "+N more", and counts the days of the others', () => {
      setup({ trips: [PAST, BIG], openTripId: BIG.tripId, edit: design('index', 'current') });
      const rows = screen.getAllByTestId('contents-row');
      expect(rows[0]).toHaveTextContent('2 days');
      expect(rows[1]).toHaveTextContent('Day 1 to 3, +27 more');
      expect(screen.queryAllByTestId('contents-day')).toHaveLength(0);
    });

    it('a chapter whose days are all in the range has no "+N more", and a one-day chapter reads as one day', () => {
      setup({ trips: [NOW, AHEAD], openTripId: NOW.tripId, edit: design('index', 'all') });
      const rows = screen.getAllByTestId('contents-row');
      expect(rows[0]).toHaveTextContent('Day 1 to 3');
      expect(rows[0]).not.toHaveTextContent('more');
      expect(rows[1]).toHaveTextContent('Day 1');
    });

    it('"+N more" opens the chapter', () => {
      const { sequence, onJump } = setup({ trips: [BIG], openTripId: BIG.tripId, edit: design('index', 'current') });
      fireEvent.click(screen.getByRole('button', { name: '+27 more' }));
      expect(onJump).toHaveBeenLastCalledWith(sequence.find((l) => l.tripId === BIG.tripId && l.kind === 'opener')!.key);
    });

    it('takes room from no page: a long chapter adds no rows', () => {
      setup({ trips: [BIG], openTripId: BIG.tripId, edit: design('index', 'current') });
      expect(screen.getAllByTestId('contents-row')).toHaveLength(1);
    });
  });

  it.each(CONTENTS_OPTIONS.designs)('%s: a long German title is cut, the folio stays', (id) => {
    setAppLocale('de');
    const long = 'Rundreise durch die Dolomiten, Südtirol und das Trentino mit vielen langen Wanderungen im Herbst';
    setup({ trips: [trip(30, long, ['2026-05-01'])], edit: design(id) });
    expect(screen.getByText(long)).toHaveStyle({ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' });
    expect(screen.getByTestId('contents-row')).toHaveTextContent(id === 'route' ? /S\. \d+/ : /\d+/);
    if (id !== 'route') expect(screen.getByTestId('contents-page-number')).toBeVisible();
  });

  it('the ledger leader keeps a minimum width, so a long title is cut before the leader goes', () => {
    setup({ trips: [trip(30, 'x'.repeat(90), ['2026-05-01'])] });
    const leader = screen.getByTestId('contents-row').querySelector('i[aria-hidden]')!;
    expect(leader).toHaveStyle({ minWidth: '36px' });
  });
});
