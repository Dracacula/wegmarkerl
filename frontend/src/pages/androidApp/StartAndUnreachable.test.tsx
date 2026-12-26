import { refresh } from './mocks';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { queryClient } from '@/lib/queryClient';
import { removeFakeApp } from '@/test/fakeAndroidApp';
import { openAppPage, SERVER_STATE, user } from './testApp';

afterEach(removeFakeApp);

const noAnswer = { outcome: 'notReachable', origin: null, version: null, encrypted: false };
const found = { outcome: 'found', origin: 'https://trips.example.com', version: '0.5.0', encrypted: true };

describe('start', () => {
  it('opens the trip list on the device with a fresh sign-in and cache', async () => {
    queryClient.setQueryData(['trips'], ['stale']);
    refresh.mockClear();
    const { app, tripList } = openAppPage('/app/start', { mode: 'new' });
    await user.click(await screen.findByRole('button', { name: 'Start planning' }));

    expect(await tripList()).toBeVisible();
    expect(app.calls('usePhone')).toHaveLength(1);
    expect(refresh).toHaveBeenCalled();
    expect(queryClient.getQueryData(['trips'])).toBeUndefined();
  });
});

describe('unreachable', () => {
  const retry = () => screen.findByRole('button', { name: 'Try again' });

  it('says when a try failed, and opens the server when it answers', async () => {
    const { app, last } = openAppPage('/app/unreachable', SERVER_STATE);
    expect(await retry()).toHaveFocus();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    await user.click(await retry());
    expect(screen.getByRole('status')).toHaveTextContent('Trying trips.example.com');
    await act(async () => app.answer(last('checkServer'), noAnswer));
    expect(screen.getByRole('status')).toHaveTextContent(/Still no answer\. Last tried at \d/);

    await user.click(await retry());
    await act(async () => app.answer(last('checkServer'), found));
    expect(app.calls('openServer')).toEqual([{ origin: 'https://trips.example.com' }]);
  });

  it('tries once by itself when the connection is back, not on top of a running try', async () => {
    const { app } = openAppPage('/app/unreachable', SERVER_STATE);
    await retry();
    expect(app.calls('checkServer')).toEqual([]);

    await act(async () => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    expect(app.calls('checkServer')).toHaveLength(1);
  });

  it('switches to the device and ignores a try that answers afterwards', async () => {
    const { app, last, tripList } = openAppPage('/app/unreachable', SERVER_STATE);
    await user.click(await retry());
    await user.click(screen.getByRole('button', { name: 'Switch to this device' }));
    await act(async () => app.answer(last('checkServer'), found));

    expect(await tripList()).toBeVisible();
    expect(app.calls('openServer')).toEqual([]);
  });
});
