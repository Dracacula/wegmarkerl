import React, { Suspense, lazy } from 'react';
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
import { APP_PAGES_PATH, isAndroidApp } from '@/lib/androidApp';
import { BackLayersProvider } from '@/lib/backLayers';
import { queryClient } from '@/lib/queryClient';
import { journalPath } from '@/lib/routes';
import { safeReturnUrl } from '@/lib/safeUrl';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { RouteCatchUp } from '@/components/androidApp/RouteCatchUp';
import { SystemBarColor } from '@/components/androidApp/SystemBarColor';
import { AppBanners } from '@/components/layout/AppBanners';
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
const AndroidAppPages = lazy(() => import('@/pages/androidApp/AndroidAppPages'));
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
      <Route
        path={`${APP_PAGES_PATH}/*`}
        element={
          <Suspense fallback={<AppLoading />}>
            <AndroidAppPages />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Android's Back has to close what is open on every page, or it would leave the app from an open menu. */
function BackButton({ children }: { children: React.ReactNode }) {
  return isAndroidApp() ? <BackLayersProvider>{children}</BackLayersProvider> : children;
}

// `useBlocker` (unsaved-work guard) needs a data router. Keep ErrorBoundary inside the route: the router's own
// boundary would otherwise catch render and lazy-chunk errors.
export const appRouteObjects: RouteObject[] = [
  {
    path: '*',
    element: (
      <>
        <SystemBarColor />
        <ErrorBoundary>
          <BackButton>
            <AppRoutes />
          </BackButton>
        </ErrorBoundary>
      </>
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
              <AppBanners />
              <RouteCatchUp />
            </ErrorBoundary>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
