import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { JournalBook } from '@/components/book';

/** The reader's one book (`/journal` and `/journal/:tripId`), under the shared top navigation. */
export function JournalPage() {
  const navigate = useNavigate();
  const { tripId } = useParams<{ tripId?: string }>();

  const handleNavigateToAtlas = useCallback(
    (countryCode?: string) => {
      navigate(countryCode ? `/atlas?focus=${encodeURIComponent(countryCode)}` : '/atlas');
    },
    [navigate]
  );

  return (
    <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
      <AppHeader
        leading={<BrandMark to="/" compactOnMobile />}
        alwaysShowCenter
        trailing={<SettingsMenu showLogout />}
      />
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col">
        <JournalBook initialTripId={tripId} onNavigateToAtlas={handleNavigateToAtlas} />
      </main>
    </div>
  );
}

export default JournalPage;
