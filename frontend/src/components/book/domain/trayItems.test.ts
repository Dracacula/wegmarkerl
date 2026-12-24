import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterDocument';
import { addElementToPage, buildTrayElement, placeElementAt, suggestedLayoutIds, trayItemStatus } from './trayItems';

const el = (extra: Record<string, unknown>) => ({ rotation: 0, zIndex: 1, x: 5, y: 5, w: 20, h: 10, ...extra }) as unknown as JournalElement;
const page = (id: string, extra: Partial<JournalPageDocV2> = {}, elements: JournalElement[] = []) =>
  ({ id, kind: 'day', arrangedBy: 'auto', dayId: 'd1', dayNumber: 1, ...extra, elements }) as JournalPageDocV2;
const doc = (...pages: JournalPageDocV2[]): JournalDocumentV2 => ({ version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages });

const trip = (extra: Partial<JournalTripDto> = {}): JournalTripDto =>
  ({
    tripId: 't',
    title: 'T',
    countries: [],
    stops: [],
    images: [],
    days: [
      { dayId: 'd1', dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'One', isUpcoming: false, weather: { condition: 'rain', tempMinC: 8, tempMaxC: 15.5, locationLabel: 'Porto', date: '2026-06-14' } },
      { dayId: 'd2', dayNumber: 2, kind: 'Day', date: '2026-06-15', title: 'Two', isUpcoming: false, weather: null },
      { dayId: 'd3', dayNumber: 3, kind: 'Day', date: '2026-06-20', title: 'Three', isUpcoming: true, weather: null },
    ],
    ...extra,
  }) as unknown as JournalTripDto;

describe('trayItemStatus', () => {
  it('lets a map in once per chapter, whatever the page', () => {
    const withMap = doc(page('a', {}, [el({ id: 'm', type: 'map' })]), page('b', { dayId: 'd2' }));
    const status = trayItemStatus('map', undefined, { doc: withMap, page: withMap.pages[1], trip: trip() });
    expect(status).toEqual({ disabled: true, reason: { key: 'book.tray.reason.mapUsed' } });
    const empty = doc(page('a'));
    expect(trayItemStatus('map', undefined, { doc: empty, page: empty.pages[0], trip: trip() }).disabled).toBe(false);
  });

  it('stamps a country once and never one the trip has not reached', () => {
    const t = trip({ countries: [{ code: 'PT', state: 'Scratched', isFirstVisit: true }, { code: 'ES', state: 'Planned', isFirstVisit: true }, { code: 'FR', state: 'UnderFoil', isFirstVisit: false }] });
    const d = doc(page('a', {}, [el({ id: 's', type: 'stamp', countryCode: 'PT' })]));
    const ctx = { doc: d, page: d.pages[0], trip: t };
    expect(trayItemStatus('stamp', { countryCode: 'PT' }, ctx).reason?.key).toBe('book.tray.reason.stampUsed');
    expect(trayItemStatus('stamp', { countryCode: 'es' }, ctx).reason?.key).toBe('book.tray.reason.stampLocked');
    expect(trayItemStatus('stamp', { countryCode: 'XX' }, ctx).reason?.key).toBe('book.tray.reason.stampLocked');
    expect(trayItemStatus('stamp', { countryCode: 'FR' }, ctx).disabled).toBe(false);
    expect(trayItemStatus('stamp', undefined, ctx).reason?.key).toBe('book.tray.reason.noCountry');
  });

  it('refuses everything on a page at the element limit', () => {
    const full = doc(page('a', {}, Array.from({ length: 40 }, (_, i) => el({ id: `e${i}`, type: 'divider' }))));
    expect(trayItemStatus('note', undefined, { doc: full, page: full.pages[0], trip: trip() }).reason?.key).toBe('book.tray.reason.pageFull');
  });
});

