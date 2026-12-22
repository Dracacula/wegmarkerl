import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H, PAGE_W } from '../config/stage';
import { findLayout } from '../domain/catalog';
import type { BookLeaf } from '../domain/bookSequence';
import {
  createDefaultElement,
  type JournalElement,
  type JournalElementType,
  type JournalPageDocV2,
} from '../domain/chapterDocument';
import { PageStage } from './PageStage';
import { ELEMENT_VIEWS } from './elements/registry';

vi.mock('@/components/atlas/countriesData', () => ({
  loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null,
}));
vi.mock('./mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const TODAY = '2026-06-15';
const ALL_TYPES: JournalElementType[] = [
  'map',
  'stamp',
  'stops',
  'gallery',
  'photo',
  'note',
  'sticker',
  'stats',
  'quote',
  'ticket',
  'weather',
  'checklist',
  'location-pin',
  'divider',
  'photo-strip',
];

function day(dayId: string, dayNumber: number, date: string | null): JournalDayDto {
  return { dayId, dayNumber, kind: 'Day', date, title: `Stop ${dayNumber}`, isUpcoming: false };
}

const trip = {
  tripId: 'trip-1',
  title: 'Lisbon & Porto',
  startDate: '2026-05-01',
  endDate: '2026-07-01',
  countries: [{ code: 'PT', state: 'Revealed' }],
  stops: [
    { stopId: 's1', dayId: 'past', title: 'Alfama', latitude: 38.7, longitude: -9.1, startTime: '09:30:00' },
    { stopId: 's2', dayId: 'soon', title: 'Palácio da Pena', latitude: 38.8, longitude: -9.3, startTime: '10:00:00' },
  ],
  note: '',
  imageAttachmentIds: ['img-1'],
  images: [
    { id: 'img-1', label: 'Tram', dayId: 'past' },
    { id: 'img-2', label: 'Castle', dayId: 'soon' },
  ],
  canUploadPhotos: true,
  days: [day('past', 1, '2026-05-01'), day('soon', 2, '2026-07-01')],
} as unknown as JournalTripDto;

function leaf(upcoming: boolean): BookLeaf {
  return { key: 'trip-1:p', kind: 'day', tripId: 'trip-1', pageIndex: 1, number: 7, upcoming };
}

function pageOf(dayId: string | null, layoutId: string | null = null): JournalPageDocV2 {
  return {
    id: 'p',
    kind: dayId ? 'day' : 'custom',
    ...(dayId ? { dayId, dayNumber: 1 } : {}),
    ...(layoutId ? { layoutId } : {}),
    arrangedBy: 'user',
    elements: [],
  };
}

function withElements(page: JournalPageDocV2, elements: JournalElement[]): JournalPageDocV2 {
  return { ...page, elements };
}

function boxOf(node: Element): Record<string, string> {
  const el = node as HTMLElement;
  return {
    left: el.style.left,
    top: el.style.top,
    width: el.style.width,
    height: el.style.height,
    transform: el.style.transform,
    zIndex: el.style.zIndex,
  };
}

describe('PageStage', () => {
  beforeAll(() => setAppLocale('en'));

  it('renders 492×664 box and positions an element at its percent geometry', () => {
    const base = pageOf(null);
    const note = createDefaultElement('note', base, {
      id: 'n1',
      x: 12.5,
      y: 20,
      w: 40,
      h: 12,
      rotation: 15,
      zIndex: 3,
      text: 'Hello',
    });
    const { getByTestId } = render(
      <PageStage page={withElements(base, [note])} leaf={leaf(false)} trip={trip} today={TODAY} mode="read" />
    );

    const stage = getByTestId('book-page');
    expect(stage.style.width).toBe(`${PAGE_W}px`);
    expect(stage.style.height).toBe(`${PAGE_H}px`);
    expect(stage.dataset.pageNumber).toBe('7');

    const box = boxOf(getByTestId('book-element-n1'));
    expect(box).toMatchObject({ left: '12.5%', top: '20%', width: '40%', height: '12%', zIndex: '3' });
    expect(box.transform).toBe('rotate(15deg)');
  });

  it('same page renders identical element boxes in read, design and share mode', () => {
    const base = pageOf('past');
    const elements = ALL_TYPES.map((type, i) =>
      createDefaultElement(type, base, {
        id: `e-${type}`,
        x: 2 + i,
        y: 3 + i * 2,
        w: 30 + i,
        h: 10 + i,
        rotation: i % 2 ? -3 : 3,
        zIndex: i + 1,
      } as Partial<JournalElement>)
    );
    const page = withElements(base, elements);

    const boxes = (['read', 'design', 'share'] as const).map((mode) => {
      const { container, unmount } = render(
        <PageStage
          page={page}
          leaf={leaf(false)}
          trip={trip}
          today={TODAY}
          mode={mode}
          shareToken={mode === 'share' ? 'tok' : undefined}
        />
      );
      const result = Array.from(container.querySelectorAll('[data-element-id]')).map((n) => ({
        id: (n as HTMLElement).dataset.elementId,
        ...boxOf(n),
      }));
      unmount();
      return result;
    });

    expect(boxes[0]).toHaveLength(ALL_TYPES.length);
    expect(boxes[1]).toEqual(boxes[0]);
    expect(boxes[2]).toEqual(boxes[0]);
  });

  it('upcoming page shows pencil stops and no gallery images', () => {
    const base = pageOf('soon');
    const stops = createDefaultElement('stops', base, { id: 'st', dayId: 'soon', scope: 'day' });
    const gallery = createDefaultElement('gallery', base, { id: 'ga', dayId: 'soon', scope: 'day' });
    const { container, getByTestId } = render(
      <PageStage
        page={withElements(base, [stops, gallery])}
        leaf={leaf(true)}
        trip={trip}
        today={TODAY}
        mode="read"
      />
    );

    const stopsView = getByTestId('book-stops-st');
    expect(stopsView.dataset.pencil).toBe('true');
    expect(stopsView.textContent).toContain('Palácio da Pena');
    expect(stopsView.textContent).not.toContain('Alfama');
    expect(stopsView.textContent).toContain('Planned');
    expect(getByTestId('book-gallery-ga').dataset.placeholder).toBe('upcoming');
    expect(getByTestId('book-upcoming-mark')).toHaveTextContent('Upcoming');
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(getByTestId('book-upcoming-mark')).toBeInTheDocument();
  });

  it('keeps ink stops and real gallery images on a page whose day has arrived', () => {
    const base = pageOf('past');
    const stops = createDefaultElement('stops', base, { id: 'st', dayId: 'past', scope: 'day' });
    const gallery = createDefaultElement('gallery', base, { id: 'ga', dayId: 'past', scope: 'day' });
    const { container, getByTestId, queryByTestId } = render(
      <PageStage
        page={withElements(base, [stops, gallery])}
        leaf={leaf(false)}
        trip={trip}
        today={TODAY}
        mode="read"
      />
    );

    expect(getByTestId('book-stops-st').dataset.pencil).toBe('false');
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(queryByTestId('book-upcoming-mark')).toBeNull();
  });

  it('insets the stop list by the marker ring so the clipping box never cuts it', () => {
    const base = pageOf('past');
    const stops = createDefaultElement('stops', base, { id: 'st', dayId: 'past', scope: 'day' });
    const { getByTestId } = render(
      <PageStage page={withElements(base, [stops])} leaf={leaf(false)} trip={trip} today={TODAY} mode="read" />
    );
    const list = getByTestId('book-stops-st').querySelector('ol')!;
    expect(list.style.padding).toBe(`${PAGE_CHROME.stopRingSpreadPx}px`);
  });

  it('unknown slotId renders as a free element', () => {
    const base = pageOf(null, 'photo-note.v1');
    const known = createDefaultElement('note', base, { id: 'k', slotId: 'n1', x: 10, y: 64, w: 80, h: 24 });
    const unknown = createDefaultElement('note', base, { id: 'u', slotId: 'gone', x: 33, y: 41, w: 20, h: 10 });
    const { getByTestId } = render(
      <PageStage
        page={withElements(base, [known, unknown])}
        leaf={leaf(false)}
        trip={trip}
        today={TODAY}
        mode="read"
      />
    );

    expect(getByTestId('book-element-k').dataset.slotId).toBe('n1');
    const free = getByTestId('book-element-u');
    expect(free.dataset.slotId).toBeUndefined();
    expect(boxOf(free)).toMatchObject({ left: '33%', top: '41%', width: '20%', height: '10%' });
  });

  it('every one of the 15 element types has a view', () => {
    expect(Object.keys(ELEMENT_VIEWS).sort()).toEqual([...ALL_TYPES].sort());
    for (const type of ALL_TYPES) {
      expect(['function', 'object']).toContain(typeof ELEMENT_VIEWS[type]);
    }
  });

  it('draws only the paper and the folio for an empty page', () => {
    const { getByTestId } = render(
      <PageStage page={null} leaf={{ ...leaf(false), kind: 'padding' }} trip={trip} today={TODAY} mode="read" />
    );
    expect(getByTestId('book-page').querySelectorAll('[data-element-id]')).toHaveLength(0);
  });

  it('lets a reader tick a checklist item and a share link not', () => {
    const base = pageOf(null);
    const list = createDefaultElement('checklist', base, {
      id: 'cl',
      items: [{ id: 'i1', text: 'Tickets', checked: false }],
    });
    const onPatchElement = vi.fn();
    const props = { page: withElements(base, [list]), leaf: leaf(false), trip, today: TODAY, onPatchElement };

    const read = render(<PageStage {...props} mode="read" />);
    fireEvent.click(read.getByRole('button'));
    expect(onPatchElement).toHaveBeenCalledTimes(1);
    const patched = onPatchElement.mock.calls[0][1](list);
    expect(patched.items[0].checked).toBe(true);
    read.unmount();

    onPatchElement.mockClear();
    const share = render(<PageStage {...props} mode="share" />);
    fireEvent.click(share.getByRole('button'));
    expect(onPatchElement).not.toHaveBeenCalled();
  });

  it('draws no stamp when the trip has no country to show', () => {
    const base = pageOf(null);
    const stamp = createDefaultElement('stamp', base, { id: 'sp', countryCode: null });
    const bare = { ...trip, countries: [] } as JournalTripDto;
    const { getByTestId } = render(
      <PageStage page={withElements(base, [stamp])} leaf={leaf(false)} trip={bare} today={TODAY} mode="read" />
    );
    expect(getByTestId('book-element-sp')).toBeEmptyDOMElement();
  });

  it('keeps the arrived day header clear of the weather slot and truncates a long title', () => {
    const w1 = findLayout('day-mix.v1')!.slots.find((slot) => slot.id === 'w1')!;
    const longTitle = 'Wanderung durch die Dolomiten zum Rifugio Auronzo und weiter';
    const longTrip = {
      ...trip,
      days: [{ ...day('past', 1, '2026-05-01'), title: longTitle }, trip.days![1]],
    } as JournalTripDto;
    const page = pageOf('past', 'day-mix.v1');

    const arrived = render(
      <PageStage page={page} leaf={leaf(false)} trip={longTrip} today={TODAY} mode="read" />
    );
    const header = arrived.getByTestId('book-page-header');
    const right = parseFloat(header.style.left) + parseFloat(header.style.width);
    expect(right).toBeLessThanOrEqual((w1.x / 100) * PAGE_W);

    const title = arrived.getByTestId('book-page-title');
    expect(title).toHaveTextContent(longTitle);
    expect(title.style).toMatchObject({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    arrived.unmount();

    const upcoming = render(
      <PageStage page={page} leaf={leaf(true)} trip={longTrip} today={TODAY} mode="read" />
    );
    expect(parseFloat(upcoming.getByTestId('book-page-header').style.width)).toBeGreaterThan(
      (w1.x / 100) * PAGE_W
    );
  });
  it('sets the opener title in its box down to the map slot, also for a migrated opener without a layout', () => {
    const slots = findLayout('opener.v1')!.slots;
    const title = slots.find((s) => s.id === 'title')!;
    const slot = { ...title, h: slots.find((s) => s.id === 'map')!.y - title.y };
    const opener = { id: 'o', kind: 'opener', arrangedBy: 'user', elements: [] } as JournalPageDocV2;
    const { getByTestId } = render(
      <PageStage page={opener} leaf={{ ...leaf(false), kind: 'opener' }} trip={trip} today={TODAY} mode="read" />
    );
    expect(getByTestId('book-page-header').style).toMatchObject({
      left: `${slot.x}%`,
      top: `${slot.y}%`,
      width: `${slot.w}%`,
      height: `${slot.h}%`,
    });
  });
  it('puts the upcoming mark beside the day title in the header, and in the corner on a page without a header', () => {
    const upcomingDay = render(
      <PageStage page={pageOf('soon')} leaf={leaf(true)} trip={trip} today={TODAY} mode="read" />
    );
    const header = upcomingDay.getByTestId('book-page-header');
    const mark = upcomingDay.getByTestId('book-upcoming-mark');
    expect(header).toContainElement(mark);
    const column = upcomingDay.getByTestId('book-page-title-column');
    expect(column).toContainElement(upcomingDay.getByTestId('book-page-title'));
    expect(column).not.toContainElement(mark);
    upcomingDay.unmount();

    const custom = render(
      <PageStage page={pageOf(null)} leaf={leaf(true)} trip={trip} today={TODAY} mode="read" />
    );
    expect(custom.queryByTestId('book-page-header')).toBeNull();
    expect(custom.getByTestId('book-upcoming-mark').className).toContain('absolute');
  });
});
