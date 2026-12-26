import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  HardDrive,
  KeyRound,
  Map,
  MoreHorizontal,
  Pencil,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { errorMessage, formatExpiry, makeToastError } from '@/lib/formatters';
import type {
  AdminSettingsDto,
  AdminUserDto,
  DistanceUnit,
  GeocodingProvider,
  GoogleMapType,
  MapProvider,
  ResetLinkDto,
  RoutingProvider,
  TemperatureUnit,
  TransitRoutingProvider,
  UpdateAdminSettingsRequest,
  UserRole,
  WeatherProvider,
} from '@/lib/types';
import { AppHeader } from '@/components/layout/Shell';
import {
  Alert,
  Badge,
  Button,
  buttonClass,
  ConfirmDialog,
  CopyField,
  Dialog,
  FieldLabel,
  IconButton,
  Input,
  InsetPanel,
  Menu,
  MenuItem,
  MenuSeparator,
  SectionLabel,
  Select,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '@/components/ui';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { useAuth } from '@/app/AuthContext';
import { TILE_PRESETS, resolveBasemapPreset, type BasemapPresetId } from '@/components/map/mapPresets';
import { keyErrorMessage, keySaveWarning } from '@/lib/googleKeyError';
import { keepsTripsOnPhone } from '@/lib/androidApp';

type AdminTab = 'general' | 'maps' | 'users' | 'backup';

interface GeneralSettingsForm {
  allowLocalRegistration: boolean;
  allowOidcAutoProvision: boolean;
  oidcEnabled: boolean;
  oidcDisplayName: string;
  oidcIssuerUrl: string;
  oidcClientId: string;
  oidcClientSecret: string;
  clearOidcClientSecret: boolean;
  oidcScopes: string;
  oidcAdminGroupClaim: string;
  oidcAdminGroupValue: string;
  oidcRequireVerifiedEmail: boolean;
}

interface MapsSettingsForm {
  mapProvider: MapProvider;
  googleMapType: GoogleMapType;
  googleApiKey: string;
  clearGoogleApiKey: boolean;
  osmTileUrl: string;
  osmTileAttribution: string;
  tileMaxZoom: number;
  routingProvider: RoutingProvider;
  routingBaseUrl: string;
  routingApiKey: string;
  clearRoutingApiKey: boolean;
  transitRoutingProvider: TransitRoutingProvider;
  transitRoutingBaseUrl: string;
  geocodingProvider: GeocodingProvider;
  geocodingBaseUrl: string;
  weatherProvider: WeatherProvider;
  weatherBaseUrl: string;
  weatherApiKey: string;
  clearWeatherApiKey: boolean;
  maxUploadMb: number;
  defaultUnits: DistanceUnit;
  defaultTemperatureUnit: TemperatureUnit;
}

const WEATHER_BASE_URL_PLACEHOLDERS: Record<WeatherProvider, string> = {
  'open-meteo': 'https://api.open-meteo.com',
  openweathermap: 'https://api.openweathermap.org',
  weatherapi: 'https://api.weatherapi.com',
  disabled: '',
};

interface PendingDisableTarget {
  user: AdminUserDto;
  payload: {
    userId: string;
    role?: UserRole;
    isActive: boolean;
    displayName?: string;
    email?: string;
    newPassword?: string;
  };
}

const ROUTING_DEFAULT_URLS: Partial<Record<RoutingProvider, string>> = {
  osrm: 'https://routing.openstreetmap.de/routed-{profile}',
  valhalla: 'https://valhalla1.openstreetmap.de',
  openrouteservice: 'https://api.heigit.org/openrouteservice',
};

const KNOWN_ROUTING_DEFAULT_URLS = new Set<string>([
  '',
  'https://router.project-osrm.org',
  'https://api.openrouteservice.org',
  ...Object.values(ROUTING_DEFAULT_URLS).filter((v): v is string => Boolean(v)),
]);

function resolveDefaultRoutingUrl(
  nextProvider: RoutingProvider,
  currentUrl: string
): string {
  const normalized = currentUrl.trim().replace(/\/+$/, '');
  const nextDefault = ROUTING_DEFAULT_URLS[nextProvider];
  if (nextDefault && KNOWN_ROUTING_DEFAULT_URLS.has(normalized)) {
    return nextDefault;
  }
  return currentUrl;
}

function toGeneralForm(s: AdminSettingsDto): GeneralSettingsForm {
  return {
    allowLocalRegistration: s.allowLocalRegistration,
    allowOidcAutoProvision: s.allowOidcAutoProvision,
    oidcEnabled: s.oidcEnabled,
    oidcDisplayName: s.oidcDisplayName,
    oidcIssuerUrl: s.oidcIssuerUrl,
    oidcClientId: s.oidcClientId,
    oidcClientSecret: '',
    clearOidcClientSecret: false,
    oidcScopes: s.oidcScopes,
    oidcAdminGroupClaim: s.oidcAdminGroupClaim,
    oidcAdminGroupValue: s.oidcAdminGroupValue,
    oidcRequireVerifiedEmail: s.oidcRequireVerifiedEmail,
  };
}

function toMapsForm(s: AdminSettingsDto): MapsSettingsForm {
  return {
    mapProvider: s.mapProvider,
    googleMapType: s.googleMapType,
    googleApiKey: '',
    clearGoogleApiKey: false,
    osmTileUrl: s.osmTileUrl,
    osmTileAttribution: s.osmTileAttribution,
    tileMaxZoom: s.tileMaxZoom,
    routingProvider: s.routingProvider,
    routingBaseUrl: s.routingBaseUrl,
    routingApiKey: '',
    clearRoutingApiKey: false,
    transitRoutingProvider: s.transitRoutingProvider ?? 'motis',
    transitRoutingBaseUrl: s.transitRoutingBaseUrl ?? 'https://api.transitous.org',
    geocodingProvider: s.geocodingProvider,
    geocodingBaseUrl: s.geocodingBaseUrl,
    weatherProvider: s.weatherProvider,
    weatherBaseUrl: s.weatherBaseUrl,
    weatherApiKey: '',
    clearWeatherApiKey: false,
    maxUploadMb: s.maxUploadMb,
    defaultUnits: s.defaultUnits,
    defaultTemperatureUnit: s.defaultTemperatureUnit,
  };
}

function SettingsSkeleton() {
  return (
    <div className="atlas-card p-5 space-y-4">
      <div className="space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-3/4" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[var(--border-subtle)]">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
      <div className="flex justify-end pt-2">
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { t } = useTranslation();
  const { user: currentUser } = useAuth();
  const { pushToast } = useToast();
  const toastError = makeToastError(pushToast);
  const queryClient = useQueryClient();
  const deviceOnly = keepsTripsOnPhone();
  const [tab, setTab] = useState<AdminTab>(deviceOnly ? 'maps' : 'general');

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => api.admin.getSettings(),
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.admin.listUsers(),
    enabled: tab === 'users',
  });

  const [generalForm, setGeneralForm] = useState<GeneralSettingsForm | null>(null);
  const [mapsForm, setMapsForm] = useState<MapsSettingsForm | null>(null);
  // Picked map style; null = derived from the saved settings (a Custom URL equal to a preset reopens as that preset)
  const [basemapChoice, setBasemapChoice] = useState<BasemapPresetId | null>(null);
  const [googleKeyError, setGoogleKeyError] = useState<string | null>(null);

  const [resetResult, setResetResult] = useState<{
    email: string;
    data: ResetLinkDto;
  } | null>(null);

  // Admin User CRUD dialogs & confirmations
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('User');

  const [editingUser, setEditingUser] = useState<AdminUserDto | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('User');
  const [editActive, setEditActive] = useState(true);
  const [editPassword, setEditPassword] = useState('');

  const [confirmDisableTarget, setConfirmDisableTarget] =
    useState<PendingDisableTarget | null>(null);
  const [confirmResetUser, setConfirmResetUser] = useState<AdminUserDto | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUserDto | null>(null);

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setGeneralForm((prev) => prev ?? toGeneralForm(s));
    setMapsForm((prev) => prev ?? toMapsForm(s));
  }, [settingsQuery.data]);

  const saveGeneralMutation = useMutation({
    mutationFn: (payload: UpdateAdminSettingsRequest) =>
      api.admin.updateSettings(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-settings'], updated);
      setGeneralForm(toGeneralForm(updated));
      queryClient.invalidateQueries({ queryKey: ['public-config'] });
      pushToast({ title: t('admin.settingsSaved') });
    },
    onError: toastError,
  });

  const bulkRecalcMutation = useMutation({
    mutationFn: (onlyFallback: boolean) => api.admin.recalculateAllRoutes(onlyFallback),
    onSuccess: (res) => {
      pushToast({
        title:
          res.queuedCount > 0
            ? res.truncated
              ? t('admin.bulkRecalcQueuedTruncated', { count: res.queuedCount })
              : t('admin.bulkRecalcQueued', { count: res.queuedCount })
            : t('admin.bulkRecalcNone'),
      });
    },
    onError: toastError,
  });

  const saveMapsMutation = useMutation({
    mutationFn: (payload: UpdateAdminSettingsRequest) =>
      api.admin.updateSettings(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-settings'], updated);
      setMapsForm(toMapsForm(updated));
      setBasemapChoice(null);
      setGoogleKeyError(null);
      queryClient.invalidateQueries({ queryKey: ['public-config'] });
      queryClient.invalidateQueries({ queryKey: ['weather'] });
      const warning = keySaveWarning(updated, t);
      pushToast(
        warning
          ? { title: t('admin.settingsSaved'), description: warning }
          : { title: t('admin.settingsSaved') }
      );
    },
    onError: (err) => {
      // A refused Google key is shown under the key field; everything else stays a toast
      const keyMessage = keyErrorMessage(err, t);
      if (keyMessage) setGoogleKeyError(keyMessage);
      else toastError(err);
    },
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      api.admin.createUser({
        email: newUserEmail.trim(),
        displayName: newUserName.trim(),
        password: newUserPassword,
        role: newUserRole,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setCreateUserOpen(false);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      setNewUserRole('User');
      pushToast({ title: t('admin.userCreated') });
    },
    onError: toastError,
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      role,
      isActive,
      displayName,
      email,
      newPassword,
    }: {
      userId: string;
      role?: UserRole;
      isActive?: boolean;
      displayName?: string;
      email?: string;
      newPassword?: string;
    }) =>
      api.admin.updateUser(userId, {
        role,
        isActive,
        displayName,
        email,
        newPassword: newPassword || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setEditingUser(null);
      setConfirmDisableTarget(null);
      setEditPassword('');
      pushToast({ title: t('admin.userUpdated') });
    },
    onError: toastError,
  });

  const deleteUserMutation = useMutation({
    mutationFn: (userId: string) => api.admin.deleteUser(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setDeletingUser(null);
      pushToast({ title: t('admin.userDeleted') });
    },
    onError: toastError,
  });

  const resetLinkMutation = useMutation({
    mutationFn: async (u: AdminUserDto) => {
      const data = await api.admin.createResetLink(u.id);
      return { email: u.email, data };
    },
    onSuccess: (result) => {
      setResetResult(result);
      setConfirmResetUser(null);
    },
    onError: toastError,
  });

  const openEditUser = (u: AdminUserDto) => {
    setEditingUser(u);
    setEditEmail(u.email);
    setEditName(u.displayName);
    setEditRole(u.role);
    setEditActive(u.isActive);
    setEditPassword('');
  };

  const handleSaveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      settingsQuery.isLoading ||
      !settingsQuery.isSuccess ||
      !settingsQuery.data ||
      !generalForm
    ) {
      return;
    }
    const base = toMapsForm(settingsQuery.data);
    saveGeneralMutation.mutate({
      ...base,
      ...generalForm,
    });
  };

  const handleBasemapChange = (id: BasemapPresetId) => {
    if (!mapsForm) return;
    setBasemapChoice(id);
    setGoogleKeyError(null);
    if (id === 'google') {
      // Google tiles, routes and place search are meant to be used together
      setMapsForm({
        ...mapsForm,
        mapProvider: 'google',
        routingProvider: 'google',
        geocodingProvider: 'google',
      });
      return;
    }
    const preset = TILE_PRESETS.find((p) => p.id === id);
    // Google routes/places may only be shown on a Google map: fall back to the OSM defaults
    const leavingGoogleRouting = mapsForm.routingProvider === 'google';
    const leavingGoogleGeocoding = mapsForm.geocodingProvider === 'google';
    setMapsForm({
      ...mapsForm,
      mapProvider: 'osm',
      ...(preset ? { osmTileUrl: preset.url, osmTileAttribution: preset.attribution } : {}),
      ...(leavingGoogleRouting
        ? {
            routingProvider: 'osrm' as const,
            routingBaseUrl: ROUTING_DEFAULT_URLS.osrm!,
          }
        : {}),
      ...(leavingGoogleGeocoding
        ? { geocodingProvider: 'photon' as const, geocodingBaseUrl: 'https://photon.komoot.io' }
        : {}),
    });
  };

  const basemap: BasemapPresetId = mapsForm
    ? basemapChoice ?? resolveBasemapPreset(mapsForm.mapProvider, mapsForm.osmTileUrl)
    : 'openfreemap';

  const handleSaveMaps = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      settingsQuery.isLoading ||
      !settingsQuery.isSuccess ||
      !settingsQuery.data ||
      !mapsForm
    ) {
      return;
    }
    const base = toGeneralForm(settingsQuery.data);
    saveMapsMutation.mutate({
      ...base,
      ...mapsForm,
    });
  };

  const handleSubmitEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const payload = {
      userId: editingUser.id,
      displayName: editName.trim(),
      email: editEmail.trim(),
      role: editRole,
      isActive: editActive,
      newPassword: editPassword || undefined,
    };
    if (editingUser.isActive && !editActive) {
      setConfirmDisableTarget({ user: editingUser, payload });
      return;
    }
    updateUserMutation.mutate(payload);
  };

  const fullResetUrl = resetResult
    ? resetResult.data.resetUrl.startsWith('http')
      ? resetResult.data.resetUrl
      : `${window.location.origin}${resetResult.data.resetUrl}`
    : '';

  const roleLabel = (role: UserRole) =>
    role === 'Admin' ? t('admin.roleAdmin') : t('admin.roleUser');

  const roleOptions = [
    { value: 'User', label: t('admin.roleUser') },
    { value: 'Admin', label: t('admin.roleAdmin') },
  ];

  const settingsReady = settingsQuery.isSuccess && !settingsQuery.isLoading;

  const renderUserMenu = (u: AdminUserDto) => {
    const isSelf = currentUser?.id === u.id;
    return (
      <Menu
        align="end"
        trigger={
          <IconButton
            variant="ghost"
            aria-label={u.displayName}
            title={t('app.edit')}
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        }
      >
        <MenuItem onSelect={() => openEditUser(u)}>
          <Pencil className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
          <span>{t('admin.editUser')}</span>
        </MenuItem>
        <MenuItem onSelect={() => setConfirmResetUser(u)}>
          <KeyRound className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
          <span>{t('admin.generateResetLink')}</span>
        </MenuItem>
        {!isSelf && (
          <>
            {u.isActive ? (
              <MenuItem
                tone="danger"
                onSelect={() =>
                  setConfirmDisableTarget({
                    user: u,
                    payload: { userId: u.id, isActive: false },
                  })
                }
              >
                <UserX className="h-4 w-4 shrink-0" />
                <span>{t('admin.disabled')}</span>
              </MenuItem>
            ) : (
              <MenuItem
                onSelect={() =>
                  updateUserMutation.mutate({ userId: u.id, isActive: true })
                }
              >
                <UserCheck className="h-4 w-4 shrink-0 text-[var(--route-ink)]" />
                <span>{t('admin.active')}</span>
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem tone="danger" onSelect={() => setDeletingUser(u)}>
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>{t('admin.deleteUser')}</span>
            </MenuItem>
          </>
        )}
      </Menu>
    );
  };

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <AppHeader
        sticky
        leading={
          <>
            <Link
              to="/"
              className={buttonClass('ghost', 'icon', 'shrink-0')}
              aria-label={t('app.backToTrips')}
              title={t('app.backToTrips')}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="text-base font-semibold tracking-tight truncate">
              {deviceOnly ? t('androidApp.services.title') : t('admin.title')}
            </h1>
          </>
        }
        trailing={<SettingsMenu showLogout hideAdminLink />}
      />

      <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5 flex-1">
        <p className="text-sm text-[var(--ink-muted)]">
          {deviceOnly ? t('androidApp.services.subtitle') : t('admin.subtitle')}
        </p>

        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as AdminTab)}
          className="space-y-5"
        >
          {!deviceOnly && (
            <TabsList>
              <TabsTrigger value="general">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>{t('admin.tabGeneral')}</span>
              </TabsTrigger>
              <TabsTrigger value="maps">
                <Map className="h-3.5 w-3.5 shrink-0" />
                <span>{t('admin.tabMaps')}</span>
              </TabsTrigger>
              <TabsTrigger value="users">
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>{t('admin.tabUsers')}</span>
              </TabsTrigger>
              <TabsTrigger value="backup">
                <HardDrive className="h-3.5 w-3.5 shrink-0" />
                <span>{t('admin.tabBackup')}</span>
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="general">
            {settingsQuery.isLoading ? (
              <SettingsSkeleton />
            ) : settingsQuery.isError ? (
              <Alert
                tone="danger"
                title={t('app.loadFailed')}
                description={errorMessage(settingsQuery.error)}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => settingsQuery.refetch()}
                  >
                    {t('app.retry')}
                  </Button>
                }
              />
            ) : generalForm ? (
              <form onSubmit={handleSaveGeneral} className="atlas-card p-5 space-y-4">
                <div className="divide-y divide-[var(--border-subtle)]">
                  <Switch
                    id="admin-allow-local"
                    checked={generalForm.allowLocalRegistration}
                    onCheckedChange={(checked) =>
                      setGeneralForm({
                        ...generalForm,
                        allowLocalRegistration: checked,
                      })
                    }
                    label={t('admin.allowLocalRegistration')}
                  />
                  <Switch
                    id="admin-oidc-enabled"
                    checked={generalForm.oidcEnabled}
                    onCheckedChange={(checked) =>
                      setGeneralForm({ ...generalForm, oidcEnabled: checked })
                    }
                    label={t('admin.oidcEnabled')}
                  />
                  <Switch
                    id="admin-oidc-autoprovision"
                    checked={generalForm.allowOidcAutoProvision}
                    onCheckedChange={(checked) =>
                      setGeneralForm({
                        ...generalForm,
                        allowOidcAutoProvision: checked,
                      })
                    }
                    label={t('admin.allowOidcAutoProvision')}
                  />
                  <Switch
                    id="admin-oidc-require-verified-email"
                    checked={generalForm.oidcRequireVerifiedEmail}
                    onCheckedChange={(checked) =>
                      setGeneralForm({
                        ...generalForm,
                        oidcRequireVerifiedEmail: checked,
                      })
                    }
                    label={t('admin.oidcRequireVerifiedEmail')}
                    hint={t('admin.oidcRequireVerifiedEmailHint')}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-[var(--border-subtle)]">
                  <div>
                    <FieldLabel htmlFor="oidc-label">
                      {t('admin.oidcDisplayName')}
                    </FieldLabel>
                    <Input
                      id="oidc-label"
                      value={generalForm.oidcDisplayName}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          oidcDisplayName: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="oidc-issuer">
                      {t('admin.oidcIssuerUrl')}
                    </FieldLabel>
                    <Input
                      id="oidc-issuer"
                      type="url"
                      value={generalForm.oidcIssuerUrl}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          oidcIssuerUrl: e.target.value,
                        })
                      }
                      placeholder="https://auth.example.com/application/o/wegmarkerl/"
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="oidc-cid">
                      {t('admin.oidcClientId')}
                    </FieldLabel>
                    <Input
                      id="oidc-cid"
                      value={generalForm.oidcClientId}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          oidcClientId: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel
                      htmlFor="oidc-secret"
                      hint={
                        generalForm.clearOidcClientSecret
                          ? t('admin.secretWillBeCleared')
                          : settingsQuery.data?.oidcClientSecretConfigured
                            ? t('admin.secretConfigured')
                            : undefined
                      }
                    >
                      {t('admin.oidcClientSecret')}
                    </FieldLabel>
                    <div className="flex items-center gap-2">
                      <Input
                        id="oidc-secret"
                        type="password"
                        disabled={generalForm.clearOidcClientSecret}
                        value={generalForm.oidcClientSecret}
                        onChange={(e) =>
                          setGeneralForm({
                            ...generalForm,
                            oidcClientSecret: e.target.value,
                            clearOidcClientSecret: false,
                          })
                        }
                      />
                      {settingsQuery.data?.oidcClientSecretConfigured && (
                        <Button
                          type="button"
                          size="sm"
                          variant={generalForm.clearOidcClientSecret ? 'secondary' : 'ghost'}
                          className={
                            generalForm.clearOidcClientSecret
                              ? 'shrink-0'
                              : 'shrink-0 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]'
                          }
                          onClick={() =>
                            setGeneralForm({
                              ...generalForm,
                              oidcClientSecret: '',
                              clearOidcClientSecret: !generalForm.clearOidcClientSecret,
                            })
                          }
                        >
                          {generalForm.clearOidcClientSecret
                            ? t('admin.keepSecret')
                            : t('admin.clearSecret')}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="oidc-scopes">
                      {t('admin.oidcScopes')}
                    </FieldLabel>
                    <Input
                      id="oidc-scopes"
                      value={generalForm.oidcScopes}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          oidcScopes: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div>
                      <FieldLabel htmlFor="oidc-gclaim">
                        {t('admin.oidcAdminGroupClaim')}
                      </FieldLabel>
                      <Input
                        id="oidc-gclaim"
                        value={generalForm.oidcAdminGroupClaim}
                        onChange={(e) =>
                          setGeneralForm({
                            ...generalForm,
                            oidcAdminGroupClaim: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel htmlFor="oidc-gval">
                        {t('admin.oidcAdminGroupValue')}
                      </FieldLabel>
                      <Input
                        id="oidc-gval"
                        value={generalForm.oidcAdminGroupValue}
                        onChange={(e) =>
                          setGeneralForm({
                            ...generalForm,
                            oidcAdminGroupValue: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={saveGeneralMutation.isPending}
                    disabled={!settingsReady || saveGeneralMutation.isPending}
                  >
                    {t('app.save')}
                  </Button>
                </div>
              </form>
            ) : (
              <SettingsSkeleton />
            )}
          </TabsContent>

          <TabsContent
            value="maps"
            {...(deviceOnly && { role: undefined, tabIndex: undefined, 'aria-labelledby': undefined })}
          >
            {settingsQuery.isLoading ? (
              <SettingsSkeleton />
            ) : settingsQuery.isError ? (
              <Alert
                tone="danger"
                title={t('app.loadFailed')}
                description={errorMessage(settingsQuery.error)}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => settingsQuery.refetch()}
                  >
                    {t('app.retry')}
                  </Button>
                }
              />
            ) : mapsForm ? (
              <form onSubmit={handleSaveMaps} className="atlas-card p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <FieldLabel>{t('admin.basemap')}</FieldLabel>
                    <Select
                      value={basemap}
                      onValueChange={(v) => handleBasemapChange(v as BasemapPresetId)}
                      options={[
                        ...TILE_PRESETS.map((p) => ({ value: p.id, label: p.label })),
                        { value: 'custom', label: t('admin.basemapCustom') },
                        { value: 'google', label: 'Google Maps' },
                      ]}
                    />
                  </div>

                  {mapsForm.mapProvider === 'google' ? (
                    <>
                      <div>
                        <FieldLabel>{t('admin.googleMapType')}</FieldLabel>
                        <Select
                          value={mapsForm.googleMapType}
                          onValueChange={(v) =>
                            setMapsForm({ ...mapsForm, googleMapType: v as GoogleMapType })
                          }
                          options={[
                            { value: 'roadmap', label: t('admin.googleMapTypeRoadmap') },
                            { value: 'satellite', label: t('admin.googleMapTypeSatellite') },
                            { value: 'hybrid', label: t('admin.googleMapTypeHybrid') },
                            { value: 'terrain', label: t('admin.googleMapTypeTerrain') },
                          ]}
                        />
                      </div>
                      <div>
                        <FieldLabel
                          htmlFor="google-key"
                          hint={
                            mapsForm.clearGoogleApiKey
                              ? t('admin.secretWillBeCleared')
                              : settingsQuery.data?.googleApiKeyConfigured
                                ? t('admin.secretConfigured')
                                : t('admin.googleApiKeyRequired')
                          }
                        >
                          {t('admin.googleApiKey')}
                        </FieldLabel>
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <Input
                              id="google-key"
                              type="password"
                              autoComplete="off"
                              disabled={mapsForm.clearGoogleApiKey}
                              value={mapsForm.googleApiKey}
                              invalid={googleKeyError !== null}
                              errorMessage={googleKeyError ?? undefined}
                              onChange={(e) => {
                                setGoogleKeyError(null);
                                setMapsForm({
                                  ...mapsForm,
                                  googleApiKey: e.target.value,
                                  clearGoogleApiKey: false,
                                });
                              }}
                            />
                          </div>
                          {settingsQuery.data?.googleApiKeyConfigured && (
                            <Button
                              type="button"
                              size="sm"
                              variant={mapsForm.clearGoogleApiKey ? 'secondary' : 'ghost'}
                              className={
                                mapsForm.clearGoogleApiKey
                                  ? 'shrink-0'
                                  : 'shrink-0 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]'
                              }
                              onClick={() => {
                                setGoogleKeyError(null);
                                setMapsForm({
                                  ...mapsForm,
                                  googleApiKey: '',
                                  clearGoogleApiKey: !mapsForm.clearGoogleApiKey,
                                });
                              }}
                            >
                              {mapsForm.clearGoogleApiKey
                                ? t('admin.keepSecret')
                                : t('admin.clearSecret')}
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="sm:col-span-2 text-sm text-[var(--ink-muted)]">
                        {t('admin.googleHint')}
                      </p>
                      <div className="sm:col-span-2">
                        <Alert
                          tone="warning"
                          title={t('admin.googleComplianceTitle')}
                          description={t('admin.googleComplianceNotice')}
                        />
                      </div>
                    </>
                  ) : basemap === 'custom' ? (
                    <>
                      <div className="sm:col-span-2">
                        <FieldLabel htmlFor="osm-tile">
                          {t('admin.osmTileUrl')}
                        </FieldLabel>
                        <Input
                          id="osm-tile"
                          value={mapsForm.osmTileUrl}
                          onChange={(e) =>
                            setMapsForm({ ...mapsForm, osmTileUrl: e.target.value })
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel htmlFor="osm-attrib">
                          {t('admin.osmTileAttribution')}
                        </FieldLabel>
                        <Input
                          id="osm-attrib"
                          value={mapsForm.osmTileAttribution}
                          onChange={(e) =>
                            setMapsForm({
                              ...mapsForm,
                              osmTileAttribution: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel htmlFor="tile-max-zoom">{t('admin.tileMaxZoom')}</FieldLabel>
                        <Input
                          id="tile-max-zoom"
                          type="number"
                          min={1}
                          max={22}
                          className="tabular-nums sm:max-w-xs"
                          value={mapsForm.tileMaxZoom}
                          onChange={(e) =>
                            setMapsForm({
                              ...mapsForm,
                              tileMaxZoom: Number(e.target.value) || 19,
                            })
                          }
                        />
                      </div>
                    </>
                  ) : null}

                  <div>
                    <FieldLabel>{t('admin.routingProvider')}</FieldLabel>
                    <Select
                      value={mapsForm.routingProvider}
                      onValueChange={(v) => {
                        const nextProvider = v as RoutingProvider;
                        setMapsForm({
                          ...mapsForm,
                          routingProvider: nextProvider,
                          routingBaseUrl: resolveDefaultRoutingUrl(
                            nextProvider,
                            mapsForm.routingBaseUrl
                          ),
                        });
                      }}
                      options={[
                        { value: 'none', label: t('admin.routingProviderNone') },
                        { value: 'osrm', label: t('admin.routingProviderOsrm') },
                        { value: 'openrouteservice', label: 'OpenRouteService' },
                        { value: 'valhalla', label: 'Valhalla' },
                        ...(mapsForm.mapProvider === 'google'
                          ? [{ value: 'google', label: 'Google Maps' }]
                          : []),
                      ]}
                    />
                  </div>
                  {mapsForm.routingProvider === 'none' && (
                    <p className="sm:col-span-2 text-xs text-[var(--ink-muted)]">
                      {t('admin.routingNoneHint')}
                    </p>
                  )}
                  {mapsForm.routingProvider === 'osrm' && (
                    <div className="sm:col-span-2">
                      <Alert
                        tone="warning"
                        title={t('admin.osrmDemoTitle')}
                        description={t('admin.osrmDemoNotice')}
                      />
                    </div>
                  )}
                  {mapsForm.routingProvider !== 'google' &&
                    mapsForm.routingProvider !== 'none' && (
                    <>
                  <div>
                    <FieldLabel htmlFor="route-url">
                      {t('admin.routingBaseUrl')}
                    </FieldLabel>
                    <Input
                      id="route-url"
                      value={mapsForm.routingBaseUrl}
                      onChange={(e) =>
                        setMapsForm({
                          ...mapsForm,
                          routingBaseUrl: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel
                      htmlFor="route-key"
                      hint={
                        mapsForm.clearRoutingApiKey
                          ? t('admin.secretWillBeCleared')
                          : settingsQuery.data?.routingApiKeyConfigured
                            ? t('admin.secretConfigured')
                            : t('app.optional')
                      }
                    >
                      {t('admin.routingApiKey')}
                    </FieldLabel>
                    <div className="flex items-center gap-2">
                      <Input
                        id="route-key"
                        type="password"
                        disabled={mapsForm.clearRoutingApiKey}
                        value={mapsForm.routingApiKey}
                        onChange={(e) =>
                          setMapsForm({
                            ...mapsForm,
                            routingApiKey: e.target.value,
                            clearRoutingApiKey: false,
                          })
                        }
                      />
                      {settingsQuery.data?.routingApiKeyConfigured && (
                        <Button
                          type="button"
                          size="sm"
                          variant={mapsForm.clearRoutingApiKey ? 'secondary' : 'ghost'}
                          className={
                            mapsForm.clearRoutingApiKey
                              ? 'shrink-0'
                              : 'shrink-0 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]'
                          }
                          onClick={() =>
                            setMapsForm({
                              ...mapsForm,
                              routingApiKey: '',
                              clearRoutingApiKey: !mapsForm.clearRoutingApiKey,
                            })
                          }
                        >
                          {mapsForm.clearRoutingApiKey
                            ? t('admin.keepSecret')
                            : t('admin.clearSecret')}
                        </Button>
                      )}
                    </div>
                  </div>
                    </>
                  )}

                  {mapsForm.routingProvider !== 'google' && (
                    <>
                      <div>
                        <FieldLabel>{t('admin.transitRoutingProvider')}</FieldLabel>
                        <Select
                          value={mapsForm.transitRoutingProvider}
                          onValueChange={(v) => {
                            const next = v as TransitRoutingProvider;
                            setMapsForm({
                              ...mapsForm,
                              transitRoutingProvider: next,
                              transitRoutingBaseUrl:
                                next === 'motis' && !mapsForm.transitRoutingBaseUrl.trim()
                                  ? 'https://api.transitous.org'
                                  : mapsForm.transitRoutingBaseUrl,
                            });
                          }}
                          options={[
                            { value: 'none', label: t('admin.transitRoutingNone') },
                            { value: 'motis', label: t('admin.transitRoutingMotis') },
                          ]}
                        />
                      </div>
                      {mapsForm.transitRoutingProvider === 'motis' && (
                        <div>
                          <FieldLabel htmlFor="transit-route-url">
                            {t('admin.transitRoutingBaseUrl')}
                          </FieldLabel>
                          <Input
                            id="transit-route-url"
                            value={mapsForm.transitRoutingBaseUrl}
                            onChange={(e) =>
                              setMapsForm({
                                ...mapsForm,
                                transitRoutingBaseUrl: e.target.value,
                              })
                            }
                          />
                        </div>
                      )}
                    </>
                  )}

                  {(mapsForm.routingProvider !== 'none' ||
                    mapsForm.transitRoutingProvider === 'motis') && (
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={bulkRecalcMutation.isPending}
                        onClick={() => bulkRecalcMutation.mutate(true)}
                      >
                        {t('admin.retryFallbackRoutes')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        loading={bulkRecalcMutation.isPending}
                        onClick={() => bulkRecalcMutation.mutate(false)}
                      >
                        {t('admin.recalculateAllRoutes')}
                      </Button>
                    </div>
                  )}

                  <div>
                    <FieldLabel>{t('admin.geocodingProvider')}</FieldLabel>
                    <Select
                      value={mapsForm.geocodingProvider}
                      onValueChange={(v) => {
                        const nextProvider = v as GeocodingProvider;
                        const prevUrl = mapsForm.geocodingBaseUrl.trim();
                        const nextBaseUrl =
                          nextProvider === 'nominatim' &&
                          (!prevUrl || prevUrl === 'https://photon.komoot.io')
                            ? 'https://nominatim.openstreetmap.org'
                            : nextProvider === 'photon' &&
                                (!prevUrl || prevUrl === 'https://nominatim.openstreetmap.org')
                              ? 'https://photon.komoot.io'
                              : mapsForm.geocodingBaseUrl;
                        setMapsForm({
                          ...mapsForm,
                          geocodingProvider: nextProvider,
                          geocodingBaseUrl: nextBaseUrl,
                        });
                      }}
                      options={[
                        { value: 'photon', label: 'Photon' },
                        { value: 'nominatim', label: 'Nominatim' },
                        ...(mapsForm.mapProvider === 'google'
                          ? [{ value: 'google', label: 'Google Maps' }]
                          : []),
                      ]}
                    />
                  </div>
                  {mapsForm.geocodingProvider !== 'google' && (
                  <div>
                    <FieldLabel htmlFor="geo-url">
                      {t('admin.geocodingBaseUrl')}
                    </FieldLabel>
                    <Input
                      id="geo-url"
                      value={mapsForm.geocodingBaseUrl}
                      onChange={(e) =>
                        setMapsForm({
                          ...mapsForm,
                          geocodingBaseUrl: e.target.value,
                        })
                      }
                    />
                  </div>
                  )}
                  {mapsForm.geocodingProvider === 'nominatim' && (
                    <div className="sm:col-span-2">
                      <Alert
                        tone="info"
                        title={t('admin.nominatimPolicyTitle')}
                        description={t('admin.nominatimPolicyNotice')}
                      />
                    </div>
                  )}

                  {!deviceOnly && (
                    <>
                      <div className="sm:col-span-2">
                        <FieldLabel htmlFor="max-upload">
                          {t('admin.maxUploadMb')}
                        </FieldLabel>
                        <Input
                          id="max-upload"
                          type="number"
                          min={1}
                          max={200}
                          className="tabular-nums sm:max-w-xs"
                          value={mapsForm.maxUploadMb}
                          onChange={(e) =>
                            setMapsForm({
                              ...mapsForm,
                              maxUploadMb: Number(e.target.value) || 20,
                            })
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>{t('admin.defaultUnits')}</FieldLabel>
                        <Select
                          value={mapsForm.defaultUnits}
                          onValueChange={(v) =>
                            setMapsForm({
                              ...mapsForm,
                              defaultUnits: v as DistanceUnit,
                            })
                          }
                          options={[
                            { value: 'km', label: t('admin.unitsKm') },
                            { value: 'mi', label: t('admin.unitsMi') },
                          ]}
                        />
                      </div>
                      <div>
                        <FieldLabel>{t('admin.defaultTemperatureUnit')}</FieldLabel>
                        <Select
                          value={mapsForm.defaultTemperatureUnit}
                          onValueChange={(v) =>
                            setMapsForm({
                              ...mapsForm,
                              defaultTemperatureUnit: v as TemperatureUnit,
                            })
                          }
                          options={[
                            { value: 'c', label: t('weather.unitCelsius') },
                            { value: 'f', label: t('weather.unitFahrenheit') },
                          ]}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3.5">
                  <SectionLabel>{t('admin.weatherSection')}</SectionLabel>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <FieldLabel>{t('admin.weatherProvider')}</FieldLabel>
                      <Select
                        value={mapsForm.weatherProvider}
                        onValueChange={(v) =>
                          setMapsForm({
                            ...mapsForm,
                            weatherProvider: v as WeatherProvider,
                          })
                        }
                        options={[
                          {
                            value: 'open-meteo',
                            label: t('admin.weatherProviderOpenMeteo'),
                          },
                          {
                            value: 'openweathermap',
                            label: t('admin.weatherProviderOpenWeatherMap'),
                          },
                          {
                            value: 'weatherapi',
                            label: t('admin.weatherProviderWeatherApi'),
                          },
                          {
                            value: 'disabled',
                            label: t('admin.weatherProviderDisabled'),
                          },
                        ]}
                      />
                    </div>

                    {mapsForm.weatherProvider !== 'disabled' && (
                      <div>
                        <FieldLabel
                          htmlFor="weather-url"
                          hint={t('app.optional')}
                        >
                          {t('admin.weatherBaseUrl')}
                        </FieldLabel>
                        <Input
                          id="weather-url"
                          type="url"
                          value={mapsForm.weatherBaseUrl}
                          placeholder={
                            WEATHER_BASE_URL_PLACEHOLDERS[mapsForm.weatherProvider]
                          }
                          onChange={(e) =>
                            setMapsForm({
                              ...mapsForm,
                              weatherBaseUrl: e.target.value,
                            })
                          }
                        />
                      </div>
                    )}

                    {(mapsForm.weatherProvider === 'openweathermap' ||
                      mapsForm.weatherProvider === 'weatherapi') && (
                      <div className="sm:col-span-2">
                        <FieldLabel
                          htmlFor="weather-key"
                          hint={
                            mapsForm.clearWeatherApiKey
                              ? t('admin.secretWillBeCleared')
                              : settingsQuery.data?.weatherApiKeyConfigured
                                ? t('admin.secretConfigured')
                                : t('app.optional')
                          }
                        >
                          {t('admin.weatherApiKey')}
                        </FieldLabel>
                        <div className="flex items-center gap-2">
                          <Input
                            id="weather-key"
                            type="password"
                            disabled={mapsForm.clearWeatherApiKey}
                            value={mapsForm.weatherApiKey}
                            onChange={(e) =>
                              setMapsForm({
                                ...mapsForm,
                                weatherApiKey: e.target.value,
                                clearWeatherApiKey: false,
                              })
                            }
                          />
                          {settingsQuery.data?.weatherApiKeyConfigured && (
                            <Button
                              type="button"
                              size="sm"
                              variant={mapsForm.clearWeatherApiKey ? 'secondary' : 'ghost'}
                              className={
                                mapsForm.clearWeatherApiKey
                                  ? 'shrink-0'
                                  : 'shrink-0 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]'
                              }
                              onClick={() =>
                                setMapsForm({
                                  ...mapsForm,
                                  weatherApiKey: '',
                                  clearWeatherApiKey: !mapsForm.clearWeatherApiKey,
                                })
                              }
                            >
                              {mapsForm.clearWeatherApiKey
                                ? t('admin.keepSecret')
                                : t('admin.clearSecret')}
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={saveMapsMutation.isPending}
                    disabled={!settingsReady || saveMapsMutation.isPending}
                  >
                    {t('app.save')}
                  </Button>
                </div>
              </form>
            ) : (
              <SettingsSkeleton />
            )}
          </TabsContent>

          <TabsContent value="users">
            <div className="atlas-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{t('admin.usersTitle')}</h2>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setCreateUserOpen(true)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {t('admin.addUser')}
                </Button>
              </div>

              {resetResult && (
                <InsetPanel className="space-y-2.5 bg-[var(--route-primary-soft)] border-transparent">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--route-ink)] leading-snug">
                      {resetResult.email} -{' '}
                      {t('admin.resetLinkReady', {
                        expiresAt: formatExpiry(resetResult.data.expiresAt, true),
                      })}
                    </div>
                    <IconButton
                      variant="ghost"
                      aria-label={t('app.close')}
                      className="h-7 w-7 sm:h-7 sm:w-7 -mt-1 -me-1 text-[var(--route-ink)] shrink-0"
                      onClick={() => setResetResult(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                  <CopyField
                    value={fullResetUrl}
                    ariaLabel={t('admin.generateResetLink')}
                  />
                </InsetPanel>
              )}

              {usersQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : usersQuery.isError ? (
                <Alert
                  tone="danger"
                  title={t('app.loadFailed')}
                  description={errorMessage(usersQuery.error)}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => usersQuery.refetch()}
                    >
                      {t('app.retry')}
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto -mx-5 px-5">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-start text-xs font-semibold text-[var(--ink-muted)]">
                          <th className="py-2.5 pe-3 text-start font-semibold">
                            {t('auth.displayName')}
                          </th>
                          <th className="py-2.5 px-3 text-start font-semibold">
                            {t('auth.email')}
                          </th>
                          <th className="py-2.5 px-3 text-start font-semibold">
                            {t('admin.role')}
                          </th>
                          <th className="py-2.5 px-3 text-start font-semibold">
                            {t('admin.status')}
                          </th>
                          <th className="py-2.5 ps-3 text-end font-semibold w-12">
                            <span className="sr-only">{t('app.edit')}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {usersQuery.data?.map((u) => (
                          <tr
                            key={u.id}
                            className="hover:bg-[var(--surface-hover)] transition-colors"
                          >
                            <td className="py-2.5 pe-3 font-semibold text-[var(--ink-primary)] max-w-[200px] truncate">
                              {u.displayName}
                            </td>
                            <td className="py-2.5 px-3 text-[var(--ink-secondary)] max-w-[240px] truncate">
                              {u.email}
                            </td>
                            <td className="py-2.5 px-3">
                              <Badge tone={u.role === 'Admin' ? 'primary' : 'neutral'}>
                                {roleLabel(u.role)}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3">
                              <Badge tone={u.isActive ? 'primary' : 'danger'}>
                                {u.isActive ? t('admin.active') : t('admin.disabled')}
                              </Badge>
                            </td>
                            <td className="py-2.5 ps-3 text-end">
                              {renderUserMenu(u)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden space-y-2.5">
                    {usersQuery.data?.map((u) => (
                      <div
                        key={u.id}
                        className="p-3 rounded-[var(--radius-control)] bg-[var(--surface-inset)] flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                            {u.displayName}
                          </div>
                          <div className="text-xs text-[var(--ink-muted)] truncate">
                            {u.email}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Badge tone={u.role === 'Admin' ? 'primary' : 'neutral'}>
                              {roleLabel(u.role)}
                            </Badge>
                            <Badge tone={u.isActive ? 'primary' : 'danger'}>
                              {u.isActive ? t('admin.active') : t('admin.disabled')}
                            </Badge>
                          </div>
                        </div>
                        <div className="shrink-0">{renderUserMenu(u)}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </TabsContent>

          <TabsContent value="backup">
            <div className="atlas-card p-5 space-y-3.5">
              <h2 className="text-sm font-semibold">{t('admin.backupTitle')}</h2>
              <p className="text-sm text-[var(--ink-muted)]">
                {t('admin.backupDescription')}
              </p>
              <div>
                <a
                  href={api.admin.backupUrl()}
                  download
                  className={buttonClass('primary', 'md')}
                >
                  <Download className="h-4 w-4" />
                  {t('admin.downloadBackup')}
                </a>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <Dialog
          open={createUserOpen}
          onOpenChange={setCreateUserOpen}
          title={t('admin.addUser')}
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                disabled={createUserMutation.isPending}
                onClick={() => setCreateUserOpen(false)}
              >
                {t('app.cancel')}
              </Button>
              <Button
                type="submit"
                form="admin-create-user-form"
                variant="primary"
                loading={createUserMutation.isPending}
              >
                {t('app.create')}
              </Button>
            </>
          }
        >
          <form
            id="admin-create-user-form"
            onSubmit={(e) => {
              e.preventDefault();
              createUserMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div>
              <FieldLabel htmlFor="admin-new-name">
                {t('auth.displayName')}
              </FieldLabel>
              <Input
                id="admin-new-name"
                required
                autoFocus
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="admin-new-email">{t('auth.email')}</FieldLabel>
              <Input
                id="admin-new-email"
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="admin-new-pass">{t('auth.password')}</FieldLabel>
              <Input
                id="admin-new-pass"
                type="password"
                required
                minLength={8}
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>{t('admin.role')}</FieldLabel>
              <Select
                value={newUserRole}
                onValueChange={(v) => setNewUserRole(v as UserRole)}
                options={roleOptions}
              />
            </div>
          </form>
        </Dialog>

        <Dialog
          open={Boolean(editingUser)}
          onOpenChange={(open) => {
            if (!open) setEditingUser(null);
          }}
          title={t('admin.editUser')}
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                disabled={updateUserMutation.isPending}
                onClick={() => setEditingUser(null)}
              >
                {t('app.cancel')}
              </Button>
              <Button
                type="submit"
                form="admin-edit-user-form"
                variant="primary"
                loading={updateUserMutation.isPending}
              >
                {t('app.save')}
              </Button>
            </>
          }
        >
          {editingUser && (
            <form
              id="admin-edit-user-form"
              onSubmit={handleSubmitEditUser}
              className="space-y-3.5"
            >
              <div>
                <FieldLabel htmlFor="admin-edit-name">
                  {t('auth.displayName')}
                </FieldLabel>
                <Input
                  id="admin-edit-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="admin-edit-email">
                  {t('auth.email')}
                </FieldLabel>
                <Input
                  id="admin-edit-email"
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>{t('admin.role')}</FieldLabel>
                  <Select
                    value={editRole}
                    disabled={currentUser?.id === editingUser.id}
                    onValueChange={(v) => setEditRole(v as UserRole)}
                    options={roleOptions}
                  />
                </div>
                <div>
                  <FieldLabel>{t('admin.status')}</FieldLabel>
                  <Select
                    value={editActive ? 'active' : 'disabled'}
                    disabled={currentUser?.id === editingUser.id}
                    onValueChange={(v) => setEditActive(v === 'active')}
                    options={[
                      { value: 'active', label: t('admin.active') },
                      { value: 'disabled', label: t('admin.disabled') },
                    ]}
                  />
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="admin-edit-pass" hint={t('app.optional')}>
                  {t('admin.setNewPassword')}
                </FieldLabel>
                <Input
                  id="admin-edit-pass"
                  type="password"
                  minLength={8}
                  placeholder={t('admin.leaveBlankPassword')}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </div>
            </form>
          )}
        </Dialog>

        <ConfirmDialog
          open={Boolean(confirmDisableTarget)}
          onOpenChange={(open) => {
            if (!open) setConfirmDisableTarget(null);
          }}
          title={t('admin.disabled')}
          description={t('admin.confirmDisable', {
            name: confirmDisableTarget?.user.displayName ?? '',
          })}
          confirmLabel={t('app.confirm')}
          cancelLabel={t('app.cancel')}
          tone="danger"
          loading={updateUserMutation.isPending}
          onConfirm={() => {
            if (confirmDisableTarget) {
              updateUserMutation.mutate(confirmDisableTarget.payload);
            }
          }}
        />

        <ConfirmDialog
          open={Boolean(confirmResetUser)}
          onOpenChange={(open) => {
            if (!open) setConfirmResetUser(null);
          }}
          title={t('admin.generateResetLink')}
          description={t('admin.confirmResetLink', {
            name: confirmResetUser?.displayName ?? '',
          })}
          confirmLabel={t('app.confirm')}
          cancelLabel={t('app.cancel')}
          tone="primary"
          loading={resetLinkMutation.isPending}
          onConfirm={() => {
            if (confirmResetUser) {
              resetLinkMutation.mutate(confirmResetUser);
            }
          }}
        />

        <ConfirmDialog
          open={Boolean(deletingUser)}
          onOpenChange={(open) => {
            if (!open) setDeletingUser(null);
          }}
          title={t('admin.deleteUser')}
          description={t('admin.deleteUserConfirm', {
            name: deletingUser?.displayName ?? '',
            email: deletingUser?.email ?? '',
          })}
          confirmLabel={t('app.delete')}
          cancelLabel={t('app.cancel')}
          tone="danger"
          loading={deleteUserMutation.isPending}
          onConfirm={() => {
            if (deletingUser) {
              deleteUserMutation.mutate(deletingUser.id);
            }
          }}
        />
      </main>
    </div>
  );
}
