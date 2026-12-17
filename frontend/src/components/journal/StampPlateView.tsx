import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { StampElement } from './journalDocument';
import {
  resolveArchivalInk,
  type ArchivalInkId,
} from '@/components/book/config/palettes';
import {
  resolveStampDesign,
  type StampDesignId,
} from '@/components/book/config/stampDesigns';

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
  const months = [
    'JAN',
    'FEB',
    'MAR',
    'APR',
    'MAY',
    'JUN',
    'JUL',
    'AUG',
    'SEP',
    'OCT',
    'NOV',
    'DEC',
  ];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[3]} ${months[monthIdx]} ${m[1]}`;
}

export interface StampGraphicProps {
  countryCode: string;
  countryName: string;
  dateLabel: string;
  stampStyle: StampDesignId;
  inkColor: ArchivalInkId;
  isDarkPaper: boolean;
  className?: string;
}

export function StampStyleSvg({
  countryCode,
  countryName,
  dateLabel,
  stampStyle,
  inkColor,
  isDarkPaper,
  className,
}: StampGraphicProps) {
  const uid = useId().replace(/:/g, '');
  const ink = resolveArchivalInk(inkColor, isDarkPaper).resolvedColor;
  const displayName = countryName.toUpperCase().slice(0, 18);
  const code = countryCode.toUpperCase();

  if (stampStyle === 'rectangle') {
    return (
      <svg
        viewBox="0 0 180 118"
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <rect
          x="5"
          y="5"
          width="170"
          height="108"
          rx="11"
          fill="none"
          stroke={ink}
          strokeWidth="3.2"
          strokeDasharray="16 2.5 8 1.5"
          opacity="0.88"
        />
        <rect
          x="12"
          y="12"
          width="156"
          height="94"
          rx="6"
          fill="none"
          stroke={ink}
          strokeWidth="1.2"
          opacity="0.72"
        />
        <line x1="20" y1="36" x2="160" y2="36" stroke={ink} strokeWidth="1" opacity="0.55" />
        <line x1="20" y1="84" x2="160" y2="84" stroke={ink} strokeWidth="1" opacity="0.55" />
        <text
          x="90"
          y="28"
          textAnchor="middle"
          fill={ink}
          fontSize="11"
          fontWeight="700"
          letterSpacing="2.4"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {displayName}
        </text>
        <text
          x="90"
          y="63"
          textAnchor="middle"
          fill={ink}
          fontSize="24"
          fontWeight="800"
          letterSpacing="3.5"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {code}
        </text>
        <text
          x="90"
          y="77"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="600"
          letterSpacing="1.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
        <text
          x="90"
          y="99"
          textAnchor="middle"
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.82"
        >
          IMMIGRATION · ENTRY
        </text>
      </svg>
    );
  }

  if (stampStyle === 'oval') {
    return (
      <svg
        viewBox="0 0 184 118"
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <ellipse
          cx="92"
          cy="59"
          rx="86"
          ry="52"
          fill="none"
          stroke={ink}
          strokeWidth="3.2"
          strokeDasharray="18 2 10 1.5"
          opacity="0.88"
        />
        <ellipse
          cx="92"
          cy="59"
          rx="77"
          ry="44"
          fill="none"
          stroke={ink}
          strokeWidth="1.2"
          opacity="0.72"
        />
        <line x1="24" y1="45" x2="160" y2="45" stroke={ink} strokeWidth="0.95" opacity="0.55" />
        <line x1="24" y1="74" x2="160" y2="74" stroke={ink} strokeWidth="0.95" opacity="0.55" />
        <text
          x="92"
          y="36"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2.6"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          PAR AVION · AIRMAIL
        </text>
        <text
          x="92"
          y="64"
          textAnchor="middle"
          fill={ink}
          fontSize="16"
          fontWeight="800"
          letterSpacing="2.2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          ★ {displayName} ★
        </text>
        <text
          x="92"
          y="91"
          textAnchor="middle"
          fill={ink}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.84"
        >
          {code} · {dateLabel}
        </text>
      </svg>
    );
  }

  if (stampStyle === 'diamond') {
    return (
      <svg
        viewBox="0 0 160 130"
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <polygon
          points="80,5 154,65 80,125 6,65"
          fill="none"
          stroke={ink}
          strokeWidth="3.2"
          opacity="0.88"
        />
        <polygon
          points="80,14 143,65 80,116 17,65"
          fill="none"
          stroke={ink}
          strokeWidth="1.2"
          strokeDasharray="6 2"
          opacity="0.74"
        />
        <line x1="36" y1="50" x2="124" y2="50" stroke={ink} strokeWidth="1" opacity="0.55" />
        <line x1="36" y1="80" x2="124" y2="80" stroke={ink} strokeWidth="1" opacity="0.55" />
        <text
          x="80"
          y="42"
          textAnchor="middle"
          fill={ink}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          CUSTOMS
        </text>
        <text
          x="80"
          y="71"
          textAnchor="middle"
          fill={ink}
          fontSize="18"
          fontWeight="800"
          letterSpacing="2.8"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {code}
        </text>
        <text
          x="80"
          y="94"
          textAnchor="middle"
          fill={ink}
          fontSize="8"
          fontWeight="700"
          letterSpacing="1.2"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
        <text
          x="80"
          y="106"
          textAnchor="middle"
          fill={ink}
          fontSize="7"
          fontWeight="700"
          letterSpacing="1.4"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          opacity="0.8"
        >
          {displayName.slice(0, 12)}
        </text>
      </svg>
    );
  }

  if (stampStyle === 'wax-seal') {
    const gradId = `wax-grad-${uid}`;
    return (
      <svg
        viewBox="0 0 130 130"
        className={cn('w-full h-full overflow-visible select-none', className)}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradId} cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="45%" stopColor={ink} stopOpacity="0.92" />
            <stop offset="100%" stopColor="#14100C" stopOpacity="0.95" />
          </radialGradient>
        </defs>
        <path
          d="M65,6 C76,4 86,10 96,15 C106,20 116,28 120,40 C125,52 124,66 121,78 C118,90 112,102 101,110 C90,118 77,124 64,124 C50,124 37,118 27,110 C17,102 10,91 8,78 C5,65 6,51 11,39 C16,27 25,18 36,13 C46,8 55,8 65,6 Z"
          fill={ink}
          opacity="0.92"
        />
        <path
          d="M65,6 C76,4 86,10 96,15 C106,20 116,28 120,40 C125,52 124,66 121,78 C118,90 112,102 101,110 C90,118 77,124 64,124 C50,124 37,118 27,110 C17,102 10,91 8,78 C5,65 6,51 11,39 C16,27 25,18 36,13 C46,8 55,8 65,6 Z"
          fill={`url(#${gradId})`}
        />
        <circle
          cx="65"
          cy="65"
          r="44"
          fill="none"
          stroke="#FFF7E6"
          strokeOpacity="0.45"
          strokeWidth="2.2"
        />
        <circle
          cx="65"
          cy="65"
          r="38"
          fill="none"
          stroke="#000000"
          strokeOpacity="0.22"
          strokeWidth="1.4"
        />
        <text
          x="65"
          y="63"
          textAnchor="middle"
          fill="#FFF8EC"
          fontSize="24"
          fontWeight="800"
          letterSpacing="3"
          fontFamily="Georgia, serif"
        >
          {code}
        </text>
        <text
          x="65"
          y="81"
          textAnchor="middle"
          fill="#FFF8EC"
          fillOpacity="0.88"
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="1.6"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {dateLabel}
        </text>
      </svg>
    );
  }

  const topArcId = `stamp-top-${uid}`;
  const botArcId = `stamp-bot-${uid}`;
  return (
    <svg
      viewBox="0 0 140 140"
      className={cn('w-full h-full overflow-visible select-none', className)}
      aria-hidden="true"
    >
      <defs>
        <path id={topArcId} d="M 22,70 A 48,48 0 1,1 118,70" />
        <path id={botArcId} d="M 118,70 A 48,48 0 1,1 22,70" />
      </defs>
      <circle
        cx="70"
        cy="70"
        r="64"
        fill="none"
        stroke={ink}
        strokeWidth="3.2"
        strokeDasharray="16 2 9 1.5"
        opacity="0.88"
      />
      <circle
        cx="70"
        cy="70"
        r="56"
        fill="none"
        stroke={ink}
        strokeWidth="1.2"
        opacity="0.72"
      />
      <circle
        cx="70"
        cy="70"
        r="37"
        fill="none"
        stroke={ink}
        strokeWidth="1.2"
        opacity="0.72"
      />
      <text
        fill={ink}
        fontSize="10.5"
        fontWeight="700"
        letterSpacing="2.2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          {displayName}
        </textPath>
      </text>
      <text
        fill={ink}
        fontSize="8.5"
        fontWeight="700"
        letterSpacing="2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
        opacity="0.82"
      >
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          ★ PASSPORT ENTRY ★
        </textPath>
      </text>
      <line x1="38" y1="57" x2="102" y2="57" stroke={ink} strokeWidth="0.9" opacity="0.55" />
      <line x1="38" y1="83" x2="102" y2="83" stroke={ink} strokeWidth="0.9" opacity="0.55" />
      <text
        x="70"
        y="74"
        textAnchor="middle"
        fill={ink}
        fontSize="11"
        fontWeight="800"
        letterSpacing="1.6"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {dateLabel}
      </text>
      <text
        x="70"
        y="96"
        textAnchor="middle"
        fill={ink}
        fontSize="9.5"
        fontWeight="800"
        letterSpacing="2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {code}
      </text>
    </svg>
  );
}

