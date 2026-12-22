import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { DIVIDERS, TAB_COLOURS } from '../domain/catalog';
import { ChapterTabOptions } from './ChapterTabOptions';
import type { BookEdits } from '../state/editingApi';

beforeAll(() => setAppLocale('en'));

function setup(look = { colour: 'navy', divider: 'index' }) {
  const setChapterTab = vi.fn();
  const edits = { contents: { setChapterTab } } as unknown as BookEdits;
  render(<ChapterTabOptions tripId="t1" look={look} edits={edits} touch={false} wrap={false} />);
  return setChapterTab;
}

describe('chapter tab options', () => {
  it('offers every tab colour and divider with the current ones pressed', () => {
    setup();
    for (const id of TAB_COLOURS) expect(screen.getByTestId(`chapter-tab-colour-${id}`)).toBeInTheDocument();
    for (const id of DIVIDERS) expect(screen.getByTestId(`chapter-tab-divider-${id}`)).toBeInTheDocument();
    expect(screen.getByTestId('chapter-tab-colour-navy')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('chapter-tab-colour-oxblood')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('chapter-tab-divider-index')).toHaveAttribute('aria-pressed', 'true');
  });

  it('a pick writes that one choice for this chapter', () => {
    const set = setup();
    fireEvent.click(screen.getByTestId('chapter-tab-colour-oxblood'));
    expect(set).toHaveBeenLastCalledWith('t1', { colour: 'oxblood' });
    fireEvent.click(screen.getByTestId('chapter-tab-divider-flag'));
    expect(set).toHaveBeenLastCalledWith('t1', { divider: 'flag' });
  });

  it('pressing what is already on writes nothing, so no empty undo step is made', () => {
    const set = setup();
    fireEvent.click(screen.getByTestId('chapter-tab-colour-navy'));
    fireEvent.click(screen.getByTestId('chapter-tab-divider-index'));
    expect(set).not.toHaveBeenCalled();
  });

  it('names its controls in the app language', () => {
    setup();
    expect(screen.getByTestId('chapter-tab-colour-navy')).toHaveAccessibleName('Navy');
    expect(screen.getByTestId('chapter-tab-divider-flag')).toHaveTextContent('Flag');
  });
});
