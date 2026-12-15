import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@/i18n';
import { AuthProvider, useAuth } from './AuthContext';
import { ApiError, api, getCsrfToken, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import * as offline from '@/lib/offline';
import type { AuthMeDto, AuthStatusDto } from '@/lib/types';

const STATUS_OK: AuthStatusDto = {
  hasUsers: true,
  allowLocalRegistration: true,
  oidcEnabled: false,
  oidcDisplayName: 'SSO',
};

const USER_A: AuthMeDto = {
  id: 'user-a',
  email: 'a@example.com',
  displayName: 'Alice',
  role: 'User',
  locale: 'en',
  csrfToken: 'csrf-a',
  atlasWaiting: 0,
};

const USER_B: AuthMeDto = {
  id: 'user-b',
  email: 'b@example.com',
  displayName: 'Bob',
  role: 'Admin',
  locale: 'en',
  csrfToken: 'csrf-b',
  atlasWaiting: 2,
};

function Harness() {
  const { user, loading, isOfflineSession, logout, login } = useAuth();
  if (loading) return <div>loading</div>;
  return (
    <div>
      <div data-testid="user-id">{user?.id ?? 'none'}</div>
      <div data-testid="offline-session">{String(isOfflineSession)}</div>
      <button type="button" onClick={() => void logout()}>
        do-logout
      </button>
      <button type="button" onClick={() => void login('b@example.com', 'pass')}>
        do-login-b
      </button>
    </div>
  );
}

describe('AuthContext cache hygiene, offline boot, and logout resilience', () => {
  beforeEach(() => {
    localStorage.clear();
    queryClient.clear();
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    queryClient.clear();
    setCsrfToken(null);
  });

  it('wipes queryClient, CSRF token, and offline caches on logout even if /logout rejects', async () => {
    vi.spyOn(api.auth, 'status').mockResolvedValue(STATUS_OK);
    vi.spyOn(api.auth, 'me').mockImplementation(async () => {
      setCsrfToken(USER_A.csrfToken);
      return USER_A;
    });
    vi.spyOn(api.auth, 'logout').mockRejectedValue(new TypeError('Failed to fetch'));
    const clearOfflineSpy = vi
      .spyOn(offline, 'clearAllOfflineData')
      .mockResolvedValue(undefined);
    const clearQuerySpy = vi.spyOn(queryClient, 'clear');

    queryClient.setQueryData(['trips'], [{ id: 't1' }]);

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-a');
    });
    expect(getCsrfToken()).toBe('csrf-a');

    fireEvent.click(screen.getByText('do-logout'));

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('none');
    });
    expect(getCsrfToken()).toBeNull();
    expect(clearQuerySpy).toHaveBeenCalled();
    expect(clearOfflineSpy).toHaveBeenCalled();
    expect(queryClient.getQueryData(['trips'])).toBeUndefined();
  });

  it('keeps last-known user on offline cold-start when /auth/me fails with network error', async () => {
    offline.saveLastKnownUser({
      id: USER_A.id,
      email: USER_A.email,
      displayName: USER_A.displayName,
      role: USER_A.role,
    });

    vi.spyOn(api.auth, 'status').mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(api.auth, 'me').mockRejectedValue(new TypeError('Failed to fetch'));
    const clearOfflineSpy = vi
      .spyOn(offline, 'clearAllOfflineData')
      .mockResolvedValue(undefined);

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-a');
    });
    expect(screen.getByTestId('offline-session')).toHaveTextContent('true');
    expect(clearOfflineSpy).not.toHaveBeenCalled();
  });

  it('clears user and caches when /auth/me fails with HTTP 401', async () => {
    offline.saveLastKnownUser({
      id: USER_A.id,
      email: USER_A.email,
      displayName: USER_A.displayName,
      role: USER_A.role,
    });
    queryClient.setQueryData(['trips'], [{ id: 't1' }]);

    vi.spyOn(api.auth, 'status').mockResolvedValue(STATUS_OK);
    vi.spyOn(api.auth, 'me').mockRejectedValue(new ApiError(401, 'Unauthorized'));
    const clearOfflineSpy = vi
      .spyOn(offline, 'clearAllOfflineData')
      .mockResolvedValue(undefined);
    const clearQuerySpy = vi.spyOn(queryClient, 'clear');

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('none');
    });
    expect(screen.getByTestId('offline-session')).toHaveTextContent('false');
    expect(clearQuerySpy).toHaveBeenCalled();
    expect(clearOfflineSpy).toHaveBeenCalled();
  });

  it('clears queryClient and offline caches when switching to a different user on login', async () => {
    vi.spyOn(api.auth, 'status').mockResolvedValue(STATUS_OK);
    vi.spyOn(api.auth, 'me').mockResolvedValue(USER_A);
    vi.spyOn(api.auth, 'login').mockResolvedValue(USER_B);
    const clearOfflineSpy = vi
      .spyOn(offline, 'clearAllOfflineData')
      .mockResolvedValue(undefined);
    const clearQuerySpy = vi.spyOn(queryClient, 'clear');

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-a');
    });
    clearOfflineSpy.mockClear();
    clearQuerySpy.mockClear();

    fireEvent.click(screen.getByText('do-login-b'));

    await waitFor(() => {
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-b');
    });
    expect(clearQuerySpy).toHaveBeenCalledTimes(1);
    expect(clearOfflineSpy).toHaveBeenCalledTimes(1);
  });
});
