import { describe, expect, it } from 'vitest';
import type { JournalElement, NoteElement } from '../domain/chapterTypes';
import { NOTE_DESIGN_IDS } from './noteDesigns';
import { currentChoice, optionGroups, presentationOf, withChoice } from './itemOptions';

const note = (extra: object) => ({ id: 'n', type: 'note', text: '', fontScale: 1, x: 0, y: 0, w: 10, h: 10, rotation: 0, zIndex: 1, ...extra }) as unknown as JournalElement;
const group = (el: JournalElement, field: string) => optionGroups(el).find((g) => g.field === field);

describe('note header switch and sticky designs', () => {
  it.each(NOTE_DESIGN_IDS)('%s offers the header switch', (variant) => {
    expect(presentationOf(group(note({ variant }), 'showHeading')!)).toBe('switch');
  });

  it('follows the design default until picked, and stores a boolean', () => {
    const el = note({ variant: 'sticky' });
    expect(currentChoice(el, group(el, 'showHeading')!)).toBe('off');
    const on = withChoice(el, 'showHeading', 'on') as NoteElement;
    expect(on.showHeading).toBe(true);
    expect(currentChoice(on, group(on, 'showHeading')!)).toBe('on');
  });

  it('only a sticky note picks a sticky design', () => {
    expect(group(note({ variant: 'sticky' }), 'stickyDesign')!.choices).toHaveLength(6);
    expect(group(note({ variant: 'lined' }), 'stickyDesign')).toBeUndefined();
  });
});
