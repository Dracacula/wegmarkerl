import { describe, expect, it } from 'vitest';
import type { NoteElement } from './chapterTypes';
import { doc, note, page } from './fixtures.testutil';
import { patchPageElement } from './patchElement';

const migrated = () => doc(page('p', [note('n', { text: 'private memory', legacyNote: true } as Partial<NoteElement>)]));
const patched = (patch: Partial<NoteElement>) => patchPageElement(migrated(), 0, 'n', (el) => ({ ...el, ...patch }) as NoteElement).pages[0].elements[0];

describe('patchPageElement', () => {
  it('a migrated note stops being private once its text changes', () => {
    const edited = patched({ text: 'for everyone' });
    expect(edited).toMatchObject({ text: 'for everyone' });
    expect('legacyNote' in edited).toBe(false);
  });

  it('a migrated note stays private when only its look or place changes', () => {
    expect(patched({ x: 33, fontScale: 1.2 })).toMatchObject({ text: 'private memory', legacyNote: true, x: 33 });
  });
});
