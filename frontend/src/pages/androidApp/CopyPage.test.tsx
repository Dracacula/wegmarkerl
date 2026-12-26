import './mocks';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { removeFakeApp } from '@/test/fakeAndroidApp';
import { openAppPage, SERVER_STATE, user } from './testApp';

afterEach(removeFakeApp);

const trip = (id: string, title: string, copied = false) => ({
  id,
  title,
  startDate: '2026-05-01',
  endDate: '2026-05-08',
  copied,
});
const TRIPS = [trip('1', 'Alps'), trip('2', 'Coast'), trip('3', 'Old one', true)];
const box = (name: RegExp) => screen.findByRole('checkbox', { name });

async function open(trips = TRIPS) {
  const page = openAppPage('/app/copy', SERVER_STATE, { listTrips: trips });
  await screen.findByRole('button', { name: 'Back' });
  if (trips.length) await screen.findAllByRole('checkbox');
  const answer = (outcome: string) => act(async () => page.app.answer(page.last('copyTrip'), outcome));
  const copy = () => user.click(screen.getByRole('button', { name: /^Copy \d/ }));
  return { ...page, answer, copy };
}

describe('choosing trips', () => {
  it('leaves already copied trips unchecked', async () => {
    await open();
    expect(await box(/Alps/)).toBeChecked();
    expect(await box(/Old one.*Already copied/)).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Copy 2 trips' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'All trips' })).toBeNull();
  });

  it('selects all with more than three trips', async () => {
    await open([...TRIPS, trip('4', 'City')]);
    const all = (await box(/All trips/)) as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
    await user.click(all);
    expect(screen.getByRole('button', { name: 'Copy 4 trips' })).toBeVisible();
  });

  it('asks for a selection', async () => {
    const { app, copy } = await open();
    await user.click(await box(/Alps/));
    await user.click(await box(/Coast/));
    await copy();

    expect(screen.getByRole('alert')).toHaveTextContent('Select at least one trip.');
    expect(app.calls('copyTrip')).toEqual([]);
  });

  it('says that there is nothing to copy', async () => {
    await open([]);
    expect(await screen.findByText('There are no trips on this device.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Copy/ })).toBeNull();
  });

  it('shows the place view outside server mode', async () => {
    openAppPage('/app/copy');
    expect(await screen.findByText('Where your trips are kept')).toBeVisible();
  });
});

describe('copying', () => {
  it('copies one after another and reports all copied', async () => {
    const { app, router, answer, copy } = await open();
    await copy();
    expect(screen.getByRole('status')).toHaveTextContent('Copying 1 of 2');
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Copying 1 of 2');

    await answer('copied');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    await answer('copied');

    expect(await screen.findByRole('heading', { name: '2 trips copied' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
    expect(app.calls('copyTrip')).toEqual([{ id: '1' }, { id: '2' }]);
    expect(router.state.location.pathname).toBe('/app/copy');
  });

  it('copies the rest after the server stopped answering', async () => {
    const { app, answer, copy } = await open();
    await copy();
    await answer('copied');
    await answer('notReachable');

    expect(await screen.findByRole('heading', { name: '1 of 2 trips copied' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('The server stopped answering');
    await user.click(screen.getByRole('button', { name: 'Copy the rest' }));
    expect(app.calls('copyTrip').at(-1)).toEqual({ id: '2' });
    await answer('copied');
    expect(await screen.findByRole('heading', { name: '2 trips copied' })).toBeVisible();
  });

  it('sends to sign in again when signed out', async () => {
    const { app, answer, copy } = await open();
    await copy();
    await answer('signedOut');
    await user.click(await screen.findByRole('button', { name: 'Sign in again' }));

    expect(screen.queryByRole('button', { name: 'Copy the rest' })).toBeNull();
    expect(app.calls('openServer')).toEqual([{ origin: 'https://trips.example.com' }]);
  });

  it('names a too large and a refused trip', async () => {
    const { answer, copy } = await open();
    await copy();
    await answer('tooLarge');
    await answer('refused');

    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('“Alps” is too large for the server');
    expect(alerts[1]).toHaveTextContent('The server did not accept “Coast”');
    expect(screen.getByRole('button', { name: 'Copy the rest' })).toBeVisible();
  });

  it('offers only Done when nothing but too large trips is left', async () => {
    const { answer, copy } = await open();
    await copy();
    await answer('copied');
    await answer('tooLarge');

    expect(await screen.findByRole('button', { name: 'Done' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Copy the rest' })).toBeNull();
  });

  it('stops after the trip in flight', async () => {
    const { app, answer, copy } = await open();
    await copy();
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await answer('copied');

    expect(await screen.findByText('Nothing is lost: everything is still on this device.')).toBeVisible();
    expect(screen.getByText('Not copied')).toBeVisible();
    expect(app.calls('copyTrip')).toHaveLength(1);
  });
});
