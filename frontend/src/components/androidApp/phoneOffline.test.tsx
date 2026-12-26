import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '@/i18n';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import type { AttachmentDto, TravelLegDto } from '@/lib/types';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { QuickAddBar } from '@/components/timeline/QuickAddBar';
import { RouteConnector } from '@/components/timeline/RouteConnector';
import { TicketPreviewDialog } from '@/components/tickets/TicketsPanel';
import { RouteCatchUp } from './RouteCatchUp';

const signIn = vi.hoisted(() => ({ user: null as object | null }));
vi.mock('@/app/AuthContext', async (original) => ({ ...(await original<object>()), useOptionalAuth: () => signIn }));

const LEG = {
  id: 'leg-1', tripDayId: 'day-1', fromStopId: 's1', toStopId: 's2', mode: 'Walk', isManualOverride: false,
  durationMinutes: 18, distanceMeters: 1400, routingStatus: 'Fallback',
} as TravelLegDto;

let connected = true;
function setConnected(next: boolean) {
  connected = next;
  window.dispatchEvent(new Event(next ? 'online' : 'offline'));
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  connected = true;
  signIn.user = { displayName: 'Ada' };
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => connected);
  localStorage.clear();
});

afterEach(() => {
  removeFakeApp();
  vi.restoreAllMocks();
});

describe('place search without internet', () => {
  // The server answers with an empty list when it cannot reach the search service.
  const search = () => {
    vi.spyOn(api.geocoding, 'search').mockResolvedValue([]);
    const onCreateStop = vi.fn().mockResolvedValue(undefined);
    render(<QuickAddBar categories={[]} onCreateStop={onCreateStop} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Naschmarkt' } });
    return onCreateStop;
  };

  it('says that the search needs internet and still adds the place by its name', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    connected = false;
    const onCreateStop = search();

    expect(await screen.findByText('Place search needs internet')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('app.loadFailed'))).toBeNull();
    expect(screen.queryByText(i18n.t('app.noResults'))).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: /Naschmarkt/ }));
    await waitFor(() => expect(onCreateStop).toHaveBeenCalledWith(expect.objectContaining({ title: 'Naschmarkt' })));
  });

  it('keeps the usual message when there is internet, or in a browser', async () => {
    connected = false;
    search();
    expect(await screen.findByText(i18n.t('app.noResults'))).toBeInTheDocument();
    expect(screen.queryByText('Place search needs internet')).toBeNull();
  });
});

describe('routes without internet', () => {
  const hint = 'Route follows when you are online';

  it('shows the hint instead of an estimate, and the way back to numbers once online', () => {
    installFakeApp({});
    keepTripsOnPhone();
    connected = false;
    render(<RouteConnector leg={LEG} />);
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.queryByText(/18/)).toBeNull();

    act(() => setConnected(true));
    expect(screen.queryByText(hint)).toBeNull();
    expect(screen.getByText(/18/)).toBeInTheDocument();
  });

  it.each([
    ['a route that was calculated before', { routingStatus: 'Success' }],
    ['times the person entered', { isManualOverride: true }],
    ['a kind of travel nobody calculates', { mode: 'Flight' }],
  ])('keeps %s', (_name, change) => {
    installFakeApp({});
    keepTripsOnPhone();
    connected = false;
    render(<RouteConnector leg={{ ...LEG, ...change } as TravelLegDto} />);
    expect(screen.queryByText(hint)).toBeNull();
    expect(screen.getByText(/18/)).toBeInTheDocument();
  });
});

