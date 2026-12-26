import { refresh } from './mocks';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { queryClient } from '@/lib/queryClient';
import { removeFakeApp } from '@/test/fakeAndroidApp';
import { openAppPage, STATE, user } from './testApp';

afterEach(() => {
  removeFakeApp();
  localStorage.clear();
});

const BACKUP = { info: { appVersion: '0.5.0', createdAt: '2026-12-01T10:00:00Z', trips: 3 }, problem: null };
const save = () => screen.findByRole('button', { name: 'Save backup file' });
const choose = () => screen.findByRole('button', { name: 'Choose backup file' });

describe('saving a backup', () => {
  it('remembers the date only once the file is saved', async () => {
    openAppPage('/app/backup', {}, { backUp: 'saved' });
    expect(await screen.findByText('No backup yet')).toBeVisible();
    await user.click(await save());

    expect(await screen.findByText(/^Last backup: /)).toBeVisible();
    expect(screen.getByText('Backup saved')).toBeInTheDocument();
    expect(localStorage.getItem('wegmarkerl.lastBackupAt')).toMatch(/^\d{4}-/);
  });

  it('says nothing when cancelled', async () => {
    openAppPage('/app/backup', {}, { backUp: 'cancelled' });
    await user.click(await save());

    expect(await save()).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('No backup yet')).toBeVisible();
  });

  it('shows a failure until the next try', async () => {
    const { app, last } = openAppPage('/app/backup');
    await user.click(await save());
    expect(screen.getByText('Preparing backup…')).toBeVisible();
    await act(async () => app.answer(last('backUp'), 'failed'));
    expect(screen.getByRole('alert')).toHaveTextContent('The backup could not be saved.');

    await user.click(await save());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('restoring', () => {
  it.each([
    ['unreadable', 'This file is not a Wegmarkerl backup.'],
    ['newer', 'This backup comes from a newer app version.'],
  ])('explains a %s file', async (problem, message) => {
    openAppPage('/app/backup', {}, { pickBackup: { info: null, problem } });
    await user.click(await choose());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('asks first, with both counts, and keeping the trips discards the file', async () => {
    const { app } = openAppPage('/app/backup', {}, { pickBackup: BACKUP });
    await user.click(await choose());

    expect(await screen.findByRole('dialog')).toHaveTextContent(
      /The backup from .+2026 has 3 trips\. 2 trips on this device, with their photos/
    );
    await user.click(screen.getByRole('button', { name: 'Keep my trips' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.calls('discardBackup')).toHaveLength(1);
    expect(app.calls('restore')).toEqual([]);
  });

  it('also asks when the trips were added after the app started', async () => {
    let phoneTrips = 0;
    const { app } = openAppPage('/app/backup', {}, { state: () => ({ ...STATE, phoneTrips }), pickBackup: BACKUP });
    await choose();
    phoneTrips = 1;
    await user.click(await choose());

    expect(await screen.findByRole('dialog')).toHaveTextContent('1 trip on this device, with its photos');
    expect(app.calls('restore')).toEqual([]);
  });

  it('cannot be left while it runs, then opens the restored trips', async () => {
    queryClient.setQueryData(['trips'], ['stale']);
    const { app, router, last, tripList } = openAppPage('/app/backup', {}, { pickBackup: BACKUP });
    await user.click(await choose());
    await user.click(await screen.findByRole('button', { name: 'Replace trips' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Restoring… Keep the app open.');
    await user.escape();
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(app.calls('discardBackup')).toEqual([]);

    await act(async () => app.answer(last('restore'), null));
    expect(await tripList()).toBeVisible();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByText('Backup restored: 3 trips')).toBeInTheDocument();
    expect(queryClient.getQueryData(['trips'])).toBeUndefined();
    expect(localStorage.getItem('wegmarkerl.lastBackupAt')).toBe(BACKUP.info.createdAt);
  });

  it('starts at once on an empty device and ignores Back meanwhile', async () => {
    const { router, app, last } = openAppPage('/app/backup', { phoneTrips: 0 }, { pickBackup: BACKUP });
    await user.click(await choose());
    await waitFor(() => expect(app.calls('restore')).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/app/backup');
    expect(screen.getByText('Restoring… Keep the app open.')).toBeVisible();

    refresh.mockClear();
    await act(async () => app.refuse(last('restore')));
    // The device's server has started again and only takes changes from a fresh sign-in.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Your trips are unchanged.');
    expect(app.calls('discardBackup')).toHaveLength(1);
    expect(await choose()).toBeEnabled();
  });
});
