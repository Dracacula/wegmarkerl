import React, { useEffect } from 'react';
import { Link, useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Compass, Globe2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';

import { LAST_NON_ATLAS_PATH_KEY } from '@/lib/sessionKeys';

export { LAST_NON_ATLAS_PATH_KEY };

function isAtlasOrJournalPath(pathname: string): boolean {
  return (
    pathname === '/atlas' ||
    pathname.startsWith('/atlas/') ||
    pathname === '/journal' ||
    pathname.startsWith('/journal/')
  );
}

function saveLastNonAtlasPath(path: string): void {
  try {
    window.sessionStorage.setItem(LAST_NON_ATLAS_PATH_KEY, path);
  } catch {
    // Ignore storage access failures.
  }
}

function getLastNonAtlasPath(): string {
  try {
    const stored = window.sessionStorage.getItem(LAST_NON_ATLAS_PATH_KEY);
    if (
      stored &&
      stored.startsWith('/') &&
      !stored.startsWith('//') &&
      !isAtlasOrJournalPath(stored.split(/[?#]/)[0])
    ) {
      return stored;
    }
  } catch {
    // Ignore storage access failures.
  }
  return '/';
}

export function BrandMark({
  to,
  compactOnMobile = false,
  markOnly = false,
}: {
  to?: string;
  compactOnMobile?: boolean;
  /** Just the mark, as a 44 px touch target around a 32 px square, for the phone bar. */
  markOnly?: boolean;
}) {
  const { t } = useTranslation();
  const content = (
    <>
      <span className={`${markOnly ? 'size-8' : 'h-7 w-7'} rounded-[var(--radius-control)] bg-[var(--route-primary)] text-[var(--ink-inverse)] inline-flex items-center justify-center shrink-0`}>
        <Compass className="h-4 w-4" />
      </span>
      {!markOnly && <span
        className={`font-semibold text-sm tracking-tight text-[var(--ink-primary)] truncate ${
          compactOnMobile ? 'hidden sm:inline' : ''
        }`}
      >
        {t('app.name')}
      </span>}
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        data-testid={markOnly ? 'app-logo' : undefined}
        aria-label={markOnly ? t('app.name') : undefined}
        className={`inline-flex items-center gap-2 min-w-0 ${markOnly ? "relative before:absolute before:-inset-1.5 before:content-['']" : ''}`}
      >
        {content}
      </Link>
    );
  }
  return <div className="inline-flex items-center gap-2 min-w-0">{content}</div>;
}

function AtlasHeaderNav({ waitingCount }: { waitingCount: number }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const isAtlasActive = location.pathname === '/atlas' || location.pathname === '/atlas/';
  const isJournalActive =
    location.pathname === '/journal' ||
    location.pathname.startsWith('/journal/') ||
    location.pathname.startsWith('/atlas/journal');
  const hasWaiting = waitingCount > 0;

  useEffect(() => {
    if (!isAtlasOrJournalPath(location.pathname)) {
      saveLastNonAtlasPath(`${location.pathname}${location.search}`);
    }
  }, [location.pathname, location.search]);

  const atlasAccessibleLabel = hasWaiting
    ? t('nav.atlasWaiting', { count: waitingCount })
    : t('nav.atlas');
  const atlasTitle = isAtlasActive ? t('nav.closeAtlas') : atlasAccessibleLabel;

  const journalAccessibleLabel = t('nav.journal');
  const journalTitle = isJournalActive ? t('nav.closeJournal') : journalAccessibleLabel;

  const handleToggleAtlas = () => {
    if (isAtlasActive) {
      navigate(getLastNonAtlasPath());
      return;
    }
    if (!isAtlasOrJournalPath(location.pathname)) {
      saveLastNonAtlasPath(`${location.pathname}${location.search}`);
    }
    navigate('/atlas');
  };

  const handleToggleJournal = () => {
    if (isJournalActive) {
      navigate(getLastNonAtlasPath());
      return;
    }
    if (!isAtlasOrJournalPath(location.pathname)) {
      saveLastNonAtlasPath(`${location.pathname}${location.search}`);
    }
    const tripMatch = /^\/trips\/([^/?#]+)/.exec(location.pathname);
    if (tripMatch && tripMatch[1]) {
      navigate(`/journal/${encodeURIComponent(tripMatch[1])}`);
      return;
    }
    navigate('/journal');
  };

  const baseBtnClass =
    'relative inline-flex items-center justify-center h-9 sm:h-8 coarse:h-10 px-2 sm:px-2.5 rounded-[var(--radius-control)] transition-colors shrink-0 cursor-pointer';
  const activeBtnClass = 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]';
  const inactiveBtnClass =
    'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] atlas-interactive';

  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={handleToggleAtlas}
        aria-pressed={isAtlasActive}
        aria-current={isAtlasActive ? 'page' : undefined}
        aria-label={atlasAccessibleLabel}
        title={atlasTitle}
        className={`${baseBtnClass} ${isAtlasActive ? activeBtnClass : inactiveBtnClass}`}
      >
        <span className="relative inline-flex items-center justify-center shrink-0">
          <Globe2 className="h-4 w-4" aria-hidden="true" />
          {hasWaiting && (
            <span
              aria-hidden="true"
              data-testid="atlas-waiting-dot"
              className="absolute -top-0.5 -end-0.5 h-2 w-2 rounded-full bg-[#D19D33] ring-2 ring-[var(--surface)]"
            />
          )}
        </span>
      </button>

      <button
        type="button"
        onClick={handleToggleJournal}
        aria-pressed={isJournalActive}
        aria-current={isJournalActive ? 'page' : undefined}
        aria-label={journalAccessibleLabel}
        title={journalTitle}
        className={`${baseBtnClass} ${isJournalActive ? activeBtnClass : inactiveBtnClass}`}
      >
        <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
}

export function AppHeader({
  leading,
  center,
  trailing,
  sticky = false,
  hideAtlasNav = false,
  alwaysShowCenter = false,
  className = '',
}: {
  leading: React.ReactNode;
  center?: React.ReactNode;
  trailing?: React.ReactNode;
  sticky?: boolean;
  hideAtlasNav?: boolean;
  alwaysShowCenter?: boolean;
  className?: string;
}) {
  const inRouter = useInRouterContext();
  const auth = useOptionalAuth();
  const waitingCount = auth?.user?.atlasWaiting ?? 0;
  const showAtlasNav = !hideAtlasNav && inRouter && Boolean(auth?.user);

  return (
    <header
      className={`h-[var(--mobile-header-height)] md:h-[var(--header-height)] px-2.5 sm:px-5 bg-[var(--surface)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 ${
        sticky ? 'sticky top-0 z-20' : ''
      } ${className}`}
    >
      <div
        className={`flex items-center gap-2 min-w-0 ${
          alwaysShowCenter ? 'shrink-0' : 'flex-1 md:flex-initial'
        }`}
      >
        {leading}
      </div>
      {center && (
        <div
          className={
            alwaysShowCenter
              ? 'flex items-center justify-center min-w-0 flex-1 overflow-x-auto atlas-scroll-hidden'
              : 'hidden md:flex items-center justify-center shrink-0'
          }
        >
          {center}
        </div>
      )}
      {(showAtlasNav || trailing) && (
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {showAtlasNav && <AtlasHeaderNav waitingCount={waitingCount} />}
          {trailing}
        </div>
      )}
    </header>
  );
}

export interface BottomNavItem<T extends string> {
  id: T;
  label: string;
  icon: React.ReactNode;
}

export function BottomNav<T extends string>({
  items,
  activeId,
  onSelect,
}: {
  items: BottomNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
}) {
  useEffect(() => {
    document.documentElement.style.setProperty('--chrome-bottom', 'var(--mobile-nav-height)');
    return () => {
      document.documentElement.style.setProperty('--chrome-bottom', '0px');
    };
  }, []);

  const gridClass =
    items.length === 5
      ? 'grid-cols-5'
      : items.length === 3
      ? 'grid-cols-3'
      : 'grid-cols-4';
  const compact = items.length >= 5;

  return (
    <nav
      className={`h-[calc(var(--mobile-nav-height)+var(--safe-bottom))] pb-[var(--safe-bottom)] bg-[var(--surface)] border-t border-[var(--border-subtle)] grid ${gridClass} shrink-0 z-30`}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-0 px-0.5 ${
              compact ? 'text-[11px] sm:text-xs' : 'text-xs'
            } font-medium cursor-pointer transition-colors ${
              active ? 'text-[var(--route-ink)] font-semibold' : 'text-[var(--ink-muted)]'
            }`}
          >
            {item.icon}
            <span className="leading-none truncate max-w-full">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
