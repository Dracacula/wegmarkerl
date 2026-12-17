import { describe, expect, it } from 'vitest';
import { PAGE_H } from './stage';
import { PAGE_CHROME } from './pageChrome';
import { LAYOUTS } from '../domain/catalog';

// Slots below this share of the page sit beside the header (the weather slot w1, a full-bleed photo) and may overlap it on purpose.
const BESIDE_HEADER_MAX_PCT = 10;

describe('day page header chrome', () => {
  it('ends above every content slot of the day layouts', () => {
    const headerBottom = PAGE_CHROME.headerY + PAGE_CHROME.headerH;
    const covered = LAYOUTS.filter((layout) => !layout.internal);
    const checked: string[] = [];

    for (const layout of covered) {
      for (const slot of layout.slots.filter((s) => s.y >= BESIDE_HEADER_MAX_PCT)) {
        checked.push(`${layout.id}/${slot.id}`);
        expect((slot.y / 100) * PAGE_H, `${layout.id}/${slot.id}`).toBeGreaterThanOrEqual(headerBottom);
      }
    }
    // photo-note, two-photos, photo-grid, map-stops, diary, ticket-note and day-mix are covered; big-photo (y 5), day-mix w1 (y 3) and the internal opener/contents are not.
    expect(checked).toContain('ticket-note.v1/t1');
    expect(checked).toContain('day-mix.v1/p1');
    expect(checked).not.toContain('big-photo.v1/p1');
    expect(checked).not.toContain('day-mix.v1/w1');
  });
});
