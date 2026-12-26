import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import i18n from 'i18next';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { dismissUpdateBanner, useUpdateDismissed } from '@/components/androidApp/updateDismissal';
import { SettingsMenu } from './SettingsMenu';

const auth = vi.hoisted(() => ({ user: null as unknown, logout: vi.fn(), updateLocale: vi.fn() }));
vi.mock('@/app/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('@/lib/pwaInstall', () => ({ usePwaInstall: () => ({ canInstall: true, install: vi.fn() }) }));
vi.mock('@/lib/api', () => ({ api: {} }));

const admin = { displayName: 'Ada Admin', email: 'ada@example.com', role: 'Admin' };
const appState = (over: object = {}) => ({
  mode: 'server',
  serverOrigin: 'https://reise.example.com',
  appVersion: '9.8.7',
  phoneTrips: 2,
  offerCopy: false,
  update: { step: 'none', version: null, received: 0, total: 0 },
  ...over,
});

function Where() {
  return <div data-testid="path">{useLocation().pathname}</div>;
}

function Dismissed() {
  return <div data-testid="dismissed">{String(useUpdateDismissed())}</div>;
}

async function open(path = '/', props: React.ComponentProps<typeof SettingsMenu> = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <SettingsMenu {...props} />
          <Where />
          <Dismissed />
        </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Settings' }), { key: 'Enter' });
  await screen.findByRole('menu');
}

const items = () =>
  screen
    .queryAllByRole('menuitem')
    .map((item) => item.getAttribute('aria-label') ?? item.textContent);
const version = () => screen.getByTestId('app-version');

describe('SettingsMenu', () => {
  beforeEach(async () => {
    auth.user = admin;
    await i18n.changeLanguage('en');
  });
  afterEach(() => removeFakeApp());

  it('is unchanged in a browser', async () => {
    await open();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(items()).toEqual(['Install app', 'Change password', 'Admin settings', 'Sign out']);
    expect(version()).toHaveTextContent(__APP_VERSION__);
  });

  it('offers backup and services on a device that keeps its trips', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: appState({ mode: 'phone', serverOrigin: null }) });
    await open();
    expect(screen.queryByText('ada@example.com')).toBeNull();
    expect(items()).toEqual(['Where trips are kept: On this device. Change', 'Backup', 'Map and online services']);
    expect(screen.getByRole('menuitem', { name: 'Backup' })).toHaveAttribute('href', '/app/backup');
    expect(screen.getByRole('menuitem', { name: 'Map and online services' })).toHaveAttribute('href', '/admin');
  });

  it('leaves the services link out on the services page itself', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: appState({ mode: 'phone' }) });
    await open('/admin', { hideAdminLink: true });
    expect(screen.queryByRole('menuitem', { name: 'Map and online services' })).toBeNull();
  });

  it('opens the place view inside the app on the device', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: appState({ mode: 'phone' }) });
    await open();
    fireEvent.click(screen.getByRole('menuitem', { name: /^Where trips are kept/ }));
    expect(screen.getByTestId('path')).toHaveTextContent('/app/connect');
  });

  it('adds place and copy entries on a server page in the app', async () => {
    installFakeApp({ state: appState() });
    await open();
    await screen.findByRole('menuitem', { name: 'Copy trips from this device' });
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(items()).toEqual([
      'Where trips are kept: On reise.example.com. Change',
      'Copy trips from this device',
      'Change password',
      'Admin settings',
      'Sign out',
    ]);
  });

  it('asks the app for the place view and the copy page from a server page', async () => {
    const app = installFakeApp({ state: appState(), openPage: null });
    await open();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy trips from this device' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Settings' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Where trips are kept/ }));
    await waitFor(() => expect(app.calls('openPage')).toEqual([{ page: 'copy' }, { page: 'connect' }]));
  });

  it('has no copy entry without trips on the device', async () => {
    installFakeApp({ state: appState({ phoneTrips: 0 }) });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
    expect(screen.queryByRole('menuitem', { name: 'Copy trips from this device' })).toBeNull();
  });

  it('keeps the way to the place view when nobody is signed in on a server page', async () => {
    auth.user = null;
    installFakeApp({ state: appState() });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
    expect(items()).toEqual(['Where trips are kept: On reise.example.com. Change']);
  });

  it('holds only preferences and the version on the app’s own pages', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: appState({ mode: 'phone' }) });
    await open('/app/backup');
    expect(items()).toEqual([]);
    expect(screen.getByText('DE')).toBeInTheDocument();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
  });

  const update = (step: string) => ({ step, version: '10', received: 0, total: 0 });

  it.each([
    ['checking', i18n.t('app.checkingUpdate')],
    ['upToDate', i18n.t('app.upToDate')],
    ['available', i18n.t('app.updateAvailable')],
    ['checkFailed', i18n.t('app.updateUnavailable')],
  ])('answers a tap on the version: %s', async (step, text) => {
    const app = installFakeApp({ state: appState(), checkUpdate: null });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
    fireEvent.click(version());
    act(() => app.event('update', update(step)));
    expect(version()).toHaveTextContent(text);
  });

  it.each(['available', 'downloading', 'installFailed'])('always shows that there is an update: %s', async (step) => {
    installFakeApp({ state: appState({ update: update(step) }) });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent(i18n.t('app.updateAvailable')));
  });

  it.each(['checking', 'upToDate', 'checkFailed'])('keeps showing the version when the app checked by itself: %s', async (step) => {
    installFakeApp({ state: appState({ update: update(step) }) });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
  });

  it('blames the missing connection for a failed check while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const app = installFakeApp({ state: appState(), checkUpdate: null });
    await open();
    await waitFor(() => expect(version()).toHaveTextContent('9.8.7'));
    fireEvent.click(version());
    act(() => app.event('update', update('checkFailed')));
    expect(version()).toHaveTextContent(i18n.t('app.updateOffline'));
    vi.restoreAllMocks();
  });

  it('checks through the app and brings a dismissed banner back', async () => {
    const app = installFakeApp({ state: appState(), checkUpdate: null });
    await open();
    act(() => dismissUpdateBanner());
    expect(screen.getByTestId('dismissed')).toHaveTextContent('true');
    fireEvent.click(version());
    expect(app.calls('checkUpdate')).toHaveLength(1);
    expect(screen.getByTestId('dismissed')).toHaveTextContent('false');
  });
});
