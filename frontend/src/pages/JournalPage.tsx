import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { BOOK_APP_CHROME } from '@/components/layout/bookAppChrome';
import { JournalBook, type BookHeaderChrome } from '@/components/book';
import { BackLayersProvider } from '@/lib/backLayers';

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
      <BackLayersProvider>
        <JournalBook initialTripId={tripId} onNavigateToAtlas={handleNavigateToAtlas} renderHeader={renderHeader} app={BOOK_APP_CHROME} />
      </BackLayersProvider>
    </div>
  );
}

export default JournalPage;
