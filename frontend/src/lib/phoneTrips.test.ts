import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { canReachTrips, useInternetStatus } from './connection';
import { useOnlineStatus } from './offline';

describe('trips without a connection', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  });
  afterEach(() => {
    removeFakeApp();
    vi.restoreAllMocks();
  });

  const read = () => ({
    trips: canReachTrips(),
    editing: renderHook(() => useOnlineStatus()).result.current,
    internet: renderHook(() => useInternetStatus()).result.current,
  });

  it('can only be read in a browser and in the app with a server', () => {
    expect(read()).toEqual({ trips: false, editing: false, internet: false });
    installFakeApp({});
    expect(read()).toEqual({ trips: false, editing: false, internet: false });
  });

  it('can be edited as always when they are kept on the phone', () => {
    installFakeApp({});
    keepTripsOnPhone();
    expect(read()).toEqual({ trips: true, editing: true, internet: false });
  });

  it('are fetched and saved without waiting for a connection when they are kept on the phone', async () => {
    installFakeApp({});
    keepTripsOnPhone();
    vi.resetModules();
    const { queryClient } = await import('./queryClient');

    await expect(queryClient.fetchQuery({ queryKey: ['trips'], queryFn: async () => 'read' })).resolves.toBe('read');
    expect(queryClient.getDefaultOptions().mutations?.networkMode).toBe('always');
  });
});
