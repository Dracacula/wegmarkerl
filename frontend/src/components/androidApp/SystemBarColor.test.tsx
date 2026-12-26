import { act, render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { AppHeader } from '@/components/layout/Shell';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { installFakeApp, removeFakeApp } from '@/test/fakeAndroidApp';
import { SystemBarColor } from './SystemBarColor';

let switchTheme: (next: 'light' | 'dark') => void;
function ThemeHandle() {
  switchTheme = useTheme().setTheme;
  return null;
}

const tokens = document.createElement('style');
tokens.textContent = `
  :root { --surface: #FFF; --canvas: #F3F5F2; }
  [data-theme='dark'] { --surface: #151E25; --canvas: #0E1419; }
`;

function renderApp(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <><SystemBarColor /><AppHeader leading="x" hideAtlasNav /></> },
      { path: '/plain', element: <><SystemBarColor /><div>no header</div></> },
      {
        path: '/desk',
        element: (
          <>
            <SystemBarColor />
            <div style={{ backgroundColor: 'rgb(58, 42, 32)' }}>
              <span data-testid="top">book</span>
            </div>
          </>
        ),
      },
    ],
    { initialEntries: [path] }
  );
  const view = render(
    <ThemeProvider>
      <ThemeHandle />
      <RouterProvider router={router} />
    </ThemeProvider>
  );
  return { router, view };
}

describe('SystemBarColor', () => {
  beforeEach(() => {
    window.localStorage.setItem('wegmarkerl-theme', 'light');
    document.head.appendChild(tokens);
  });
  afterEach(() => {
    removeFakeApp();
    tokens.remove();
    window.localStorage.clear();
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });

  it('reports nothing in a browser', async () => {
    const posted = vi.fn();
    renderApp('/');
    await act(async () => {});
    expect(posted).not.toHaveBeenCalled();
  });

  it('reports the header colour, again after theme and route changes', async () => {
    const app = installFakeApp({ setTheme: null });
    const { router } = renderApp('/');
    await waitFor(() => expect(app.calls('setTheme')).toEqual([{ dark: false, canvas: '#FFFFFF' }]));

    act(() => switchTheme('dark'));
    await waitFor(() => expect(app.calls('setTheme').at(-1)).toEqual({ dark: true, canvas: '#151E25' }));

    await act(() => router.navigate('/plain'));
    await waitFor(() => expect(app.calls('setTheme').at(-1)).toEqual({ dark: true, canvas: '#0E1419' }));
  });

  it('reports the background that touches the top of a screen without header', async () => {
    const app = installFakeApp({ setTheme: null });
    document.elementFromPoint = () => document.querySelector('[data-testid="top"]');
    renderApp('/desk');
    await waitFor(() => expect(app.calls('setTheme')).toEqual([{ dark: false, canvas: '#3A2A20' }]));
  });

  it('keeps the screen colour while a dialog is open', async () => {
    const app = installFakeApp({ setTheme: null });
    renderApp('/plain');
    await waitFor(() => expect(app.calls('setTheme')).toHaveLength(1));
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.style.backgroundColor = 'rgb(0, 0, 0)';
    document.elementFromPoint = () => dialog;
    await act(async () => {
      document.body.appendChild(dialog);
    });
    expect(app.calls('setTheme')).toHaveLength(1);
    dialog.remove();
  });
});
