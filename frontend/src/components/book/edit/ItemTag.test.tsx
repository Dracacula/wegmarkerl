import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { DESIGN } from '../config/design';
import type { JournalElement } from '../domain/chapterTypes';
import { ItemTag, type ItemActions } from './ItemTag';

beforeAll(() => setAppLocale('en'));

const actions: ItemActions = { forward: vi.fn(), backward: vi.fn(), duplicate: vi.fn(), moveToPage: vi.fn(), remove: vi.fn(), setOption: vi.fn() };
const note = (y: number, h = 15) => ({ id: 'n', type: 'note', text: 'x', fontScale: 1, variant: 'lined', x: 10, y, w: 40, h, rotation: 0, zIndex: 1 }) as JournalElement;
const placement = (y: number, h?: number) => {
  const { unmount } = render(<ItemTag element={note(y, h)} actions={actions} />);
  const value = screen.getByTestId('item-tag').getAttribute('data-placement');
  unmount();
  return value;
};

describe('ItemTag placement', () => {
  const third = DESIGN.tag.flipBelowPct;

  it('keeps one third of the page as the threshold', () => {
    expect(third).toBeCloseTo(100 / 3, 1);
  });

  it('opens below an element at the page top and just under a third', () => {
    expect(placement(0)).toBe('below');
    expect(placement(third - 0.5)).toBe('below');
  });

  it('opens above an element from a third down and near the bottom', () => {
    expect(placement(third + 0.5)).toBe('above');
    expect(placement(80, 15)).toBe('above');
  });

  it('keeps a tall top element inside the page', () => {
    render(<ItemTag element={note(10, 85)} actions={actions} />);
    expect(screen.getByTestId('item-tag').style.top).toContain('min(');
  });
});

describe('ItemTag labels', () => {
  it('shows icons only, with every action named for assistive tech and as tooltip', () => {
    render(<ItemTag element={note(50)} actions={actions} />);
    const tag = screen.getByTestId('item-tag');
    expect(tag.querySelector('b')).toBeNull();
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    buttons.forEach((button) => {
      expect(button).toHaveAttribute('aria-label');
      expect(button.getAttribute('aria-label')).not.toBe('');
      expect(button).toHaveAttribute('title', button.getAttribute('aria-label'));
      expect(button.textContent).toBe('');
    });
  });

  it('keeps every action name and groups order, move and delete with hairlines', () => {
    render(<ItemTag element={note(50)} actions={actions} />);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Bring forward', 'Send backward', 'Duplicate', 'Move to page', 'Delete'].map((n) => expect.stringMatching(new RegExp(n.split(' ')[0], 'i'))));
    expect(screen.getAllByTestId('item-tag-separator')).toHaveLength(3);
  });

  it('draws forward and backward as up and down arrows and move to page as a file-in icon', () => {
    render(<ItemTag element={note(50)} actions={actions} />);
    const icon = (name: RegExp) => screen.getByRole('button', { name }).querySelector('svg')?.getAttribute('class') ?? '';
    expect(icon(/forward/i)).toContain('lucide-arrow-up-to-line');
    expect(icon(/backward/i)).toContain('lucide-arrow-down-to-line');
    expect(icon(/move/i)).toContain('lucide-file-input');
    expect(icon(/delete/i)).toContain('lucide-trash');
  });

  it('names the toolbar after the element type', () => {
    render(<ItemTag element={note(50)} actions={actions} />);
    expect(screen.getByRole('toolbar').getAttribute('aria-label')).toMatch(/note/i);
  });
});
