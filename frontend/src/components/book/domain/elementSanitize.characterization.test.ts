import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DIVIDER_STYLE_OPTIONS,
  GALLERY_LAYOUT_OPTIONS,
  LOCATION_PIN_STYLE_OPTIONS,
  MAP_STYLE_OPTIONS,
  PHOTO_FRAME_OPTIONS,
  PHOTO_STRIP_STYLE_OPTIONS,
  QUOTE_STYLE_OPTIONS,
  STATS_STYLE_OPTIONS,
  STOPS_LAYOUT_OPTIONS,
  TICKET_MODE_OPTIONS,
  WEATHER_CONDITION_OPTIONS,
} from '../config/elementStyles';
import { ARCHIVAL_INK_IDS, NOTE_FONT_FAMILY_IDS, NOTE_PAPER_TINT_IDS } from '../config/palettes';
import { NOTE_DESIGN_IDS } from '../config/noteDesigns';
import { STAMP_DESIGN_IDS } from '../config/stampDesigns';
import { STICKER_COLOR_VARIANT_IDS, STICKER_IDS } from './chapterTypes';
import { sanitizeElementList } from './elementSanitize';

const ids = (options: readonly { id: string }[]) => options.map((o) => o.id);
const long = 'x'.repeat(20000);
const GARBAGE: unknown[] = [undefined, null, 0, -1, 1.5, 1e9, NaN, true, false, '', '   ', ' padded ', 'nope', 'toString', '__proto__', long, [], {}, [1, 'a'], { a: 1 }];

/** Every key some element type reads, with the values it accepts. */
const FIELDS: Record<string, readonly unknown[]> = {
  id: ['a', ' a ', 'b'],
  x: [10, -500, 500],
  y: [10, -500, 500],
  w: [40, 0, 500],
  h: [30, 0, 500],
  rotation: [5, 400],
  zIndex: [3.6, -5],
  locked: [true],
  slotId: ['slot', ' slot '],
  legacyNote: [true],
  dayId: ['d1', ' d1 '],
  dayNumber: [2, 0, -1],
  scope: ['day', 'all'],
  showConnectingLines: [false, true],
  countryCode: ['at', ' DE ', 'AUT'],
  stampStyle: STAMP_DESIGN_IDS,
  inkColor: ARCHIVAL_INK_IDS,
  style: [...ids(MAP_STYLE_OPTIONS), ...ids(STATS_STYLE_OPTIONS), ...ids(QUOTE_STYLE_OPTIONS), ...ids(LOCATION_PIN_STYLE_OPTIONS), ...ids(DIVIDER_STYLE_OPTIONS)],
  layout: [...ids(STOPS_LAYOUT_OPTIONS), ...ids(GALLERY_LAYOUT_OPTIONS)],
  fits: [{ p1: { x: 0.2, y: 0.3, zoom: 1.5 } }],
  attachmentId: ['p1', ' p1 ', 'x'.repeat(81)],
  caption: ['A caption'],
  showCaption: [false, true],
  frame: ids(PHOTO_FRAME_OPTIONS),
  fit: [{ x: 0.2, y: 0.3, zoom: 1.5 }],
  title: ['Title'],
  text: ['Text'],
  fontScale: [1.2, 0, 99],
  variant: [...NOTE_DESIGN_IDS, 'lined-untitled'],
  showHeading: [true, false],
  stickyColor: NOTE_PAPER_TINT_IDS,
  stickyDesign: ['plain', 'taped', 'lined', 'folded', 'pinned', 'torn'],
  fontFamily: NOTE_FONT_FAMILY_IDS,
  stickerId: STICKER_IDS,
  colorVariant: STICKER_COLOR_VARIANT_IDS,
  highlightLabel: ['Highlight'],
  distanceUnit: ['mi', 'km'],
  attribution: ['Someone'],
  mode: ids(TICKET_MODE_OPTIONS),
  originCode: ['VIE'],
  originLabel: ['Vienna'],
  destinationCode: ['BER'],
  destinationLabel: ['Berlin'],
  fromCode: ['GRZ'],
  fromLabel: ['Graz'],
  toCode: ['MUC'],
  toLabel: ['Munich'],
  carrier: ['Carrier'],
  lineNumber: ['RJ 1'],
  lineRef: ['RJ 2'],
  dateLabel: ['12 May'],
  timeLabel: ['10:00'],
  bookingRef: ['REF'],
  condition: ids(WEATHER_CONDITION_OPTIONS),
  tempHighC: [21.5, 500, -500],
  tempLowC: [-3, 500, -500],
  unit: ['F', 'C'],
  locationLabel: ['Harbour'],
  items: [[{ id: ' i1 ', text: 'Pack', checked: true }, { text: long }, null, 'x', { id: 'y'.repeat(100), checked: 'yes' }], Array.from({ length: 80 }, (_, i) => ({ id: `i${i}` }))],
  tint: NOTE_PAPER_TINT_IDS,
  stopId: ['s1', ' s1 ', 'y'.repeat(100)],
  label: ['Label'],
  coordinates: ['47.0, 15.4'],
  elevationLabel: ['353 m'],
  stripStyle: ids(PHOTO_STRIP_STYLE_OPTIONS),
  attachmentIds: [['a', ' b ', '', 3, 'c', 'd'], ['y'.repeat(100)]],
};

const TYPES = ['map', 'stamp', 'stops', 'gallery', 'photo', 'note', 'sticker', 'stats', 'quote', 'ticket', 'weather', 'checklist', 'location-pin', 'divider', 'photo-strip'] as const;
const REQUIRED: Record<string, unknown> = { attachmentId: 'p1', stickerId: STICKER_IDS[0], scope: 'day' };

const compact = (json: string) => json.replace(/([xy])\1{99,}/g, (run, char) => `${char}*${run.length}`);
const run = (raw: unknown) => compact(JSON.stringify(sanitizeElementList([raw], 1)));

function cases(type: string): unknown[] {
  const bare = { ...REQUIRED, type };
  const out: unknown[] = [{ type }, bare];
  const rounds = Math.max(...Object.values(FIELDS).map((values) => values.length));
  for (let round = 0; round < rounds; round += 1) {
    out.push({ ...Object.fromEntries(Object.entries(FIELDS).map(([key, values]) => [key, values[round % values.length]])), type });
  }
  for (const value of GARBAGE) out.push({ ...Object.fromEntries(Object.keys(FIELDS).map((key) => [key, value])), type });
  return out;
}

describe('sanitizeElementList serialized output', () => {
  beforeEach(() => {
    let n = 0;
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `00000000-0000-0000-0000-${String(n++).padStart(12, '0')}`);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(TYPES)('stays the same for %s', (type) => {
    expect(cases(type).map(run).join('\n')).toMatchSnapshot();
  });

  it('stays the same for non-elements and for lists with duplicates', () => {
    const list = [...GARBAGE, { type: 'unknown' }, { type: 'toString' }, { type: 5 }, { type: 'map' }, { type: 'map' }, { type: 'map', dayId: 'd1' }, { type: 'stamp' }, { type: 'stamp', countryCode: 'at' }, { type: 'stamp', countryCode: 'AT' }, { type: 'quote', id: 'a' }, { type: 'quote', id: 'a' }];
    expect(compact(JSON.stringify(sanitizeElementList(list, 100)))).toMatchSnapshot();
  });
});
