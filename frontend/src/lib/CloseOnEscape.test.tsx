import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '@/components/ui';
import { CloseOnEscape } from './CloseOnEscape';

describe('CloseOnEscape', () => {
  it('closes on Escape, with the newest handler, and not after it is gone', () => {
    const first = vi.fn();
    const newest = vi.fn();
    const view = render(<CloseOnEscape onClose={first} />);
    view.rerender(<CloseOnEscape onClose={newest} />);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(newest).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(newest).toHaveBeenCalledOnce();
    view.unmount();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(newest).toHaveBeenCalledOnce();
  });

  it('leaves Escape to a dialog that is open above it', () => {
    const onClose = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <>
        <CloseOnEscape onClose={onClose} />
        <Dialog open onOpenChange={onOpenChange} title="Stop">text</Dialog>
      </>
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
