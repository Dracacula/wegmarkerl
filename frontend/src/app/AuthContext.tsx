import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError, api, onUnauthorized, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import {
  clearAllOfflineData,
  getLastKnownUser,
  saveLastKnownUser,
} from '@/lib/offline';
import type { AuthMeDto, AuthStatusDto, Locale } from '@/lib/types';
import { getAppLocale, setAppLocale } from '@/i18n';

export interface AuthContextValue {
  user: AuthMeDto | null;
  status: AuthStatusDto | null;
  loading: boolean;
  isOfflineSession: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    displayName: string,
    password: string,
    inviteToken?: string,
    setupToken?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  updateLocale: (locale: Locale) => Promise<void>;
  setAtlasWaiting: (count: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthMeDto | null>(null);
  const [status, setStatus] = useState<AuthStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const previousUserIdRef = useRef<string | null>(getLastKnownUser()?.id ?? null);

  const clearClientState = useCallback(async () => {
    setCsrfToken(null);
    setUser(null);
    setIsOfflineSession(false);
    previousUserIdRef.current = null;
    queryClient.clear();
    await clearAllOfflineData();
  }, []);

  const applyAuthenticatedUser = useCallback(async (me: AuthMeDto) => {
    if (previousUserIdRef.current && previousUserIdRef.current !== me.id) {
      queryClient.clear();
      await clearAllOfflineData();
    }
    previousUserIdRef.current = me.id;
    saveLastKnownUser({
      id: me.id,
      email: me.email,
      displayName: me.displayName,
      role: me.role,
    });
    setUser(me);
    setIsOfflineSession(false);
    if (me.locale) {
      setAppLocale(me.locale);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, meRes] = await Promise.allSettled([
        api.auth.status(),
        api.auth.me(),
      ]);
      if (statusRes.status === 'fulfilled') {
        setStatus(statusRes.value);
      }
      if (meRes.status === 'fulfilled') {
        await applyAuthenticatedUser(meRes.value);
      } else {
        const reason = meRes.reason;
        if (reason instanceof ApiError && reason.status === 401) {
          await clearClientState();
        } else {
          // Network error / offline / 5xx: preserve last-known user for offline read-only boot
          const lastUser = getLastKnownUser();
          if (lastUser) {
            previousUserIdRef.current = lastUser.id;
            setUser((prev) =>
              prev ?? {
                ...lastUser,
                locale: getAppLocale(),
                csrfToken: '',
                atlasWaiting: 0,
              }
            );
            setIsOfflineSession(true);
          } else {
            setUser(null);
            setIsOfflineSession(false);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [applyAuthenticatedUser, clearClientState]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return onUnauthorized(() => {
      void clearClientState();
    });
  }, [clearClientState]);

  const login = useCallback(
    async (email: string, password: string) => {
      const me = await api.auth.login({ email, password });
      await applyAuthenticatedUser(me);
      api.auth.status().then(setStatus).catch(() => {});
    },
    [applyAuthenticatedUser]
  );

  const register = useCallback(
    async (
      email: string,
      displayName: string,
      password: string,
      inviteToken?: string,
      setupToken?: string
    ) => {
      const me = await api.auth.register({
        email,
        displayName,
        password,
        ...(inviteToken ? { inviteToken } : {}),
        ...(setupToken ? { setupToken } : {}),
      });
      await applyAuthenticatedUser(me);
      api.auth.status().then(setStatus).catch(() => {});
    },
    [applyAuthenticatedUser]
  );

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Session may already be expired or client offline; always wipe local caches
    } finally {
      await clearClientState();
      api.auth.status().then(setStatus).catch(() => {});
    }
  }, [clearClientState]);

  const updateLocale = useCallback(
    async (locale: Locale) => {
      setAppLocale(locale);
      if (user) {
        try {
          const updated = await api.auth.updateMe({ locale });
          setUser(updated);
        } catch {
          // keep local locale even if offline
        }
      }
    },
    [user]
  );

  const setAtlasWaiting = useCallback((count: number) => {
    const safe = Math.max(0, Math.floor(count));
    setUser((prev) =>
      prev && prev.atlasWaiting !== safe ? { ...prev, atlasWaiting: safe } : prev
    );
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        loading,
        isOfflineSession,
        refresh,
        login,
        register,
        logout,
        updateLocale,
        setAtlasWaiting,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