interface FoilStampSealProps {
  countryCode: string;
  countryName: string;
  designMode: boolean;
  onClick?: () => void;
}

function FoilStampSeal({
  countryCode,
  countryName,
  designMode,
  onClick,
}: FoilStampSealProps) {
  const { t } = useTranslation();
  const label = t('journal.stamp.scratchToReveal', { country: countryName });

  return (
    <button
      type="button"
      data-testid={`journal-stamp-foil-${countryCode}`}
      data-stamp-state="under-foil"
      data-no-book-swipe="true"
      disabled={designMode}
      onClick={(e) => {
        if (designMode) return;
        e.stopPropagation();
        onClick?.();
      }}
      title={label}
      aria-label={label}
      className={cn(
        'journal-gold-foil-stamp relative w-full h-full min-w-0 overflow-hidden rounded-full flex flex-col items-center justify-center text-center px-2 transition-transform',
        !designMode && 'cursor-pointer hover:scale-[1.04] active:scale-[0.98]'
      )}
    >
      <span
        className="font-mono font-bold tracking-[0.2em] leading-none text-[#4A320C] shrink-0"
        style={{ fontSize: 'calc(2.5 * var(--ju, 1cqw))' }}
      >
        {countryCode}
      </span>
      <span
        className="uppercase tracking-[0.14em] font-semibold text-[#5E4110]/90 mt-0.5 truncate w-full max-w-[88%]"
        style={{ fontSize: 'calc(1.35 * var(--ju, 1cqw))' }}
      >
        {t('journal.stamp.foilHint')}
      </span>
    </button>
  );
}

