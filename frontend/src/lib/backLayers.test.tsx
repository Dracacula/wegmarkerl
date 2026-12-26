import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createBrowserRouter, Link, Outlet, RouterProvider, useBlocker } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogContent, DialogRoot, DialogTitle } from '@/components/ui/dialog';
import { BackLayersProvider } from './backLayers';

const blocked = vi.fn();

function Guard() {
  const blocker = useBlocker(true);
  if (blocker.state === 'blocked') blocked();
  return null;
}

function Page({ guarded }: { guarded: boolean }) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <BackLayersProvider>
      {guarded && <Guard />}
      <h1>Journal</h1>
      <button onClick={() => setOuter(true)}>open</button>
      <DialogRoot open={outer} onOpenChange={setOuter}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Outer</DialogTitle>
          <button onClick={() => setInner(true)}>deeper</button>
          <button onClick={() => setOuter(false)}>done</button>
          <Link to="/elsewhere">leave</Link>
          <DialogRoot open={inner} onOpenChange={setInner}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Inner</DialogTitle>
            </DialogContent>
          </DialogRoot>
        </DialogContent>
      </DialogRoot>
    </BackLayersProvider>
  );
}

const pause = (ms = 150) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const back = async () => {
  window.history.back();
  await pause();
};

let around: 'the page' | 'the whole app' = 'the page';

async function journal({ guarded = false } = {}) {
  const pages = [
    { path: '/', element: <h1>Start</h1> },
    { path: '/journal', element: <Page guarded={guarded} /> },
    { path: '/elsewhere', element: <h1>Elsewhere</h1> },
  ];
  const router = createBrowserRouter(
    around === 'the page' ? pages : [{ element: <BackLayersProvider><Outlet /></BackLayersProvider>, children: pages }]
  );
  render(<RouterProvider router={router} />);
  await act(() => router.navigate('/'));
  await act(() => router.navigate('/journal'));
  await screen.findByText('Journal');
  return router;
}
const open = async (name: string) => {
  fireEvent.click(screen.getByText(name));
  await pause();
};

describe.each(['the page', 'the whole app'] as const)('Back with layers around %s', (where) => {
  beforeEach(() => {
    around = where;
    blocked.mockClear();
  });

  it('closes what is open and stays, then leaves', async () => {
    await journal();
    await open('open');
    expect(screen.getByText('Outer')).toBeInTheDocument();
    await back();
    expect(screen.queryByText('Outer')).toBeNull();
    expect(screen.getByText('Journal')).toBeInTheDocument();
    await back();
    expect(await screen.findByText('Start')).toBeInTheDocument();
  });

  it('closes the innermost first', async () => {
    await journal();
    await open('open');
    await open('deeper');
    await back();
    expect(screen.queryByText('Inner')).toBeNull();
    expect(screen.getByText('Outer')).toBeInTheDocument();
    await back();
    expect(screen.queryByText('Outer')).toBeNull();
    expect(screen.getByText('Journal')).toBeInTheDocument();
  });

  it('needs no extra press after something was closed by its own button', async () => {
    await journal();
    await open('open');
    await open('done');
    await back();
    expect(await screen.findByText('Start')).toBeInTheDocument();
  });

  it('keeps a link inside a panel working', async () => {
    const router = await journal();
    await open('open');
    fireEvent.click(screen.getByText('leave'));
    await pause();
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/elsewhere');
    await back();
    expect(await screen.findByText('Journal')).toBeInTheDocument();
    await pause();
    await back();
    expect(await screen.findByText('Start')).toBeInTheDocument();
  });

  it('closes a panel without waking the guard for unsaved work, which still guards leaving', async () => {
    await journal({ guarded: true });
    await open('open');
    await back();
    expect(screen.queryByText('Outer')).toBeNull();
    expect(blocked).not.toHaveBeenCalled();
    await back();
    await waitFor(() => expect(blocked).toHaveBeenCalled());
    expect(screen.getByText('Journal')).toBeInTheDocument();
  });
});
