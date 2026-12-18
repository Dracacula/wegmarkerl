import { useTranslation } from 'react-i18next';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { ArchivalInkId } from '../../config/palettes';
import { resolveStampDesign, type StampDesignId } from '../../config/stampDesigns';
import type { StampElement } from '../../domain/chapterDocument';
import { useIsDark } from '../useIsDark';
import { CountryTrigger } from './ActionTriggers';
import { StampStyleSvg } from './StampGraphics';
import type { ElementViewProps } from './viewTypes';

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
  if (!iso) return 'ENTRY';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso.slice(0, 10).toUpperCase();
  const month = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[3]} ${MONTHS[month]} ${m[1]}`;
}

function FoilSeal({ countryCode, countryName }: { countryCode: string; countryName: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="img"
      data-testid={`book-stamp-foil-${countryCode}`}
      data-stamp-state="under-foil"
      aria-label={t('book.elements.stamp.scratchToReveal', { country: countryName })}
      className="journal-gold-foil-stamp relative flex h-full w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-full px-2 text-center"
    >
      <span className="shrink-0 font-bold leading-none text-[#4A320C]" style={{ fontSize: 'calc(2.5 * var(--ju))', letterSpacing: '0.2em' }}>
        {countryCode}
      </span>
    </div>
  );
}

export function StampView({ element, trip, mode }: ElementViewProps<StampElement>) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const isDark = useIsDark();
  const dateLabel = formatStampDate(trip.startDate ?? trip.endDate);

  const shared = mode === 'share';
  const countries = element.countryCode
    ? trip.countries.filter((c) => c.code.toUpperCase() === element.countryCode!.toUpperCase())
    : shared
      ? []
      : trip.countries.slice(0, 2);

  if (countries.length === 0) {
    // A link shows only what the journal itself lists; a stamp it cannot place stays an empty plate.
    if (shared) return <div aria-hidden="true" data-testid="book-stamp-blank" data-stamp-state="blank" className="h-full w-full" />;
    if (!element.countryCode) return null;
    const code = element.countryCode.toUpperCase();
    return (
      <div data-testid={`book-stamp-ink-${code}`} data-stamp-state="scratched" className="flex h-full w-full items-center justify-center">
        <CountryTrigger code={code} name={getCountryName(code, locale) || code} mode={mode}>
          <StampStyleSvg
            countryCode={code}
            countryName={getCountryName(code, locale) || code}
            dateLabel={dateLabel}
            stampStyle={resolveStampDesign(element.stampStyle).id}
            inkColor={element.inkColor ?? 'terracotta'}
            isDarkPaper={isDark}
          />
        </CountryTrigger>
      </div>
    );
  }

  return (
    <div className={countries.length > 1 ? 'flex h-full w-full items-center justify-center gap-1.5 px-1' : 'flex h-full w-full items-center justify-center gap-1.5'}>
      {countries.map((country, idx) => {
        const code = country.code.toUpperCase();
        const countryName = getCountryName(code, locale) || code;

        if (country.state === 'UnderFoil') {
          return (
            <div key={code} className="flex h-full w-full min-w-0 items-center justify-center overflow-hidden">
              <div className="aspect-square h-full max-h-full min-w-0 max-w-full">
                <CountryTrigger code={code} name={countryName} mode={mode}>
                  <FoilSeal countryCode={code} countryName={countryName} />
                </CountryTrigger>
              </div>
            </div>
          );
        }

        const stampStyle: StampDesignId = element.stampStyle ?? (idx % 2 === 0 ? 'round' : 'rectangle');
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