export interface StampPlateViewProps {
  trip: JournalTripDto;
  element: StampElement;
  locale: string;
  designMode: boolean;
  isDarkPaper: boolean;
  onOpenCountryInAtlas?: (countryCode: string) => void;
}

export function StampPlateView({
  trip,
  element,
  locale,
  designMode,
  isDarkPaper,
  onOpenCountryInAtlas,
}: StampPlateViewProps) {
  const dateLabel = formatStampDate(trip.startDate ?? trip.endDate);

  const selectedCountries = element.countryCode
    ? trip.countries.filter(
        (c) => c.code.toUpperCase() === element.countryCode!.toUpperCase()
      )
    : trip.countries.slice(0, 2);

  if (selectedCountries.length === 0) {
    const fallbackCode = element.countryCode?.toUpperCase() ?? 'AT';
    const fallbackName = getCountryName(fallbackCode, locale) || fallbackCode;
    const styleSpec = resolveStampDesign(element.stampStyle);
    const inkColor: ArchivalInkId = element.inkColor ?? 'terracotta';
    return (
      <div
        data-testid={`journal-stamp-ink-${fallbackCode}`}
        data-stamp-state="scratched"
        className="w-full h-full flex items-center justify-center"
      >
        <StampStyleSvg
          countryCode={fallbackCode}
          countryName={fallbackName}
          dateLabel={dateLabel}
          stampStyle={styleSpec.id}
          inkColor={inkColor}
          isDarkPaper={isDarkPaper}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full h-full flex items-center justify-center gap-1.5',
        selectedCountries.length > 1 ? 'px-1' : ''
      )}
    >
      {selectedCountries.map((country, idx) => {
        const code = country.code.toUpperCase();
        const countryName = getCountryName(code, locale) || code;

        if (country.state === 'UnderFoil') {
          return (
            <div key={code} className="w-full h-full min-w-0 overflow-hidden flex items-center justify-center">
              <div className="aspect-square h-full max-h-full max-w-full min-w-0">
                <FoilStampSeal
                  countryCode={code}
                  countryName={countryName}
                  designMode={designMode}
                  onClick={() => onOpenCountryInAtlas?.(code)}
                />
              </div>
            </div>
          );
        }

        const defaultStyle: StampDesignId =
          idx % 2 === 0 ? 'round' : 'rectangle';
        const stampStyle = element.stampStyle ?? defaultStyle;
        const seed = hashSeed(`${trip.tripId}:${code}`);
        const defaultInk: ArchivalInkId =
          seed % 3 === 0 ? 'terracotta' : seed % 3 === 1 ? 'navy' : 'forest';
        const inkColor: ArchivalInkId = element.inkColor ?? defaultInk;

        return (
          <div
            key={code}
            data-testid={`journal-stamp-ink-${code}`}
            data-stamp-state="scratched"
            data-stamp-style={stampStyle}
            data-stamp-ink={inkColor}
            className="w-full h-full flex items-center justify-center"
          >
            <StampStyleSvg
              countryCode={code}
              countryName={countryName}
              dateLabel={dateLabel}
              stampStyle={stampStyle}
              inkColor={inkColor}
              isDarkPaper={isDarkPaper}
            />
          </div>
        );
      })}
    </div>
  );
}
