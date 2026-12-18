import { describe, expect, it } from 'vitest';
import en from '@/i18n/en.json';
import de from '@/i18n/de.json';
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
    expect(fields('lined')).toEqual(['variant', 'fontFamily']);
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
});
