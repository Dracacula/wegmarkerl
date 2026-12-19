import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useHistoryShortcuts } from './useHistoryShortcuts';

function Host({ canUndo = true, canRedo = true, paused = false, undo, redo }: { canUndo?: boolean; canRedo?: boolean; paused?: boolean; undo: () => void; redo: () => void }) {
  useHistoryShortcuts({ history: { undo, redo, canUndo, canRedo }, paused });
  return (
    <div>
      <textarea data-testid="area" />
      <input data-testid="input" />
      <div data-testid="editable" contentEditable suppressContentEditableWarning />
      <div data-testid="plain" />
    </div>
  );
}

const setup = (props: Partial<Parameters<typeof Host>[0]> = {}) => {
  const undo = vi.fn();
  const redo = vi.fn();
  const view = render(<Host undo={undo} redo={redo} {...props} />);
  return { undo, redo, ...view };
};

/** fireEvent returns false when the event was cancelled. */
const press = (target: Element, init: KeyboardEventInit) => !fireEvent.keyDown(target, { cancelable: true, bubbles: true, ...init });

afterEach(cleanup);

describe('useHistoryShortcuts', () => {
  it('Ctrl+Z undoes and Cmd+Z undoes', () => {
    const { undo, getByTestId } = setup();
    expect(press(getByTestId('plain'), { key: 'z', ctrlKey: true })).toBe(true);
    expect(press(getByTestId('plain'), { key: 'z', metaKey: true })).toBe(true);
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it('Ctrl+Shift+Z, Cmd+Shift+Z and Ctrl+Y redo', () => {
    const { redo, undo, getByTestId } = setup();
    expect(press(getByTestId('plain'), { key: 'Z', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(press(getByTestId('plain'), { key: 'Z', metaKey: true, shiftKey: true })).toBe(true);
    expect(press(getByTestId('plain'), { key: 'y', ctrlKey: true })).toBe(true);
    expect(redo).toHaveBeenCalledTimes(3);
    expect(undo).not.toHaveBeenCalled();
  });

  it.each(['area', 'input', 'editable'])('leaves native text undo alone in a %s', (id) => {
    const { undo, redo, getByTestId } = setup();
    expect(press(getByTestId(id), { key: 'z', ctrlKey: true })).toBe(false);
    expect(press(getByTestId(id), { key: 'Z', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press(getByTestId(id), { key: 'y', ctrlKey: true })).toBe(false);
    expect(undo).not.toHaveBeenCalled();
    expect(redo).not.toHaveBeenCalled();
  });

  it('does nothing and does not cancel when there is nothing to undo or redo', () => {
    const { undo, redo, getByTestId } = setup({ canUndo: false, canRedo: false });
    expect(press(getByTestId('plain'), { key: 'z', ctrlKey: true })).toBe(false);
    expect(press(getByTestId('plain'), { key: 'y', ctrlKey: true })).toBe(false);
    expect(undo).not.toHaveBeenCalled();
    expect(redo).not.toHaveBeenCalled();
  });

  it('ignores plain Z, other modifiers and a paused book', () => {
    const a = setup();
    expect(press(a.getByTestId('plain'), { key: 'z' })).toBe(false);
    expect(press(a.getByTestId('plain'), { key: 'z', ctrlKey: true, altKey: true })).toBe(false);
    expect(a.undo).not.toHaveBeenCalled();
    cleanup();
    const b = setup({ paused: true });
    expect(press(b.getByTestId('plain'), { key: 'z', ctrlKey: true })).toBe(false);
    expect(b.undo).not.toHaveBeenCalled();
  });
});
