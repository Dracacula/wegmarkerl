import React, { Suspense, lazy, useSyncExternalStore } from 'react';
import {
  createBrowserRouter,
  type RouteObject,
  Navigate,
  Route,
  RouterProvider,
  Routes,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RefreshCw, X } from 'lucide-react';
import { queryClient } from '@/lib/queryClient';
import { journalPath } from '@/lib/routes';
import { safeReturnUrl } from '@/lib/safeUrl';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  getPwaUpdateSnapshot,
  subscribeToPwaUpdate,
} from '@/lib/pwaUpdate';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { Button, ToastProvider } from '@/components/ui';
import { AuthProvider, useAuth } from '@/app/AuthContext';
import { AuthPage } from '@/pages/AuthPage';
import { InviteAcceptPage } from '@/pages/InviteAcceptPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { TripsDashboard } from '@/pages/TripsDashboard';
import { ErrorBoundary } from './ErrorBoundary';

const AtlasPage = lazy(() => import('@/pages/AtlasPage'));
const JournalPage = lazy(() => import('@/pages/JournalPage'));
const TripWorkspace = lazy(() => import('@/pages/TripWorkspace').then((m) => ({ default: m.TripWorkspace })));
const SharedTripViewer = lazy(() => import('@/pages/SharedTripViewer').then((m) => ({ default: m.SharedTripViewer })));
const AdminSettingsPage = lazy(() => import('@/pages/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })));

function AppLoading({ labelKey = 'app.loading' }: { labelKey?: string }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-[100dvh] flex items-center justify-center text-sm text-[var(--ink-muted)] bg-[var(--canvas)]">
      {t(labelKey)}
    </div>
  );
}

/** The sign-in check empties the query cache without a session, which would strand a request the page has already sent. */
function AfterSignInCheck({ children }: { children: React.ReactNode }) {
  const { loading } = useAuth();
  return loading ? <AppLoading /> : children;
}

function RequireAuth({
  children,
  requireAdmin = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <AppLoading />;

  if (!user) {
    return (
      <Navigate
        to={`/login?returnUrl=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }

  if (requireAdmin && user.role !== 'Admin') {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--canvas)] text-[var(--ink-primary)]">
      {children}
    </div>
  );
}

function LoginRoute() {
  const { user, loading } = useAuth();
  const [searchParams] = useSearchParams();
  const returnUrl = safeReturnUrl(searchParams.get('returnUrl'));

  if (!loading && user) {
    return <Navigate to={returnUrl} replace />;
  }

  return <AuthPage />;
}

function LegacyInviteRedirect() {
  const { token } = useParams<{ token: string }>();
  return (
    <Navigate
      to={token ? `/invite/${encodeURIComponent(token)}` : '/'}
      replace
    />
  );
}

function LegacyJournalRedirect() {
  const { tripId } = useParams<{ tripId?: string }>();
  return (
    <Navigate to={journalPath(tripId)} replace />
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/s/:token" element={<AfterSignInCheck><Suspense fallback={<AppLoading />}><SharedTripViewer /></Suspense></AfterSignInCheck>} />

      <Route path="/login" element={<LoginRoute />} />
      <Route path="/invite/:token" element={<InviteAcceptPage />} />
      <Route path="/invites/:token" element={<LegacyInviteRedirect />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />

      <Route
        path="/"
        element={
          <RequireAuth>
            <TripsDashboard />
          </RequireAuth>
        }
      />
      <Route
        path="/trips/:tripId"
        element={
          <RequireAuth>
            <Suspense fallback={<AppLoading />}>
              <TripWorkspace />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route
        path="/atlas"
        element={
          <RequireAuth>
            <Suspense fallback={<AppLoading labelKey="atlas.loading" />}>
              <AtlasPage />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route
        path="/journal"
        element={
          <RequireAuth>
            <Suspense fallback={<AppLoading labelKey="atlas.loading" />}>
              <JournalPage />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route
        path="/journal/:tripId"
        element={
          <RequireAuth>
            <Suspense fallback={<AppLoading labelKey="atlas.loading" />}>
              <JournalPage />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route path="/atlas/journal" element={<Navigate to="/journal" replace />} />
      <Route path="/atlas/journal/:tripId" element={<LegacyJournalRedirect />} />
      <Route
        path="/admin"
        element={
          <RequireAuth requireAdmin>
            <Suspense fallback={<AppLoading />}>
              <AdminSettingsPage />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function PwaUpdateBanner() {
  const { t } = useTranslation();
  const { needRefresh } = useSyncExternalStore(
    subscribeToPwaUpdate,
    getPwaUpdateSnapshot,
    getPwaUpdateSnapshot
  );

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{ bottom: 'calc(var(--chrome-bottom, 0px) + 12px + var(--safe-bottom))' }}
      className="fixed inset-x-3 sm:inset-x-auto sm:start-4 z-[95] w-auto sm:w-full max-w-[380px] mx-auto sm:mx-0 atlas-popover px-3.5 py-2.5 flex items-center gap-3 text-sm"
    >
      <RefreshCw className="h-4 w-4 text-[var(--route-ink)] shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-[var(--ink-primary)] leading-snug">
          {t('app.updateAvailable')}
        </div>
        <div className="text-xs text-[var(--ink-muted)] mt-0.5">
          {t('app.updateDescription')}
        </div>
      </div>
      <Button
        size="sm"
        variant="primary"
        className="shrink-0 coarse:h-11"
        onClick={() => void applyPwaUpdate()}
      >
        {t('app.reload')}
      </Button>
      <button
        type="button"
        onClick={dismissPwaUpdate}
        aria-label={t('app.close')}
        className="h-9 w-9 sm:h-8 sm:w-8 coarse:h-11 coarse:w-11 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] atlas-interactive cursor-pointer shrink-0"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// `useBlocker` (unsaved-work guard) needs a data router. Keep ErrorBoundary inside the route: the router's own
// boundary would otherwise catch render and lazy-chunk errors.
export const appRouteObjects: RouteObject[] = [
  {
    path: '*',
    element: (
      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>
    ),
  },
];
const router = createBrowserRouter(appRouteObjects);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <ErrorBoundary>
              <RouterProvider router={router} />
              <PwaUpdateBanner />
            </ErrorBoundary>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
