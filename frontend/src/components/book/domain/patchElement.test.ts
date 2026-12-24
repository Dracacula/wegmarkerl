import { describe, expect, it } from 'vitest';
import type { NoteElement } from './chapterTypes';
import { doc, note, page } from './fixtures.testutil';
import { patchPageElement } from './patchElement';

const migrated = () => doc(page('p', [note('n', { text: 'private memory', legacyNote: true } as Partial<NoteElement>)]));
const patched = (patch: Partial<NoteElement>) => patchPageElement(migrated(), 0, 'n', (el) => ({ ...el, ...patch }) as NoteElement).pages[0].elements[0];

describe('patchPageElement', () => {
  it('a migrated note goes onto links once its text changes, and is remembered as an edited old note', () => {
    const edited = patched({ text: 'for everyone' });
    expect(edited).toMatchObject({ text: 'for everyone', legacyNoteEdited: true });
    expect('legacyNote' in edited).toBe(false);
  });

  it('stays an edited old note through more edits, until it is emptied', () => {
    const write = (from: ReturnType<typeof migrated>, text: string) => patchPageElement(from, 0, 'n', (el) => ({ ...el, text }) as NoteElement);
    const twice = write(write(migrated(), 'one'), 'two');
    expect(twice.pages[0].elements[0]).toMatchObject({ text: 'two', legacyNoteEdited: true });
    const rewritten = write(write(twice, ' '), 'something new').pages[0].elements[0];
    expect(rewritten).toMatchObject({ text: 'something new' });
    expect('legacyNoteEdited' in rewritten).toBe(false);
  });

  it('a migrated note stays private when only its look or place changes', () => {
    expect(patched({ x: 33, fontScale: 1.2 })).toMatchObject({ text: 'private memory', legacyNote: true, x: 33 });
  });
});
