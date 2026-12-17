import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import type { JournalElement } from './journalDocument';
import {
  autoArrangePageElements,
  buildRichKeepsakeChapterDocument,
} from './journalLayout';

function makeTrip(overrides: Partial<JournalTripDto> = {}): JournalTripDto {
  return {
    tripId: 'trip-alpine-1',
    title: 'Alpine Autumn',
    startDate: '2026-09-12',
    endDate: '2026-09-15',
    countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
    stops: [
      {
        stopId: 's-1',
        title: 'Innsbruck',
        countryCode: 'AT',
        latitude: 47.2692,
        longitude: 11.4041,
        dayNumber: 1,
        dayId: 'day-1',
      },
      {
        stopId: 's-2',
        title: 'Hallstatt',
        countryCode: 'AT',
        latitude: 47.5622,
        longitude: 13.6493,
        dayNumber: 2,
        dayId: 'day-2',
      },
    ],
    note: 'Crisp air over the peaks and warm apple strudel by the river.',
    imageAttachmentIds: ['img-1'],
    images: [
      {
        id: 'img-1',
        label: 'Morning light',
        dayId: 'day-1',
        createdAt: '2026-09-12T10:00:00Z',
      },
    ],
    canUploadPhotos: true,
    days: [
      { dayId: 'day-1', kind: 'Day', date: '2026-09-12', dayNumber: 1, title: 'Day 1', isUpcoming: false },
      { dayId: 'day-2', kind: 'Day', date: '2026-09-13', dayNumber: 2, title: 'Day 2', isUpcoming: false },
    ],
    role: 'Owner',
    sharedJournalEnabled: false,
    ownerDisplayName: 'Alex',
    useSharedJournal: false,
    activeChapter: null,
    ...overrides,
  };
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  const tol = 0.05;
  return (
    a.x < b.x + b.w - tol &&
    a.x + a.w > b.x + tol &&
    a.y < b.y + b.h - tol &&
    a.y + a.h > b.y + tol
  );
}

describe('journalLayout (Stage B)', () => {
  it('autoArrangePageElements lays out messy unlocked elements cleanly with zero overlap inside safe margins', () => {
    const messy: JournalElement[] = [
      { id: 'n1', type: 'note', x: 10, y: 12, w: 60, h: 30, rotation: 8, zIndex: 1, text: 'Hello', fontScale: 1 },
      { id: 'w1', type: 'weather', x: 12, y: 14, w: 45, h: 25, rotation: -6, zIndex: 2, condition: 'sunny', unit: 'C' },
      { id: 'q1', type: 'quote', x: 15, y: 16, w: 45, h: 25, rotation: 5, zIndex: 3, text: 'Wander', style: 'serif' },
      { id: 's1', type: 'stops', x: 8, y: 15, w: 50, h: 30, rotation: -4, zIndex: 4, scope: 'all', dayId: null, dayNumber: null },
      { id: 'g1', type: 'gallery', x: 11, y: 18, w: 40, h: 28, rotation: 3, zIndex: 5, scope: 'all', dayId: null, dayNumber: null },
    ];

    const arranged = autoArrangePageElements(messy);
    expect(arranged).toHaveLength(messy.length);

    for (const el of arranged) {
      expect(el.x).toBeGreaterThanOrEqual(7);
      expect(el.x + el.w).toBeLessThanOrEqual(93.05);
      expect(el.y).toBeGreaterThanOrEqual(12);
      expect(el.y + el.h).toBeLessThanOrEqual(91.05);
      expect(el.rotation).toBe(0);
    }

    // Zero pairwise overlap among all arranged editorial blocks
    for (let i = 0; i < arranged.length; i++) {
      for (let j = i + 1; j < arranged.length; j++) {
        expect(rectsOverlap(arranged[i], arranged[j])).toBe(false);
      }
    }
  });

  it('autoArrangePageElements preserves locked elements in place', () => {
    const lockedNote: JournalElement = {
      id: 'locked-1',
      type: 'note',
      x: 22,
      y: 33,
      w: 44,
      h: 21,
      rotation: -7,
      zIndex: 4,
      text: 'Pinned note',
      fontScale: 1,
      locked: true,
    };
    const freeQuote: JournalElement = {
      id: 'free-1',
      type: 'quote',
      x: 1,
      y: 1,
      w: 20,
      h: 20,
      rotation: 12,
      zIndex: 1,
      text: 'Quote',
      style: 'serif',
    };

    const arranged = autoArrangePageElements([lockedNote, freeQuote]);
    const outLocked = arranged.find((e) => e.id === 'locked-1')!;
    const outFree = arranged.find((e) => e.id === 'free-1')!;

    expect(outLocked).toEqual(lockedNote);
    expect(outFree.x).toBe(7);
    expect(outFree.y).toBe(12);
    expect(outFree.rotation).toBe(0);
  });

  it('buildRichKeepsakeChapterDocument creates Intro Left (map, stamp, stats), Intro Right (stops, gallery, weather, quote, note), and Day 2 keepsake page', () => {
    const trip = makeTrip();
    const doc = buildRichKeepsakeChapterDocument(trip, 'en');

    expect(doc.version).toBe(1);
    expect(doc.generatedDayKeys).toContain('intro');
    expect(doc.generatedDayKeys).toContain('day-1');
    expect(doc.generatedDayKeys).toContain('day-2');
    expect(doc.pages).toHaveLength(3);

    // Intro Left (Page 0)
    const p0Types = doc.pages[0].elements.map((e) => e.type);
    expect(p0Types).toContain('map');
    expect(p0Types).toContain('stamp');
    expect(p0Types).toContain('stats');

    // Intro Right (Page 1)
    const p1Types = doc.pages[1].elements.map((e) => e.type);
    expect(p1Types).toContain('stops');
    expect(p1Types).toContain('gallery');
    expect(p1Types).toContain('weather');
    expect(p1Types).toContain('quote');
    expect(p1Types).toContain('note');

    const introNote = doc.pages[1].elements.find((e) => e.type === 'note');
    expect(introNote?.type === 'note' ? introNote.text : '').toBe(trip.note);

    // Day 2 (Page 2)
    const p2Types = doc.pages[2].elements.map((e) => e.type);
    expect(p2Types).toContain('stops');
    expect(p2Types).toContain('weather');
    expect(p2Types).toContain('quote');
    expect(p2Types).toContain('note');
  });

  it('buildRichKeepsakeChapterDocument omits stamp when no countries and gallery when no images', () => {
    const trip = makeTrip({
      countries: [],
      images: [],
      imageAttachmentIds: [],
      days: [{ dayId: 'day-1', kind: 'Day', date: '2026-09-12', dayNumber: 1, title: 'Day 1', isUpcoming: false }],
    });

    const doc = buildRichKeepsakeChapterDocument(trip, 'en');
    expect(doc.pages).toHaveLength(2);
    expect(doc.pages[0].elements.some((e) => e.type === 'stamp')).toBe(false);
    expect(doc.pages[1].elements.some((e) => e.type === 'gallery')).toBe(false);
    expect(doc.pages[1].elements.some((e) => e.type === 'weather')).toBe(true);
    expect(doc.pages[1].elements.some((e) => e.type === 'quote')).toBe(true);
  });
});
