import { describe, expect, it } from 'vitest';
// @ts-expect-error the flow helper is plain JavaScript without types
import { clearHeaderBand as mirror } from '../../../../../docs/design/2026-12-17-journal-book-v2/flows/headerBand.mjs';
import { clearHeaderBand } from './headerBand';
import { note, page, photo } from './fixtures.testutil';

const BOXES = [
  { x: 8, y: 10, w: 84, h: 52 },
  { x: 8, y: 6, w: 50, h: 9 },
  { x: 72, y: 8, w: 20, h: 30 },
  { x: 30, y: 2, w: 20, h: 1 },
  { x: 8, y: 40, w: 30, h: 20 },
  { x: 8, y: 12, w: 84, h: 52 },
  { x: 70, y: 22, w: 25, h: 18 },
];
const TYPES = ['note', 'photo', 'sticker', 'weather'] as const;

describe('the flow helper that normalizes the stored demo book', () => {
  it('moves blocks out of the header band exactly like the app, on day, upcoming-day, opener and laid-out pages', () => {
    for (const kind of ['day', 'opener', 'custom'] as const) {
      for (const layoutId of [undefined, 'big-photo.v1']) {
        for (const upcoming of [false, true]) {
          const elements = BOXES.flatMap((box, i) =>
            TYPES.map((type) => ({ ...(type === 'photo' ? photo(`${i}${type}`, box) : note(`${i}${type}`, box)), type })),
          ) as ReturnType<typeof note>[];
          const source = page('p', elements, { kind, layoutId, arrangedBy: 'user' });
          expect(mirror(source, upcoming).elements, `${kind} ${layoutId} ${upcoming}`).toEqual(clearHeaderBand(source, upcoming).elements);
        }
      }
    }
  });
});
