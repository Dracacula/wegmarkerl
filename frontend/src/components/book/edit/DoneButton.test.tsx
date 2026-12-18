import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { DoneButton, UndoRedoButtons } from './DesignControls';

beforeAll(() => setAppLocale('en'));

describe('DoneButton', () => {
  it('shows its label', () => {
    render(<DoneButton onDone={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Done' })).toHaveTextContent('Done');
  });

  it('folded to a check icon it keeps its name and gains a tooltip', () => {
    const onDone = vi.fn();
    render(<DoneButton onDone={onDone} iconOnly />);
    const button = screen.getByRole('button', { name: 'Done' });
    expect(button).toHaveAttribute('title', 'Done');
    fireEvent.click(button);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('Done, undo and redo are 32 px pills like the buttons beside them', () => {
    const history = { canUndo: true, canRedo: true, undo: vi.fn(), redo: vi.fn() } as never;
    render(
      <>
        <DoneButton onDone={vi.fn()} />
        <UndoRedoButtons history={history} />
      </>
    );
    for (const button of [screen.getByTestId('design-done'), screen.getByTestId('design-undo'), screen.getByTestId('design-redo')]) {
      expect(button.className).toContain('rounded-full');
      expect(button.className).toMatch(/\b(h-8|size-8)\b/);
    }
  });
});
