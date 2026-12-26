import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import i18n from 'i18next';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { restoreUpdateBanner } from '@/components/androidApp/updateDismissal';
import { applyPwaUpdate, dismissPwaUpdate } from '@/lib/pwaUpdate';
import { AppBanners } from './AppBanners';

const web = vi.hoisted(() => ({ needRefresh: false }));
vi.mock('@/lib/pwaUpdate', () => {
  const snapshots = { true: { needRefresh: true }, false: { needRefresh: false } };
  return {
    applyPwaUpdate: vi.fn(),
    dismissPwaUpdate: vi.fn(),
    subscribeToPwaUpdate: () => () => {},
    getPwaUpdateSnapshot: () => snapshots[`${web.needRefresh}`],
  };
});

const signIn = vi.hoisted(() => ({ user: null as object | null }));
vi.mock('@/app/AuthContext', () => ({ useOptionalAuth: () => signIn }));

const MB = 1024 * 1024;
const update = (step: string, over: object = {}) => ({ step, version: '2.0.0', received: 0, total: 0, ...over });
const appState = (over: object = {}) => ({
  mode: 'server',
  serverOrigin: 'https://reise.example.com',
  appVersion: '1.0.0',
  phoneTrips: 3,
  offerCopy: false,
  update: update('none'),
  ...over,
});

const button = (name: string) => screen.getByRole('button', { name });

describe('AppBanners', () => {
  beforeEach(async () => {
    web.needRefresh = false;
    signIn.user = { displayName: 'Ada' };
    restoreUpdateBanner();
    await i18n.changeLanguage('en');
  });
  afterEach(() => {
    removeFakeApp();
    vi.clearAllMocks();
  });

  it('shows nothing in a browser', () => {
    const { container } = render(<AppBanners />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the web reload banner with its actions', () => {
    web.needRefresh = true;
    render(<AppBanners />);
    fireEvent.click(button(i18n.t('app.reload')));
    fireEvent.click(button('Close'));
    expect(applyPwaUpdate).toHaveBeenCalled();
    expect(dismissPwaUpdate).toHaveBeenCalled();
  });

  it('shows one banner at a time: reload, then update, then copy offer', async () => {
    web.needRefresh = true;
    installFakeApp({ state: appState({ offerCopy: true, update: update('available') }) });
    const view = render(<AppBanners />);
    await act(async () => {});
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('app.updateDescription'));

    web.needRefresh = false;
    view.rerender(<AppBanners />);
    expect(screen.getByRole('status')).toHaveTextContent('Version 2.0.0');

    fireEvent.click(button('Later'));
    expect(screen.getByRole('status')).toHaveTextContent('Copy your trips here?');
  });

  it.each([
    ['available', { total: 12 * MB }, 'Version 2.0.0, 12 MB', 'Update', 'installUpdate', true],
    ['available', {}, 'Version 2.0.0', 'Update', 'installUpdate', true],
    ['needsPermission', {}, 'Allow updates first', 'Allow', 'openInstallSettings', true],
    ['downloading', { received: 3 * MB, total: 12 * MB }, '3 of 12 MB', 'Cancel', 'cancelUpdate', false],
    ['downloadFailed', {}, 'Download failed', 'Try again', 'installUpdate', true],
    ['downloadDamaged', {}, 'Download was damaged', 'Try again', 'installUpdate', true],
    ['installFailed', {}, 'Update was not installed', 'Try again', 'installUpdate', true],
  ])('offers the action of step %s', async (step, over, text, action, method, dismissable) => {
    const app = installFakeApp({ state: appState({ update: update(step, over) }), [method]: null });
    render(<AppBanners />);
    expect(await screen.findByRole('status')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: 'Later' }) !== null).toBe(dismissable);
    fireEvent.click(button(action));
    expect(app.calls(method)).toHaveLength(1);
  });

  it('has no button while the installer opens', async () => {
    installFakeApp({ state: appState({ update: update('installing') }) });
    render(<AppBanners />);
    expect(await screen.findByRole('status')).toHaveTextContent('Android asks you to confirm.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each(['none', 'checking', 'upToDate', 'checkFailed'])('has no update banner for step %s', async (step) => {
    const app = installFakeApp({ state: appState({ update: update(step) }) });
    const { container } = render(<AppBanners />);
    await act(async () => {});
    expect(app.calls('state')).toHaveLength(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps a dismissed offer hidden until a manual check, without hiding a running download', async () => {
    const app = installFakeApp({ state: appState({ update: update('available') }) });
    render(<AppBanners />);
    fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('status')).toBeNull();

    act(() => app.event('update', update('downloading', { received: 1, total: 2 })));
    expect(screen.getByRole('status')).toHaveTextContent('Downloading update');

    act(() => app.event('update', update('available')));
    expect(screen.queryByRole('status')).toBeNull();
    act(() => restoreUpdateBanner());
    expect(screen.getByRole('status')).toHaveTextContent('Update available');
  });

  it('declines the copy offer before opening the copy page', async () => {
    const app = installFakeApp({ state: appState({ offerCopy: true }), declineCopy: null, openPage: null });
    render(<AppBanners />);
    expect(await screen.findByRole('status')).toHaveTextContent('3 trips are kept on this device.');
    fireEvent.click(button('Choose trips'));
    await waitFor(() => expect(app.calls('openPage')).toEqual([{ page: 'copy' }]));
    const methods = app.sent.map((message) => message.method);
    expect(methods.indexOf('declineCopy')).toBeLessThan(methods.indexOf('openPage'));
  });

  it('only declines on "Not now"', async () => {
    const app = installFakeApp({ state: appState({ offerCopy: true }), declineCopy: null });
    render(<AppBanners />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(app.calls('declineCopy')).toHaveLength(1));
    expect(app.calls('openPage')).toHaveLength(0);
  });

  it('offers a copy only after signing in, because the offer comes only once', async () => {
    signIn.user = null;
    installFakeApp({ state: appState({ offerCopy: true }) });
    const view = render(<AppBanners />);
    await act(async () => {});
    expect(screen.queryByRole('status')).toBeNull();

    signIn.user = { displayName: 'Ada' };
    view.rerender(<AppBanners />);
    expect(screen.getByRole('status')).toHaveTextContent('Copy your trips here?');
  });

  it('never offers a copy on the device itself', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: appState({ mode: 'phone', offerCopy: true }) });
    const { container } = render(<AppBanners />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });
});
