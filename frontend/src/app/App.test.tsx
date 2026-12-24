import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { installFakeApp, removeFakeApp } from '@/test/fakeAndroidApp';
import { appRouteObjects } from './App';

vi.mock('./AuthContext', () => {
  const auth = () => ({ user: null, loading: false });
  return { useAuth: auth, useOptionalAuth: auth };
});

vi.mock('@/pages/SharedTripViewer', () => ({
  SharedTripViewer: () => {
    throw new Error('route render crash');
  },
}));

describe('App routes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the app crash screen, not the router default, when a route throws while rendering', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<RouterProvider router={createMemoryRouter(appRouteObjects, { initialEntries: ['/s/abc'] })} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(console.error).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ message: 'route render crash' }), expect.anything());
    expect(screen.queryByText(/Unexpected Application Error/i)).toBeNull();
  });

  it.each([
    ['in the Android app Back closes a menu before it leaves the page', true, 1],
    ['in a browser Back leaves the page as before', false, 0],
  ])('%s', async (_name, inApp, entries) => {
    if (inApp) installFakeApp({});
    window.history.replaceState(null, '');
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <ToastProvider>
            <RouterProvider router={createMemoryRouter(appRouteObjects, { initialEntries: ['/reset-password'] })} />
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );
    fireEvent.keyDown(screen.getByRole('button', { name: i18n.t('app.settings') }), { key: 'Enter' });

    expect(await screen.findByRole('menu')).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(window.history.state?.backDepth ?? 0).toBe(entries);
    removeFakeApp();
  });
});
