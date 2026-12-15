import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { invalidateAtlas } from '@/lib/atlasCache';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { api, ApiError } from '@/lib/api';
import {
  Alert,
  Badge,
  Button,
  buttonClass,
  Skeleton,
} from '@/components/ui';

export function InviteAcceptPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const { user, loading, setAtlasWaiting } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: ['invite-preview', token],
    enabled: Boolean(token),
    queryFn: () => api.members.getInvite(token!),
    retry: false,
  });

  const handleAccept = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const { tripId } = await api.members.acceptInvite(token);
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      await queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      await invalidateAtlas(queryClient, setAtlasWaiting);
      navigate(`/trips/${tripId}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('app.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  if (loading || previewQuery.isLoading) {
    return (
      <AuthLayout brandTo="/" showLogout={Boolean(user)}>
        <div className="space-y-4 flex flex-col items-center">
          <Skeleton className="h-12 w-12 rounded-full" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthLayout>
    );
  }

  if (previewQuery.isError || !previewQuery.data) {
    return (
      <AuthLayout brandTo="/" showLogout={Boolean(user)}>
        <div className="space-y-5">
          <Alert
            tone="danger"
            title={t('auth.inviteTitle')}
            description={t('sharing.inviteInvalid')}
          />
          <Link
            to={user ? '/' : '/login'}
            className={buttonClass('secondary', 'lg', 'w-full')}
          >
            {user ? t('app.backToTrips') : t('auth.signIn')}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const invite = previewQuery.data;
  const roleLabel =
    invite.role === 'Editor' ? t('trips.roleEditor') : t('trips.roleViewer');
  const encodedReturn = encodeURIComponent(`/invite/${token ?? ''}`);

  return (
    <AuthLayout brandTo="/" showLogout={Boolean(user)}>
      <div className="text-center space-y-5">
        <div className="h-12 w-12 mx-auto rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
          <UserPlus className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {t('auth.inviteTitle')}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
            {invite.tripTitle}
          </h1>
          <div className="flex justify-center pt-0.5">
            <Badge tone="primary">{roleLabel}</Badge>
          </div>
          <p className="text-sm text-[var(--ink-muted)] pt-1">
            {user ? t('auth.inviteDescription') : t('auth.inviteSignInPrompt')}
          </p>
        </div>

        {error && <Alert tone="danger" title={error} className="text-start" />}

        {user ? (
          <Button
            variant="primary"
            size="lg"
            loading={busy}
            className="w-full justify-center"
            onClick={handleAccept}
          >
            {t('auth.acceptInvite')}
          </Button>
        ) : (
          <div className="space-y-2.5">
            <Link
              to={`/login?returnUrl=${encodedReturn}`}
              className={buttonClass('primary', 'lg', 'w-full')}
            >
              {t('auth.signIn')}
            </Link>
            <Link
              to={`/login?mode=register&returnUrl=${encodedReturn}`}
              className={buttonClass('secondary', 'lg', 'w-full')}
            >
              {t('auth.createAccount')}
            </Link>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