describe('buildTrayElement weather', () => {
  const ctxOn = (pageId: string, dayId: string) => ({ doc: doc(page(pageId, { dayId })), page: page(pageId, { dayId }), trip: trip() });

  it('fills a past day from its stored snapshot', () => {
    const weather = buildTrayElement('weather', undefined, ctxOn('a', 'd1'));
    expect(weather).toMatchObject({ type: 'weather', condition: 'rain', tempHighC: 15.5, tempLowC: 8, locationLabel: 'Porto', dateLabel: '2026-06-14' });
  });

  it('leaves the plate empty for a day without a snapshot, and for an upcoming day', () => {
    for (const dayId of ['d2', 'd3']) {
      const weather = buildTrayElement('weather', undefined, ctxOn('a', dayId));
      expect(weather).toMatchObject({ type: 'weather', tempHighC: null, tempLowC: null, locationLabel: '' });
    }
  });
});

describe('buildTrayElement from the trip', () => {
  it('scopes stops and gallery to the page day and a map to its day', () => {
    const ctx = { doc: doc(page('a')), page: page('a'), trip: trip() };
    expect(buildTrayElement('stops', undefined, ctx)).toMatchObject({ scope: 'day', dayId: 'd1' });
    expect(buildTrayElement('gallery', undefined, ctx)).toMatchObject({ scope: 'day', dayId: 'd1' });
    expect(buildTrayElement('map', undefined, ctx)).toMatchObject({ dayId: 'd1' });
  });

  it('names the stamp country in capitals and picks the sticker asked for', () => {
    const ctx = { doc: doc(page('a')), page: page('a'), trip: trip() };
    expect(buildTrayElement('stamp', { countryCode: 'pt' }, ctx)).toMatchObject({ countryCode: 'PT' });
    expect(buildTrayElement('sticker', { stickerId: 'sunburst' }, ctx)).toMatchObject({ stickerId: 'sunburst' });
  });

  it('takes the first located stop of the day for a location pin', () => {
    const t = trip({ stops: [{ stopId: 's0', dayId: 'd1', title: 'Nowhere', latitude: null, longitude: null } as never, { stopId: 's1', dayId: 'd1', title: 'Ribeira', latitude: 41.14, longitude: -8.61 } as never] });
    expect(buildTrayElement('location-pin', undefined, { doc: doc(page('a')), page: page('a'), trip: t })).toMatchObject({ stopId: 's1', label: 'Ribeira', coordinates: '41.1400, -8.6100' });
  });
});

describe('placing', () => {
  it('a dropped element is free and kept inside the page', () => {
    const slotted = el({ id: 'x', type: 'note', slotId: 'n1', w: 30, h: 20 });
    const placed = placeElementAt(slotted, { x: 150, y: -50 });
    expect(placed.slotId).toBeUndefined();
    expect(placed.x).toBeLessThan(100);
    expect(placed.y).toBeGreaterThan(-50);
    expect(placed.w).toBe(30);
  });

  it('adding stops at the page limit and marks the page as the user’s', () => {
    const full = doc(page('a', {}, Array.from({ length: 40 }, (_, i) => el({ id: `e${i}`, type: 'divider' }))));
    expect(addElementToPage(full, 'a', el({ id: 'n', type: 'note' }))).toBe(full);
    const roomy = addElementToPage(doc(page('a')), 'a', el({ id: 'n', type: 'note' }));
    expect(roomy.pages[0].elements).toHaveLength(1);
    expect(roomy.pages[0].arrangedBy).toBe('user');
  });
});

describe('suggestedLayoutIds', () => {
  it('follows what the trip holds for the day', () => {
    const stops = [{ stopId: 's', dayId: 'd1', title: 'A' } as never];
    expect(suggestedLayoutIds({ page: page('a'), trip: trip({ stops }) })).toEqual(['map-stops.v1', 'diary.v1']);
    expect(suggestedLayoutIds({ page: page('a'), trip: trip() })).toEqual(['diary.v1']);
    const withTicket = trip().days!.map((d) => (d.dayId === 'd1' ? { ...d, hasTicket: true } : d));
    expect(suggestedLayoutIds({ page: page('a'), trip: trip({ days: withTicket }) })).toEqual(['ticket-note.v1', 'diary.v1']);
    expect(suggestedLayoutIds({ page: page('b', { dayId: 'd2', dayNumber: 2 }), trip: trip({ days: withTicket }) })).toEqual(['diary.v1']);
  });
});
