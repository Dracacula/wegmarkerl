import { useSyncExternalStore } from 'react';
import { useOptionalAuth } from '@/app/AuthContext';
import { CopyOfferBanner } from '@/components/androidApp/CopyOfferBanner';
import { UpdateBanner } from '@/components/androidApp/UpdateBanner';
import { useUpdateDismissed } from '@/components/androidApp/updateDismissal';
import { updateViewFor } from '@/components/androidApp/updateViews';
import { keepsTripsOnPhone, useAppState } from '@/lib/androidApp';
import { getPwaUpdateSnapshot, subscribeToPwaUpdate } from '@/lib/pwaUpdate';
import { ReloadBanner } from './ReloadBanner';

export function AppBanners() {
  const { needRefresh } = useSyncExternalStore(subscribeToPwaUpdate, getPwaUpdateSnapshot, getPwaUpdateSnapshot);
  const app = useAppState();
  const dismissed = useUpdateDismissed();
  const signedIn = Boolean(useOptionalAuth()?.user);

  if (needRefresh) return <ReloadBanner />;
  if (!app) return null;

  const view = updateViewFor(app.update.step);
  if (view && !(view.dismissible && dismissed)) return <UpdateBanner update={app.update} />;
  if (app.offerCopy && signedIn && !keepsTripsOnPhone()) return <CopyOfferBanner trips={app.phoneTrips} />;
  return null;
}
