import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CURL } from '../config/motion';
import { BOOK_LAYERS } from '../config/shell';
import { BookShell } from './BookShell';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const base = {
  mode: 'spread' as const,
  left: <div />,
  right: <div />,
  stack: { left: 0, right: 0 },
  pageLabel: '',
  canPrev: true,
  canNext: true,
  onPrev: () => {},
  onNext: () => {},
  closed: false,
  fixtures: null,
};
const curl = (side: 'prev' | 'next') => screen.getByTestId(`book-turn-${side}`);

describe('page curl', () => {
  it('is a real button per outer corner, so click, Enter and Space turn the page', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<BookShell {...base} onPrev={onPrev} onNext={onNext} />);
    for (const side of ['prev', 'next'] as const) {
      expect(curl(side).tagName).toBe('BUTTON');
      expect(curl(side)).toHaveAttribute('type', 'button');
      fireEvent.click(curl(side));
    }
    expect(curl('prev')).toHaveAccessibleName('book.nav.prevPages');
    expect(curl('next')).toHaveAccessibleName('book.nav.nextPages');
    expect(screen.getByTestId('book-leaf-left')).toContainElement(curl('prev'));
    expect(screen.getByTestId('book-leaf-right')).toContainElement(curl('next'));
    expect(onPrev).toHaveBeenCalledOnce();
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('keeps a 44 px target on screen at every book scale', () => {
    render(<BookShell {...base} />);
    expect(curl('next').style.width).toBe(`${CURL.targetPx}px`);
    expect(curl('next').style.height).toBe(`${CURL.targetPx}px`);
    expect(curl('next').style.transform).toContain('var(--book-scale');
  });

  it('is absent where the book cannot turn', () => {
    render(<BookShell {...base} canPrev={false} canNext={false} />);
    expect(screen.queryByTestId('book-turn-prev')).toBeNull();
    expect(screen.queryByTestId('book-turn-next')).toBeNull();
  });

  it('sits on both bottom corners of the single page', () => {
    render(<BookShell {...base} mode="single" left={null} />);
    expect(screen.getByTestId('book-leaf-right')).toContainElement(curl('prev'));
    expect(screen.getByTestId('book-leaf-right')).toContainElement(curl('next'));
  });

  it('lies above page items and the ribbon, under the tabs, markers and stickies', () => {
    render(<BookShell {...base} />);
    expect(curl('next').style.zIndex).toBe(String(BOOK_LAYERS.curl));
    expect(curl('next').style.pointerEvents).toBe('');
    const order = [BOOK_LAYERS.todayRibbon, BOOK_LAYERS.curl, BOOK_LAYERS.chapterTabs, BOOK_LAYERS.markers, BOOK_LAYERS.stickies, BOOK_LAYERS.selection];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
  });

  it.each([['a selection', { hasSelection: true }], ['a turning sheet', { turning: true }]])('takes no press under %s', (_, props) => {
    render(<BookShell {...base} {...props} />);
    expect(curl('next').style.pointerEvents).toBe('none');
  });

  it('marks the section while the book is designed', () => {
    const { rerender } = render(<BookShell {...base} />);
    expect(screen.getByTestId('book')).not.toHaveAttribute('data-design');
    rerender(<BookShell {...base} designing />);
    expect(screen.getByTestId('book')).toHaveAttribute('data-design', 'true');
  });
});
