import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { androidApp, isAndroidApp, keepsTripsOnPhone, useAppState, type AppState } from './androidApp';
import { installFakeApp, removeFakeApp } from '@/test/fakeAndroidApp';

const STATE: AppState = {
  mode: 'phone',
  serverOrigin: null,
  appVersion: '0.5.0',
  phoneTrips: 2,
  offerCopy: false,
  update: { step: 'none', version: null, received: 0, total: 0 },
};

afterEach(removeFakeApp);

describe('androidApp', () => {
  it('is absent in a browser, and asking for something fails instead of hanging', async () => {
    expect(isAndroidApp()).toBe(false);
    expect(keepsTripsOnPhone()).toBe(false);
    expect(renderHook(() => useAppState()).result.current).toBeNull();
    await expect(androidApp.checkUpdate()).rejects.toThrow();
  });

  it('tells the trips on the phone from those of a connected server', () => {
    installFakeApp({ state: STATE });
    expect(isAndroidApp()).toBe(true);
    expect(keepsTripsOnPhone()).toBe(false);

    vi.stubGlobal('location', { ...window.location, hostname: '127.98.17.1' });
    expect(keepsTripsOnPhone()).toBe(true);
    vi.stubGlobal('location', { ...window.location, hostname: '127.example.com' });
    expect(keepsTripsOnPhone()).toBe(false);
  });

  it('matches answers to requests, also when they come back in another order', async () => {
    const app = installFakeApp({});
    const first = androidApp.checkServer('one');
    const second = androidApp.checkServer('two');
    app.answer(1, { outcome: 'notReachable' });
    app.answer(0, { outcome: 'found' });

    await expect(first).resolves.toMatchObject({ outcome: 'found' });
    await expect(second).resolves.toMatchObject({ outcome: 'notReachable' });
  });

  it('takes answers from the app only, not from a page or frame that posts the same', async () => {
    const app = installFakeApp({});
    const answered = androidApp.checkServer('one');
    const forged = JSON.stringify({ id: app.sent[0].id, ok: true, result: { outcome: 'forged' } });
    window.dispatchEvent(new MessageEvent('message', { data: forged, origin: '', source: window }));
    window.dispatchEvent(new MessageEvent('message', { data: forged, origin: 'https://frame.example', source: null }));
    app.answer(0, { outcome: 'found' });
    await expect(answered).resolves.toMatchObject({ outcome: 'found' });
  });

  it('rejects what the app refuses', async () => {
    const app = installFakeApp({});
    const refused = androidApp.restore();
    app.refuse(0);
    await expect(refused).rejects.toThrow();
  });

  it('asks for the state once and follows the update from then on', async () => {
    const app = installFakeApp({ state: STATE });
    const first = renderHook(() => useAppState());
    const second = renderHook(() => useAppState());
    await waitFor(() => expect(first.result.current?.phoneTrips).toBe(2));
    expect(app.sent.filter((message) => message.method === 'state')).toHaveLength(1);

    act(() => app.event('update', { step: 'downloading', version: '0.6.0', received: 5, total: 10 }));

    expect(second.result.current?.update).toMatchObject({ step: 'downloading', received: 5 });
    expect(second.result.current?.mode).toBe('phone');
  });
});