describe('waiting routes', () => {
  const catchUp = () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return render(<RouteCatchUp />, { wrapper });
  };

  const answer = (queuedCount: number, truncated = false) => ({ queuedCount, skippedCount: 0, truncated });
  /** One start of the app, up to the point where it has dealt with the server's answer. */
  const startOnce = async (recalculate: { mock: { calls: unknown[] } }) => {
    const before = recalculate.mock.calls.length;
    const view = catchUp();
    await waitFor(() => expect(recalculate.mock.calls).toHaveLength(before + 1));
    await act(async () => {});
    view.unmount();
  };

  it('are calculated when the internet is back, and the next start finds none left', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes').mockResolvedValue(answer(2));
    connected = false;
    const first = catchUp();
    expect(recalculate).not.toHaveBeenCalled();

    act(() => setConnected(true));
    await waitFor(() => expect(recalculate).toHaveBeenCalledExactlyOnceWith(true));
    first.unmount();

    recalculate.mockResolvedValue(answer(0));
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(0);
    catchUp();
    expect(recalculate).toHaveBeenCalledTimes(2);
  });

  it('are asked for again after a connection without internet, until only impossible ones are left', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    localStorage.setItem('wegmarkerl.routesWait', 'new');
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes').mockResolvedValue(answer(5));
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(1);

    recalculate.mockResolvedValue(answer(1));
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(1);
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(0);
  });

  it('keep waiting when the internet goes away before the server answers', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    localStorage.setItem('wegmarkerl.routesWait', 'new');
    let finish = (_: ReturnType<typeof answer>) => {};
    vi.spyOn(api.admin, 'recalculateAllRoutes').mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    catchUp();
    act(() => setConnected(false));
    await act(async () => finish(answer(0)));
    expect(localStorage).toHaveLength(1);
  });

  it('are asked for again after a restart when the first try failed', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes').mockRejectedValueOnce(new Error('busy')).mockResolvedValue(answer(0));
    connected = false;
    const first = catchUp();
    act(() => setConnected(true));
    await waitFor(() => expect(recalculate).toHaveBeenCalledTimes(1));
    first.unmount();

    catchUp();
    await waitFor(() => expect(recalculate).toHaveBeenCalledTimes(2));
  });

  it('are continued at the next start when there were more than the server takes at once', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    localStorage.setItem('wegmarkerl.routesWait', '1');
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes').mockResolvedValue(answer(60, true));
    await startOnce(recalculate);
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(1);

    recalculate.mockResolvedValue(answer(40));
    await startOnce(recalculate);
    recalculate.mockResolvedValue(answer(0));
    await startOnce(recalculate);
    expect(localStorage).toHaveLength(0);
  });

  it('wait after a restart until the device has signed its person in', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    localStorage.setItem('wegmarkerl.routesWait', '1');
    signIn.user = null;
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes').mockResolvedValue(answer(0));
    const view = catchUp();
    expect(recalculate).not.toHaveBeenCalled();

    signIn.user = { displayName: 'Ada' };
    view.rerender(<RouteCatchUp />);
    await waitFor(() => expect(recalculate).toHaveBeenCalledTimes(1));
  });

  it('are left alone in a browser and on a server', () => {
    const recalculate = vi.spyOn(api.admin, 'recalculateAllRoutes');
    connected = false;
    catchUp();
    act(() => setConnected(true));
    expect(recalculate).not.toHaveBeenCalled();
  });
});

describe('opening a PDF ticket', () => {
  const TICKET = { id: 'a1', kind: 'TicketPdf', label: 'Boarding pass', contentType: 'application/pdf' } as AttachmentDto;
  const preview = (onClose = vi.fn()) => {
    render(<ToastProvider><TicketPreviewDialog attachment={TICKET} onClose={onClose} /></ToastProvider>);
    return onClose;
  };

  it('hands the file to the device in the app', async () => {
    const app = installFakeApp({ openFile: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, blob: async () => new Blob(['PDF!']) } as Response);
    const onClose = preview();
    await waitFor(() => expect(app.calls('openFile')).toEqual([{ name: 'Boarding pass.pdf', type: 'application/pdf', content: btoa('PDF!') }]));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when the file cannot be read', async () => {
    const app = installFakeApp({ openFile: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404 } as Response);
    preview();
    expect(await screen.findByText(i18n.t('app.loadFailed'))).toBeInTheDocument();
    expect(app.calls('openFile')).toEqual([]);
  });

  it('shows the preview in a browser', () => {
    preview();
    expect(screen.getByRole('dialog', { name: 'Boarding pass' })).toBeInTheDocument();
  });
});
