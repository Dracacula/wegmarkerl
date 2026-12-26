import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import i18n from 'i18next';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { AdminSettingsPage } from './AdminSettingsPage';

vi.mock('@/app/AuthContext', () => {
  const auth = { user: { id: '1', displayName: 'Ada', email: 'a@b.c', role: 'Admin' } };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});
vi.mock('@/lib/api', () => ({
  api: { admin: { getSettings: vi.fn(), updateSettings: vi.fn(), listUsers: vi.fn(), backupUrl: () => '' } },
}));

const settings = {
  allowLocalRegistration: false,
  allowOidcAutoProvision: true,
  oidcEnabled: true,
  oidcDisplayName: 'SSO',
  oidcIssuerUrl: 'https://auth.example.com',
  oidcClientId: 'id',
  oidcScopes: 'openid',
  oidcAdminGroupClaim: 'groups',
  oidcAdminGroupValue: 'admins',
  oidcRequireVerifiedEmail: false,
  mapProvider: 'osm',
  googleMapType: 'roadmap',
  osmTileUrl: 'https://tiles.example.com/{z}/{x}/{y}.png',
  osmTileAttribution: 'x',
  tileMaxZoom: 18,
  routingProvider: 'osrm',
  routingBaseUrl: 'https://route.example.com',
  geocodingProvider: 'photon',
  geocodingBaseUrl: 'https://geo.example.com',
  weatherProvider: 'open-meteo',
  weatherBaseUrl: '',
  maxUploadMb: 77,
  defaultUnits: 'mi',
  defaultTemperatureUnit: 'f',
};

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/admin']}>
            <AdminSettingsPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('AdminSettingsPage', () => {
  beforeEach(async () => {
    vi.mocked(api.admin.getSettings).mockResolvedValue(settings as never);
    vi.mocked(api.admin.updateSettings).mockResolvedValue(settings as never);
    await i18n.changeLanguage('en');
  });
  afterEach(() => {
    removeFakeApp();
    vi.clearAllMocks();
  });

  it('keeps its tabs for a server', async () => {
    show();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(i18n.t('admin.title'));
    expect(screen.getByText(i18n.t('admin.subtitle'))).toBeInTheDocument();
  });

  it('shows only the map and online services on a device', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: null });
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Map and online services');
    expect(screen.getByText(/All of them need internet/)).toBeInTheDocument();
    expect(await screen.findByText(i18n.t('admin.weatherSection'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('admin.basemap'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('admin.routingProvider'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('admin.geocodingProvider'))).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    for (const key of ['admin.maxUploadMb', 'admin.defaultUnits', 'admin.defaultTemperatureUnit', 'admin.allowLocalRegistration']) {
      expect(screen.queryByText(i18n.t(key))).toBeNull();
    }
    expect(api.admin.listUsers).not.toHaveBeenCalled();
  });

  it('saves on a device without resetting what it does not show', async () => {
    keepTripsOnPhone();
    installFakeApp({ state: null });
    show();
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('app.save') }));
    await waitFor(() => expect(api.admin.updateSettings).toHaveBeenCalled());
    expect(vi.mocked(api.admin.updateSettings).mock.calls[0][0]).toMatchObject({
      maxUploadMb: 77,
      defaultUnits: 'mi',
      defaultTemperatureUnit: 'f',
      oidcEnabled: true,
      oidcDisplayName: 'SSO',
      allowLocalRegistration: false,
      routingBaseUrl: 'https://route.example.com',
    });
  });
});
