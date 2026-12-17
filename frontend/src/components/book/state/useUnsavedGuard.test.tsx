import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { hasUnsavedWork, useUnsavedGuard } from './useUnsavedGuard';

function Guard({ active }: { active: boolean }) {
  useUnsavedGuard(active);
  return null;
}

function mount(active: boolean) {
  return render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <Guard active={active} /> }])} />);
}

function unloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('unsaved guard', () => {
  it('counts a conflict or a failed save as unsaved work, saving and saved are not', () => {
    expect(hasUnsavedWork(['idle', 'saved', 'saving', undefined])).toBe(false);
    expect(hasUnsavedWork(['idle', 'conflict'])).toBe(true);
    expect(hasUnsavedWork(['error'])).toBe(true);
    expect(hasUnsavedWork([])).toBe(false);
  });

  it('asks before the tab closes only while there is unsaved work', () => {
    const quiet = mount(false);
    expect(unloadPrevented()).toBe(false);
    quiet.unmount();

    const stuck = mount(true);
    expect(unloadPrevented()).toBe(true);
    stuck.unmount();
    expect(unloadPrevented()).toBe(false);
  });
});
