import { describe, expect, it } from 'vitest';
import { defaultBookDocument, type JournalBookDocument } from './bookDocument';
import { DIVIDERS, TAB_COLOURS } from './catalog';
import { resolveChapterTab, resolveChapterTabs } from './chapterTabs';

const IDS = ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'];

const withEntries = (chapters: JournalBookDocument['contents']['chapters']): JournalBookDocument => {
  const doc = defaultBookDocument();
  return { ...doc, contents: { ...doc.contents, chapters } };
};

describe('chapter tab look', () => {
  it('an explicit colour and divider win over the fallback', () => {
    const doc = withEntries({ t2: { colour: 'brass', divider: 'flag' } });
    expect(resolveChapterTab(doc, 't2', IDS)).toEqual({ colour: 'brass', divider: 'flag' });
  });

  it('without a choice the colours cycle in book order and the divider is the index tab', () => {
    const looks = resolveChapterTabs(defaultBookDocument(), IDS);
    expect(IDS.map((id) => looks.get(id)!.colour)).toEqual(IDS.map((_, i) => TAB_COLOURS[i % TAB_COLOURS.length]));
    expect(IDS.every((id) => looks.get(id)!.divider === DIVIDERS[0] && DIVIDERS[0] === 'index')).toBe(true);
  });

  it('a hidden chapter does not use up a place in the cycle', () => {
    const doc = withEntries({ t1: { hidden: true } });
    const looks = resolveChapterTabs(doc, IDS);
    expect(looks.get('t2')!.colour).toBe(TAB_COLOURS[0]);
    expect(looks.get('t3')!.colour).toBe(TAB_COLOURS[1]);
  });

  it('an unknown colour or divider id falls back instead of reaching the page', () => {
    const doc = withEntries({ t2: { colour: 'neon', divider: 'zigzag' } });
    expect(resolveChapterTab(doc, 't2', IDS)).toEqual({ colour: TAB_COLOURS[1], divider: 'index' });
  });

  it('the look of a chapter does not depend on which tabs are drawn, only on the book order', () => {
    const doc = withEntries({ t4: { colour: 'sand' } });
    const all = resolveChapterTabs(doc, IDS);
    expect(resolveChapterTab(doc, 't5', IDS)).toEqual(all.get('t5'));
    expect(all.get('t4')!.colour).toBe('sand');
    expect(all.get('t5')!.colour).toBe(TAB_COLOURS[4]);
  });

  it('a chapter missing from the list takes the first colour', () => {
    expect(resolveChapterTab(defaultBookDocument(), 'nope', IDS).colour).toBe(TAB_COLOURS[0]);
  });
});
