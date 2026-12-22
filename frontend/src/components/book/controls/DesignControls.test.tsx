import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { ModeSwitch, UndoRedoButtons } from './DesignControls';

beforeAll(() => setAppLocale('en'));

describe('ModeSwitch', () => {
  it('is the app segmented control: a radio pair with an eye for Read and labels on the desk', () => {
    const onChange = vi.fn();
    render(<ModeSwitch design={false} onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'Mode' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Read' })).toBeChecked();
    expect(screen.getByTestId('read-toggle').querySelector('svg')?.getAttribute('class')).toContain('lucide-eye');
    expect(screen.getByTestId('design-toggle').querySelector('svg')).not.toBeNull();
    fireEvent.click(screen.getByTestId('design-toggle'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('leaves the arrow keys to the book, which turns pages on them: they never flip the mode', () => {
    const onChange = vi.fn();
    render(<ModeSwitch design={false} onChange={onChange} />);
    fireEvent.keyDown(screen.getByTestId('read-toggle'), { key: 'ArrowRight' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('design-toggle')).toHaveAttribute('tabindex', '0');
  });
});

describe('UndoRedoButtons', () => {
  it('disabled desk buttons stay buttons that follow the history', () => {
    const history = { canUndo: false, canRedo: true, undo: vi.fn(), redo: vi.fn() } as never;
    render(<UndoRedoButtons history={history} />);
    expect(screen.getByTestId('design-undo')).toBeDisabled();
    fireEvent.click(screen.getByTestId('design-redo'));
    expect((history as { redo: () => void }).redo).toHaveBeenCalledOnce();
  });
});
