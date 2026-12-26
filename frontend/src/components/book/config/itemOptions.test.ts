import { describe, expect, it } from 'vitest';
import en from '@/i18n/en.json';
import de from '@/i18n/de.json';
import type { JournalTripDto } from '@/lib/types';
import type { JournalElement } from '../domain/chapterTypes';
import { ITEM_OPTIONS, currentChoice, optionGroups, withChoice } from './itemOptions';

const lookup = (dict: unknown, key: string) => key.split('.').reduce<unknown>((cur, part) => (cur as Record<string, unknown> | undefined)?.[part], dict);
const el = (o: object) => ({ id: 'e', x: 0, y: 0, w: 10, h: 10, rotation: 0, zIndex: 1, ...o }) as JournalElement;

describe('item options registry', () => {
  it('every label resolves in both languages', () => {
    for (const groups of Object.values(ITEM_OPTIONS)) {
      for (const g of groups ?? []) {
        for (const key of [g.titleKey, ...g.choices.map((c) => c.labelKey)]) {
          expect(lookup(en, key), `en ${key}`).toBeTypeOf('string');
          expect(lookup(de, key), `de ${key}`).toBeTypeOf('string');
        }
      }
    }
  });

  it('types without choices have no groups', () => {
    expect(optionGroups(el({ type: 'sticker', stickerId: 'brass-pin' }))).toEqual([]);
    expect(optionGroups(el({ type: 'weather' }))).toEqual([]);
  });

  it('a note offers paper tint only for designs that use it', () => {
    const fields = (variant: string) => optionGroups(el({ type: 'note', text: '', fontScale: 1, variant })).map((g) => g.field);
    expect(fields('lined')).toEqual(['variant', 'showHeading', 'scrollable', 'fontFamily']);
    expect(fields('sticky')).toContain('stickyColor');
  });

  it('reads the element value, falls back to the first choice, and writes without mutating', () => {
    const photo = el({ type: 'photo', attachmentId: 'a' });
    const [frame] = optionGroups(photo);
    expect(currentChoice(photo, frame)).toBe('polaroid');
    const next = withChoice(photo, 'frame', 'deckle');
    expect(currentChoice(next, frame)).toBe('deckle');
    expect(photo).not.toHaveProperty('frame');
  });

  it.each([
    { type: 'stops', scope: 'all' },
    { type: 'checklist', items: [] },
    { type: 'quote', text: '' },
    { type: 'note', text: '', fontScale: 1 },
  ] as const)('$type can be made scrollable, and is not at first', (fields) => {
    const item = el(fields);
    const group = optionGroups(item).find((g) => g.field === 'scrollable')!;
    expect(currentChoice(item, group)).toBe('off');
    const on = withChoice(item, 'scrollable', 'on');
    expect(on).toHaveProperty('scrollable', true);
    expect(currentChoice(on, group)).toBe('on');
  });

  describe('stamp', () => {
    const trip = { tripId: 't', countries: [{ code: 'JP', state: 'UnderFoil' }, { code: 'NO', state: 'Scratched' }] } as unknown as JournalTripDto;
    const stamp = (countryCode: string) => el({ type: 'stamp', countryCode });
    const fields = (countryCode: string) => optionGroups(stamp(countryCode), { trip }).map((g) => g.field);

    it('a scratched stamp offers design and ink', () => {
      expect(fields('NO')).toEqual(['stampStyle', 'inkColor']);
    });

    it('a locked stamp keeps the design picker and hides the ink', () => {
      expect(fields('JP')).toEqual(['stampStyle']);
    });

    it('without a trip the ink stays, so existing callers keep working', () => {
      expect(optionGroups(stamp('JP')).map((g) => g.field)).toEqual(['stampStyle', 'inkColor']);
    });

    it('lists the visa box first and preselects it for a stamp without a stored style', () => {
      const [design] = optionGroups(stamp('JP'), { trip });
      expect(design.choices[0].id).toBe('visa');
      expect(currentChoice(stamp('JP'), design)).toBe('visa');
    });
  });
});
