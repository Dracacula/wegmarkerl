import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { JournalBook, type BookHeaderChrome } from '@/components/book';

/** The reader's one book (`/journal` and `/journal/:tripId`). The book's own controls sit in the app header. */
export function JournalPage() {
  const navigate = useNavigate();
  const { tripId } = useParams<{ tripId?: string }>();

  const handleNavigateToAtlas = useCallback(
    (countryCode?: string) => {
      navigate(countryCode ? `/atlas?focus=${encodeURIComponent(countryCode)}` : '/atlas');
    },
    [navigate]
  );

  const renderHeader = useCallback(
    (chrome: BookHeaderChrome) => (
      <AppHeader
        className="relative"
        leading={
          <span className={chrome.design ? 'contents max-lg:hidden' : 'contents'}>
            <BrandMark to="/" compactOnMobile />
          </span>
        }
        hideAtlasNav={chrome.design}
        center={chrome.center}
        alwaysShowCenter
        trailing={
          <>
            {chrome.actions}
            <SettingsMenu showLogout />
          </>
        }
      />
    ),
    []
  );

  return (
    <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
      <JournalBook initialTripId={tripId} onNavigateToAtlas={handleNavigateToAtlas} renderHeader={renderHeader} />
    </div>
  );
}

export default JournalPage;
