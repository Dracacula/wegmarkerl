import { useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import { UnsavedDialog } from '../render/UnsavedDialog';
import { hasPendingWork, hasUnsavedWork, useUnsavedGuard } from './useUnsavedGuard';

let setStatusStuck: (stuck: boolean) => void = () => {};

function Guarded({ initiallyStuck }: { initiallyStuck: boolean }) {
  const [stuck, setStuck] = useState(initiallyStuck);
  setStatusStuck = setStuck;
  const blocker = useUnsavedGuard(hasUnsavedWork([stuck ? 'conflict' : 'saved']));
  return <UnsavedDialog blocker={blocker} />;
}

function PendingGuarded() {
  useUnsavedGuard(false, true);
  return <p>pending</p>;
}

function mount(initiallyStuck: boolean) {
  const router = createMemoryRouter([
    { path: '/', element: <Guarded initiallyStuck={initiallyStuck} /> },
    { path: '/other', element: <p>elsewhere</p> },
  ]);
  render(<RouterProvider router={router} />);
  return router;
}

function unloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('unsaved guard', () => {
  beforeAll(() => setAppLocale('en'));

  it('counts a conflict or a failed save as unsaved work, saving and saved are not', () => {
    expect(hasUnsavedWork(['idle', 'saved', 'saving', undefined])).toBe(false);
    expect(hasUnsavedWork(['idle', 'conflict'])).toBe(true);
    expect(hasUnsavedWork(['error'])).toBe(true);
    expect(hasUnsavedWork([])).toBe(false);
  });

  it('counts an edit still waiting for its save, or being saved, as work the tab must not lose', () => {
    expect(hasPendingWork([])).toBe(false);
    expect(hasPendingWork([undefined, { status: 'saved', unsaved: false }, { status: 'idle', unsaved: false }])).toBe(false);
    expect(hasPendingWork([{ status: 'idle', unsaved: true }])).toBe(true);
    expect(hasPendingWork([{ status: 'saving', unsaved: true }])).toBe(true);
    expect(hasPendingWork([{ status: 'saved', unsaved: false }, { status: 'error', unsaved: true }])).toBe(true);
    expect(hasPendingWork([{ status: 'conflict', unsaved: true }])).toBe(true);
  });

  it('asks before the tab closes while an edit is pending, yet lets in-app navigation flush it and go', async () => {
    const router = createMemoryRouter([
      { path: '/', element: <PendingGuarded /> },
      { path: '/other', element: <p>elsewhere</p> },
    ]);
    render(<RouterProvider router={router} />);
    expect(unloadPrevented()).toBe(true);
    await act(() => router.navigate('/other'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
  });

  it('asks before the tab closes only while there is unsaved work', () => {
    mount(false);
    expect(unloadPrevented()).toBe(false);
    act(() => setStatusStuck(true));
    expect(unloadPrevented()).toBe(true);
    act(() => setStatusStuck(false));
    expect(unloadPrevented()).toBe(false);
  });

  it('blocks navigation while a document is in conflict and lets the reader stay', async () => {
    const router = mount(true);
    await act(() => router.navigate('/other'));

    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Unsaved changes');

    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/');
  });

  it('leaves when the reader chooses to', async () => {
    const router = mount(true);
    await act(() => router.navigate('/other'));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave anyway' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
  });

  it('navigates freely once the status recovers, and closes a dialog left open by the recovery', async () => {
    const router = mount(true);
    await act(() => router.navigate('/other'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    act(() => setStatusStuck(false));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/');

    await act(() => router.navigate('/other'));
    expect(router.state.location.pathname).toBe('/other');
  });
});
