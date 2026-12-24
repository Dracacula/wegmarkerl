import { describe, expect, it } from 'vitest';
import { resolveNoteDesign } from '../../config/noteDesigns';
import type { NoteElement } from '../../domain/chapterDocument';
import { noteLook } from './noteLook';

const lookOf = (variant: NoteElement['variant']) => noteLook({ type: 'note', text: '', fontScale: 1, variant } as NoteElement, resolveNoteDesign(variant));

describe('noteLook', () => {
  it('leaves an untinted design on the page ink without a paper fill', () => {
    const look = lookOf('lined');
    expect(resolveNoteDesign('lined').usesPaperTint).toBe(false);
    expect(look.surface.backgroundColor).toBe('transparent');
    expect(look.textColor).toBe('var(--book-ink)');
  });

  it('fills a tinted design with its paper tint', () => {
    const look = lookOf('sticky');
    expect(look.surface.backgroundColor).toBe(look.tint.bgHex);
    expect(look.textColor).toBe(look.tint.textHex);
  });

  it('rules the writing area only on ruled designs', () => {
    expect(lookOf('lined').body.backgroundImage).toContain('repeating-linear-gradient');
    expect(lookOf('unlined').body.backgroundImage).toBeUndefined();
  });
});
