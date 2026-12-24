import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '@/i18n';
import { api, ApiError } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { saveLastKnownUser } from '@/lib/offline';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { appRouteObjects } from './App';
import { AuthProvider } from './AuthContext';

vi.mock('@/pages/SharedTripViewer', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  const { api } = await import('@/lib/api');
  return {
    SharedTripViewer: () => {
      const { data, isError } = useQuery({ queryKey: ['shared-trip', 'abc'], queryFn: () => api.shares.getPublic('abc') });
      return <p>{isError ? 'link not found' : (data?.title ?? 'still loading')}</p>;
    },
  };
});

const CHECK_MS = 500;
const ANSWER_MS = 50;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The sign-in check fails while the link's request is on its way, or by itself when the page has not asked yet. */
function serve(answer: () => Awaited<ReturnType<typeof api.shares.getPublic>>) {
  let asked = () => {};
  const request = new Promise<void>((resolve) => { asked = resolve; });
  vi.spyOn(api.auth, 'me').mockImplementation(async () => {
    await Promise.race([request, wait(CHECK_MS)]);
    throw new ApiError(401, 'signed out');
  });
  vi.spyOn(api.shares, 'getPublic').mockImplementation(async () => {
    asked();
    await wait(ANSWER_MS);
    return answer();
  });
}

function openLink() {
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <RouterProvider router={createMemoryRouter(appRouteObjects, { initialEntries: ['/s/abc'] })} />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('a share link opened without a valid session', () => {
  beforeEach(() => {
    localStorage.clear();
    queryClient.clear();
    vi.spyOn(api.auth, 'status').mockResolvedValue({ hasUsers: true } as Awaited<ReturnType<typeof api.auth.status>>);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    queryClient.clear();
  });

  it.each([
    ['a guest', () => {}],
    ['someone whose session ran out', () => saveLastKnownUser({ id: 'u1', email: 'a@example.com', displayName: 'A', role: 'User' })],
  ])('shows the shared trip to %s', async (_who, arrange) => {
    arrange();
    serve(() => ({ title: 'Vienna' }) as Awaited<ReturnType<typeof api.shares.getPublic>>);
    openLink();
    expect(await screen.findByText('Vienna', {}, { timeout: 4 * CHECK_MS })).toBeInTheDocument();
  });

  it('says that a withdrawn link is not found', async () => {
    serve(() => { throw new ApiError(404, 'gone'); });
    openLink();
    expect(await screen.findByText('link not found', {}, { timeout: 4 * CHECK_MS })).toBeInTheDocument();
  });
});
