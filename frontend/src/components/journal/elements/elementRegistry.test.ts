import { describe, expect, it } from 'vitest';
import {
  ELEMENT_PLUGIN_IDS,
  getElementPlugin,
  getElementPlugins,
  getElementPluginsByCategory,
  registerElementPlugin,
  unregisterElementPlugin,
} from './registry';
import {
  parseJournalDocument,
  serializeJournalDocument,
  type JournalDocumentV1,
} from '../journalDocument';
import { NOTE_DESIGNS } from '@/components/book/config/noteDesigns';
import { STAMP_DESIGNS } from '@/components/book/config/stampDesigns';
import { ARCHIVAL_INK_PALETTE } from '@/components/book/config/palettes';

describe('element plug-in registry and zero-hardcoding extensibility', () => {
  it('registers all 15 built-in journal elements including the 4 new keepsakes', () => {
    const ids = getElementPlugins().map((plugin) => plugin.type);
    expect(ids).toEqual(expect.arrayContaining([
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
    ]));
    expect(ELEMENT_PLUGIN_IDS).toHaveLength(15);
    expect(getElementPluginsByCategory('keepsakes').length).toBeGreaterThanOrEqual(4);
  });

  it('allows dynamically registering and cleanly removing a custom plugin without touching core logic', () => {
    const customType = 'custom-test-widget' as never;
    const basePlugin = getElementPlugin('quote');
    expect(basePlugin).toBeDefined();
    registerElementPlugin({
      ...basePlugin!,
      type: customType,
      labelKey: 'custom.test',
    });

    expect(getElementPlugin(customType)).toBeDefined();

    unregisterElementPlugin(customType);
    expect(getElementPlugin(customType)).toBeUndefined();
  });

  it('allows multiple distinct per-country stamps in one chapter while rejecting duplicate countries', () => {
    const doc: JournalDocumentV1 = {
      version: 1,
      generatedDayKeys: [],
      pages: [
        {
          id: 'p1',
          elements: [
            {
              id: 'st-at',
              type: 'stamp',
              x: 10,
              y: 10,
              w: 24,
              h: 18,
              rotation: -3,
              zIndex: 1,
              countryCode: 'AT',
              stampStyle: 'round',
              inkColor: 'terracotta',
            },
            {
              id: 'st-it',
              type: 'stamp',
              x: 40,
              y: 10,
              w: 24,
              h: 18,
              rotation: 2,
              zIndex: 2,
              countryCode: 'IT',
              stampStyle: 'oval',
              inkColor: 'navy',
            },
            {
              id: 'st-at-dup',
              type: 'stamp',
              x: 70,
              y: 10,
              w: 24,
              h: 18,
              rotation: 0,
              zIndex: 3,
              countryCode: 'AT',
              stampStyle: 'wax-seal',
              inkColor: 'forest',
            },
          ],
        },
      ],
    };

    const parsed = parseJournalDocument(serializeJournalDocument(doc));
    const stamps = parsed.pages[0].elements.filter((el) => el.type === 'stamp');
    expect(stamps).toHaveLength(2);
    expect(stamps.map((s) => s.countryCode)).toEqual(['AT', 'IT']);
    expect(stamps[0]).toMatchObject({ stampStyle: 'round', inkColor: 'terracotta' });
    expect(stamps[1]).toMatchObject({ stampStyle: 'oval', inkColor: 'navy' });
  });

  it('supports all 6 note designs with independent showHeading true/false and normalizes legacy lined-untitled', () => {
    expect(NOTE_DESIGNS.map((d) => d.id)).toEqual([
      'lined',
      'unlined',
      'sticky',
      'grid',
      'index-card',
      'torn-paper',
    ]);
    expect(STAMP_DESIGNS.map((d) => d.id)).toEqual([
      'round',
      'rectangle',
      'oval',
      'diamond',
      'wax-seal',
    ]);
    expect(ARCHIVAL_INK_PALETTE.map((c) => c.id)).toEqual([
      'terracotta',
      'forest',
      'navy',
      'brass',
      'charcoal',
    ]);

    const raw = JSON.stringify({
      version: 1,
      generatedDayKeys: [],
      pages: [
        {
          id: 'p1',
          elements: [
            {
              id: 'n-legacy',
              type: 'note',
              x: 8,
              y: 10,
              w: 40,
              h: 20,
              rotation: 0,
              zIndex: 1,
              variant: 'lined-untitled',
              text: 'Legacy note',
              fontScale: 1,
            },
            {
              id: 'n-sticky-head',
              type: 'note',
              x: 52,
              y: 10,
              w: 40,
              h: 20,
              rotation: 0,
              zIndex: 2,
              variant: 'sticky',
              showHeading: true,
              stickyColor: 'sage',
              fontFamily: 'handwritten',
              title: 'Quick List',
              text: 'Gelato spot',
              fontScale: 1,
            },
            {
              id: 'n-sticky-nohead',
              type: 'note',
              x: 8,
              y: 35,
              w: 40,
              h: 20,
              rotation: 0,
              zIndex: 3,
              variant: 'sticky',
              showHeading: false,
              stickyColor: 'yellow',
              text: 'Pure sticky',
              fontScale: 1,
            },
            {
              id: 'n-grid',
              type: 'note',
              x: 52,
              y: 35,
              w: 40,
              h: 20,
              rotation: 0,
              zIndex: 4,
              variant: 'grid',
              showHeading: true,
              text: 'Field grid note',
              fontScale: 1,
            },
          ],
        },
      ],
    });

    const parsed = parseJournalDocument(raw);
    const notes = parsed.pages[0].elements.filter((el) => el.type === 'note');
    expect(notes).toHaveLength(4);
    expect(notes[0]).toMatchObject({ variant: 'lined', showHeading: false });
    expect(notes[1]).toMatchObject({
      variant: 'sticky',
      showHeading: true,
      stickyColor: 'sage',
      fontFamily: 'handwritten',
    });
    expect(notes[2]).toMatchObject({ variant: 'sticky', showHeading: false });
    expect(notes[3]).toMatchObject({ variant: 'grid', showHeading: true });
  });

  it('round-trips the 4 new elements (checklist, location-pin, divider, photo-strip)', () => {
    const doc: JournalDocumentV1 = {
      version: 1,
      generatedDayKeys: [],
      pages: [
        {
          id: 'p1',
          elements: [
            {
              id: 'chk-1',
              type: 'checklist',
              x: 8,
              y: 10,
              w: 40,
              h: 24,
              rotation: 0,
              zIndex: 1,
              title: 'Top Moments',
              items: [
                { id: 'i1', text: 'Sunrise cable car', checked: true },
                { id: 'i2', text: 'Lake swim', checked: false },
              ],
            },
            {
              id: 'pin-1',
              type: 'location-pin',
              x: 52,
              y: 10,
              w: 40,
              h: 14,
              rotation: 0,
              zIndex: 2,
              label: 'Dolomites',
              coordinates: '46.5405° N, 12.1357° E',
              elevationLabel: '2,140 m',
              style: 'badge',
            },
            {
              id: 'div-1',
              type: 'divider',
              x: 8,
              y: 40,
              w: 84,
              h: 9,
              rotation: 0,
              zIndex: 3,
              label: 'Day 2 · Alpine Pass',
              style: 'ribbon',
              inkColor: 'terracotta',
            },
            {
              id: 'strip-1',
              type: 'photo-strip',
              x: 68,
              y: 52,
              w: 22,
              h: 38,
              rotation: -2,
              zIndex: 4,
              attachmentIds: ['att-1', 'att-2', 'att-3'],
              caption: 'Mountain moments',
              stripStyle: 'classic',
            },
          ],
        },
      ],
    };

    const parsed = parseJournalDocument(serializeJournalDocument(doc));
    expect(parsed.pages[0].elements).toHaveLength(4);
    expect(parsed.pages[0].elements.map((e) => e.type)).toEqual([
      'checklist',
      'location-pin',
      'divider',
      'photo-strip',
    ]);
  });
});
