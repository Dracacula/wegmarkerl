import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { ArchivalInkId } from '../../config/palettes';
import { REDUCED_MOTION_QUERY, UNLOCK_PRESS } from '../../config/motion';
import { resolveStampDesign, type StampDesignId } from '../../config/stampDesigns';
import type { StampElement } from '../../domain/chapterDocument';
import { isStampLocked, stampCountriesOf } from '../../domain/stampCountries';
import { useIsDark } from '../useIsDark';
import { CountryTrigger } from './ActionTriggers';
import { NO_DATE_LABEL, StampStyleSvg } from './StampGraphics';
import { StampFoil } from './StampFoil';
import type { ElementViewProps } from './viewTypes';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatStampDate(iso: string | null | undefined): string {
  if (!iso) return NO_DATE_LABEL;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso.slice(0, 10).toUpperCase();
  const month = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[3]} ${MONTHS[month]} ${m[1]}`;
}

/** Unlocking presses the stamp in for a moment; a stamp that is already inked on mount stays still. */
function useUnlockPress(locked: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const wasLocked = useRef(locked);
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY, false);
  useEffect(() => {
    const unlocked = wasLocked.current && !locked;
    wasLocked.current = locked;
    if (!unlocked || reduced) return;
    ref.current?.animate?.([{ transform: 'scale(1)' }, { transform: `scale(${UNLOCK_PRESS.scale})`, offset: 0.4 }, { transform: 'scale(1)' }], {
      duration: UNLOCK_PRESS.ms,
      easing: 'ease-out',
    });
  }, [locked, reduced]);
  return ref;
}

export function StampView({ element, trip, mode }: ElementViewProps<StampElement>) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const isDark = useIsDark();
  const dateLabel = formatStampDate(trip.startDate ?? trip.endDate);

  const shared = mode === 'share';
  const countries = stampCountriesOf(element, trip, shared);
  const pressRef = useUnlockPress(isStampLocked(element, trip, shared));
  const design = resolveStampDesign(element.stampStyle).id;
  const tripLabel = trip.title ?? '';

  if (countries.length === 0) {
    // A link shows only what the journal itself lists; a stamp it cannot place stays an empty plate.
    if (shared) return <div aria-hidden="true" data-testid="book-stamp-blank" data-stamp-state="blank" className="h-full w-full" />;
    if (!element.countryCode) return null;
    const code = element.countryCode.toUpperCase();
    return (
      <div data-testid={`book-stamp-ink-${code}`} data-stamp-state="scratched" data-stamp-style={design} className="flex h-full w-full items-center justify-center">
        <CountryTrigger code={code} name={getCountryName(code, locale) || code} mode={mode}>
          <StampStyleSvg
            countryCode={code}
            countryName={getCountryName(code, locale) || code}
            dateLabel={dateLabel}
            stampStyle={design}
            tripLabel={tripLabel}
            inkColor={element.inkColor ?? ELEMENT_DEFAULTS.stamp.inkColor}
            isDarkPaper={isDark}
          />
        </CountryTrigger>
      </div>
    );
  }

  return (
    <div ref={pressRef} className={countries.length > 1 ? 'flex h-full w-full items-center justify-center gap-1.5 px-1' : 'flex h-full w-full items-center justify-center gap-1.5'}>
      {countries.map((country) => {
        const code = country.code.toUpperCase();
        const countryName = getCountryName(code, locale) || code;

        if (country.state === 'UnderFoil') {
          return (
            <div key={code} className="flex h-full w-full min-w-0 items-center justify-center overflow-hidden">
              <CountryTrigger code={code} name={countryName} mode={mode} labelKey="book.stamp.unlockOnAtlas">
                <StampFoil countryCode={code} countryName={countryName} design={design} />
              </CountryTrigger>
            </div>
          );
        }

        const stampStyle: StampDesignId = design;
        const seed = hashSeed(`${trip.tripId}:${code}`);
        const defaultInk: ArchivalInkId = seed % 3 === 0 ? 'terracotta' : seed % 3 === 1 ? 'navy' : 'forest';
        const inkColor: ArchivalInkId = element.inkColor ?? defaultInk;

        return (
          <div
            key={code}
            data-testid={`book-stamp-ink-${code}`}
            data-stamp-state="scratched"
            data-stamp-style={stampStyle}
            data-stamp-ink={inkColor}
            className="flex h-full w-full items-center justify-center"
          >
            <CountryTrigger code={code} name={countryName} mode={mode}>
              <StampStyleSvg
                countryCode={code}
                countryName={countryName}
                dateLabel={dateLabel}
                stampStyle={stampStyle}
                tripLabel={tripLabel}
                inkColor={inkColor}
                isDarkPaper={isDark}
              />
            </CountryTrigger>
          </div>
        );
      })}
    </div>
  );
}
