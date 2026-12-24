import './mocks';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ServerCheck } from '@/lib/androidApp';
import { removeFakeApp } from '@/test/fakeAndroidApp';
import { openAppPage, SERVER_STATE, user } from './testApp';

afterEach(removeFakeApp);

const failed = (outcome: ServerCheck['outcome']): ServerCheck => ({ outcome, origin: null, version: null, encrypted: false });
const found = (origin: string, encrypted = true): ServerCheck => ({ outcome: 'found', origin, version: '0.5.0', encrypted });

async function openAddress(answers: Record<string, unknown> = {}) {
  const page = openAppPage('/app/connect?view=address', { mode: 'new' }, answers);
  const field = await screen.findByLabelText('Server address');
  const connect = () => screen.getByRole('button', { name: 'Connect' });
  return { ...page, field, connect };
}

describe('address view', () => {
  it.each([
    ['invalidAddress', 'This is not a valid address. Example: wegmarkerl.example.com'],
    ['notReachable', 'No answer from trips.example.com.'],
    ['notWegmarkerl', 'Something answers at trips.example.com, but it is not Wegmarkerl.'],
    ['certificateNotTrusted', 'trips.example.com answers, but this device does not trust'],
    ['notEncrypted', 'Addresses with http:// only work in your home network.'],
  ] as const)('says why %s did not work', async (outcome, message) => {
    const { field, connect } = await openAddress({ checkServer: failed(outcome) });
    await user.type(field, 'https://trips.example.com/login');
    await user.click(connect());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Server address')).toHaveAttribute('aria-invalid', 'true');
  });

  it('asks for an address without calling the app', async () => {
    const { app, connect } = await openAddress();
    await user.click(connect());

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the address of your server.');
    expect(app.calls('checkServer')).toEqual([]);
  });

  it('keeps the same field, with the text selected, after no answer, and forgets the result on typing', async () => {
    const { field, connect } = await openAddress({ checkServer: failed('notReachable') });
    await user.type(field, 'trips.example.com');
    await user.click(connect());
    await screen.findByRole('alert');

    expect(screen.getByLabelText('Server address')).toBe(field);
    expect(field).toHaveFocus();
    expect((field as HTMLInputElement).selectionEnd).toBe('trips.example.com'.length);

    await user.type(field, 'x');
    expect(screen.getByLabelText('Server address')).toBe(field);
    expect(field).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('The address you open Wegmarkerl with in the browser.')).toBeVisible();
  });

  it('shows what was found and continues to that server', async () => {
    const { app, field, connect } = await openAddress({ checkServer: found('https://trips.example.com:8443') });
    await user.type(field, 'trips.example.com:8443');
    await user.click(connect());

    const next = await screen.findByRole('button', { name: 'Continue' });
    expect(next).toHaveFocus();
    expect(screen.getByText('Wegmarkerl 0.5.0 found at trips.example.com:8443.')).toBeInTheDocument();
    expect(screen.queryByText('Connection is not encrypted')).toBeNull();

    await user.click(next);
    expect(app.calls('openServer')).toEqual([{ origin: 'https://trips.example.com:8443' }]);
  });

  it('warns when the found server is not encrypted', async () => {
    const { field, connect } = await openAddress({ checkServer: found('http://192.168.1.5', false) });
    await user.type(field, '192.168.1.5');
    await user.click(connect());

    expect(await screen.findByText('Connection is not encrypted')).toBeVisible();
  });

  it('tries the same host with https', async () => {
    const { app, field, connect } = await openAddress({ checkServer: failed('notEncrypted') });
    await user.type(field, 'http://trips.example.com/x');
    await user.click(connect());
    await user.click(await screen.findByRole('button', { name: 'Try with https' }));

    expect(field).toHaveValue('https://trips.example.com');
    expect(app.calls('checkServer').at(-1)).toEqual({ address: 'https://trips.example.com' });
  });

  it('cancels a running check and ignores the late answer', async () => {
    const { app, router, last } = openAppPage('/app/start', { mode: 'new' });
    await user.click(await screen.findByRole('button', { name: 'Connect to a server' }));
    await user.type(await screen.findByLabelText('Server address'), 'trips.example.com');
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByRole('status')).toHaveTextContent('Looking for Wegmarkerl at trips.example.com');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => app.answer(last('checkServer'), found('https://trips.example.com')));

    expect(router.state.location.pathname).toBe('/app/start');
    expect(app.calls('openServer')).toEqual([]);
  });

  it('starts with the saved address when coming from the unreachable screen', async () => {
    openAppPage('/app/connect?view=address&from=unreachable', SERVER_STATE);
    expect(await screen.findByLabelText('Server address')).toHaveValue('https://trips.example.com');
  });
});

describe('place view', () => {
  it('offers to connect when no server is saved', async () => {
    const { router } = openAppPage('/app/connect', { phoneTrips: 0 });
    expect(await screen.findByText('No trips yet. No account, works without internet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Switch to this server' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Connect to a server' }));
    expect(router.state.location.search).toBe('?view=address');
  });

  it('switches to the saved server when it answers', async () => {
    const { app } = openAppPage(
      '/app/connect',
      { serverOrigin: 'https://trips.example.com' },
      { checkServer: found('https://trips.example.com') }
    );
    await user.click(await screen.findByRole('button', { name: 'Switch to this server' }));

    await waitFor(() => expect(app.calls('openServer')).toEqual([{ origin: 'https://trips.example.com' }]));
  });

  it('stays on the device when the saved server does not answer', async () => {
    const { app } = openAppPage(
      '/app/connect',
      { serverOrigin: 'https://trips.example.com' },
      { checkServer: failed('notReachable') }
    );
    await user.click(await screen.findByRole('button', { name: 'Switch to this server' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No answer from trips.example.com.');
    expect(screen.getByRole('button', { name: 'Switch to this server' })).toBeEnabled();
    expect(app.calls('openServer')).toEqual([]);
  });

  it('switches from the server to the device and says so', async () => {
    const { app, tripList } = openAppPage('/app/connect', SERVER_STATE);
    expect(await screen.findByRole('button', { name: 'Copy trips from this device' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Switch to this device' }));

    expect(await tripList()).toBeVisible();
    expect(app.calls('usePhone')).toHaveLength(1);
    expect(screen.getByText('Now showing the trips on this device')).toBeInTheDocument();
  });

  it('offers no copy without trips on the device, and Back returns to the server', async () => {
    const { app } = openAppPage('/app/connect', { ...SERVER_STATE, phoneTrips: 0 });
    await user.click(await screen.findByRole('button', { name: 'Back' }));

    expect(screen.queryByRole('button', { name: 'Copy trips from this device' })).toBeNull();
    expect(app.calls('openServer')).toEqual([{ origin: 'https://trips.example.com' }]);
  });
});
