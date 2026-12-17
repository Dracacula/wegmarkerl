import React, { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { getAppLocale } from '@/i18n';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/ThemeProvider';
import { loadCountriesData } from '@/components/atlas/countriesData';
import {
  autoArrangePageElements,
  buildRichKeepsakeChapterDocument,
  Journal,
} from '@/components/journal';

/**
 * Top-level Travel Journal Studio page (`/journal` and `/journal/:tripId`).
 * Cleanly decoupled from the Scratch Atlas page while sharing the top navigation shell.
 */
export function JournalPage() {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { tripId } = useParams<{ tripId?: string }>();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const locale = i18n.language || getAppLocale();

  const [headerControls, setHeaderControls] = useState<React.ReactNode>(null);

  const countriesQuery = useQuery({
    queryKey: ['atlas', 'countries'],
    queryFn: loadCountriesData,
    staleTime: Infinity,
  });

  const handleNavigateToAtlas = useCallback(
    (countryCode?: string) => {
      if (countryCode) {
        navigate(`/atlas?focus=${encodeURIComponent(countryCode)}`);
      } else {
        navigate('/atlas');
      }
    },
    [navigate]
  );

  return (
    <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
      <AppHeader
        leading={<BrandMark to="/" compactOnMobile />}
        alwaysShowCenter
        center={headerControls}
        trailing={<SettingsMenu showLogout />}
      />

      <main
        className="flex-1 min-h-0 overflow-hidden bg-[var(--canvas)] flex flex-col"
        style={{ backgroundImage: 'var(--contour-pattern)' }}
      >
        <Journal
          dataset={countriesQuery.data ?? null}
          isDark={isDark}
          locale={locale}
          initialTripId={tripId ?? null}
          onNavigateToAtlas={handleNavigateToAtlas}
          onHeaderControlsChange={setHeaderControls}
          autoArrangeElements={autoArrangePageElements}
          buildRichKeepsakeDoc={buildRichKeepsakeChapterDocument}
        />
      </main>
    </div>
  );
}

export default JournalPage;
