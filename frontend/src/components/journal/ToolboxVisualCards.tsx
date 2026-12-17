import React from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type {
  BookPaperPattern,
  BookStylePreset,
  FrontPage1Layout,
  FrontPage2Layout,
} from './bookDesign';
import type {
  JournalElementType,
  NoteVariant,
  PhotoFrameStyle,
  StickerColorVariant,
  StickerId,
  StickyColor,
  TicketMode,
  WeatherCondition,
} from './journalDocument';
import type {
  DividerStyleId,
  GalleryLayoutId,
  LocationPinStyleId,
  MapStyleId,
  PhotoStripStyleId,
  QuoteStyleId,
  StatsStyleId,
  StopsLayoutId,
} from '@/components/book/config/elementStyles';
import type {
  ArchivalInkId,
  NoteFontFamilyId,
  NotePaperTintId,
} from '@/components/book/config/palettes';
import { resolveNotePaperTint } from '@/components/book/config/palettes';
import { resolveNoteDesign } from '@/components/book/config/noteDesigns';
import type { StampDesignId } from '@/components/book/config/stampDesigns';
import { StampStyleSvg } from './StampPlateView';

export const TOOLBOX_DRAG_MIME = 'application/x-wegmarkerl-journal-item';

export interface ToolboxDragPayload {
  kind: JournalElementType;
  scope?: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  variant?: NoteVariant;
  showHeading?: boolean;
  stickyColor?: StickyColor;
  fontFamily?: NoteFontFamilyId;
  stickerId?: StickerId;
  colorVariant?: StickerColorVariant;
  attachmentId?: string;
  attachmentIds?: string[];
  caption?: string;
  countryCode?: string | null;
  stampStyle?: StampDesignId;
  inkColor?: ArchivalInkId;
  mapStyle?: MapStyleId;
  stopsLayout?: StopsLayoutId;
  showConnectingLines?: boolean;
  galleryLayout?: GalleryLayoutId;
  photoFrame?: PhotoFrameStyle;
  statsStyle?: StatsStyleId;
  distanceUnit?: 'km' | 'mi';
  quoteStyle?: QuoteStyleId;
  ticketMode?: TicketMode;
  weatherCondition?: WeatherCondition;
  weatherUnit?: 'C' | 'F';
  checklistTint?: NotePaperTintId;
  locationPinStyle?: LocationPinStyleId;
  dividerStyle?: DividerStyleId;
  photoStripStyle?: PhotoStripStyleId;
}

export function attachToolboxDragData(
  e: React.DragEvent,
  payload: ToolboxDragPayload
): void {
  try {
    const serialized = JSON.stringify(payload);
    e.dataTransfer.setData(TOOLBOX_DRAG_MIME, serialized);
    e.dataTransfer.setData('text/plain', serialized);
    e.dataTransfer.effectAllowed = 'copy';
  } catch {
    return;
  }
}

export function parseToolboxDragData(
  dataTransfer: DataTransfer | null
): ToolboxDragPayload | null {
  if (!dataTransfer) return null;
  try {
    const raw =
      dataTransfer.getData(TOOLBOX_DRAG_MIME) ||
      dataTransfer.getData('text/plain');
    if (!raw || !raw.startsWith('{')) return null;
    const parsed = JSON.parse(raw) as ToolboxDragPayload;
    if (parsed && typeof parsed.kind === 'string') return parsed;
  } catch {
    return null;
  }
  return null;
}

export function MiniMapPreview({
  countryCode,
  style = 'taped',
}: {
  countryCode?: string;
  style?: MapStyleId;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative w-[78px] h-[48px] rounded-lg bg-[#F6F1E3] dark:bg-[#23313A] p-1 flex items-center justify-center overflow-hidden shrink-0',
        style === 'framed'
          ? 'border-2 border-[#B88746]'
          : 'border border-[#E5DEC9] dark:border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]'
      )}
    >
      <svg viewBox="0 0 76 44" className="w-full h-full">
        <rect
          x="1.5"
          y="1.5"
          width="73"
          height="41"
          rx="4"
          fill="none"
          stroke="currentColor"
          className="text-[#D6CDB7] dark:text-white/10"
          strokeWidth="1"
        />
        <path
          d="M34 5 C39 5 44 7 45 12 C46 16 42 19 42 24 C42 29 44 33 41 37 C38 40 32 39 30 35 C29 31 32 27 31 22 C30 18 28 14 30 10 C31 7 32 5 34 5 Z"
          fill="#2F6B5D"
          opacity="0.92"
        />
        <path
          d="M17 31 Q26 24 37 22 T58 14"
          fill="none"
          stroke="#B88746"
          strokeWidth="1.25"
          strokeDasharray="2.2 2"
          strokeLinecap="round"
        />
        <circle cx="37" cy="22" r="2.2" fill="#C45C3E" stroke="#FAF6EE" strokeWidth="0.8" />
        {countryCode && (
          <text
            x="64"
            y="38"
            textAnchor="end"
            fontSize="7"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
            fill="#6B7268"
          >
            {countryCode}
          </text>
        )}
      </svg>
    </div>
  );
}

export function MiniStampPreview({
  countryCode,
  countryName,
  hasUnderFoil,
  stampStyle = 'round',
  inkColor = 'terracotta',
  isDark = false,
}: {
  countryCode?: string;
  countryName?: string;
  hasUnderFoil?: boolean;
  stampStyle?: StampDesignId;
  inkColor?: ArchivalInkId;
  isDark?: boolean;
}) {
  const code = countryCode || 'AT';
  const label = countryName || 'Journal';
  if (hasUnderFoil) {
    return (
      <div aria-hidden="true" className="flex items-center justify-center shrink-0">
        <div className="journal-gold-foil-stamp w-[58px] h-[44px] rounded-lg flex flex-col items-center justify-center px-1.5 text-center">
          <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-[#341F03] leading-none">
            {code}
          </span>
          <span className="font-serif text-[8px] font-semibold text-[#4A2E06] truncate max-w-full mt-0.5">
            {label}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="w-[56px] h-[44px] flex items-center justify-center shrink-0"
    >
      <StampStyleSvg
        countryCode={code}
        countryName={label}
        dateLabel="2025"
        stampStyle={stampStyle}
        inkColor={inkColor}
        isDarkPaper={isDark}
      />
    </div>
  );
}

export function MiniStopsPreview({ layout = 'list' }: { layout?: StopsLayoutId }) {
  return (
    <div
      aria-hidden="true"
      className="w-[78px] h-[48px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF6EE] dark:bg-[#23313A] px-2.5 py-2 flex items-center gap-2 shrink-0"
    >
      <div className="relative flex flex-col items-center justify-between h-full py-0.5">
        <span
          className={cn(
            'absolute top-1.5 bottom-1.5 w-px',
            layout === 'timeline' ? 'bg-[#B88746]/60' : 'bg-[#2F6B5D]/40'
          )}
        />
        <span className="relative z-[1] h-2 w-2 rounded-full bg-[#2F6B5D]" />
        <span className="relative z-[1] h-2 w-2 rounded-full bg-[#2F6B5D]" />
        <span className="relative z-[1] h-2 w-2 rounded-full bg-[#2F6B5D]" />
      </div>
      <div className="flex-1 flex flex-col justify-between h-full py-0.5">
        <span className="h-[3.5px] w-full rounded-full bg-[#D8D1C2] dark:bg-white/20" />
        <span className="h-[3.5px] w-[82%] rounded-full bg-[#D8D1C2] dark:bg-white/20" />
        <span className="h-[3.5px] w-[66%] rounded-full bg-[#D8D1C2] dark:bg-white/20" />
      </div>
    </div>
  );
}

export function MiniGalleryPreview({
  imageIds,
  layout = 'grid',
}: {
  imageIds: readonly string[];
  layout?: GalleryLayoutId;
}) {
  const palette = ['#3D6E70', '#C48A5A', '#5D8A7B', '#C9A86A', '#4A6FA5', '#8C6A52'];
  if (layout === 'filmstrip') {
    return (
      <div
        aria-hidden="true"
        className="w-[78px] h-[50px] rounded-[4px] bg-[#1E1C19] p-1.5 flex flex-col justify-between shrink-0"
      >
        <div className="flex justify-between opacity-50">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="w-1.5 h-1 bg-[#FAF6EE] rounded-[0.5px]" />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1 flex-1 my-1">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-[1px] overflow-hidden"
              style={{ backgroundColor: palette[idx] }}
            >
              {imageIds[idx] && (
                <img
                  src={api.attachments.url(imageIds[idx])}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              )}
            </div>
          ))}
        </div>
        <div className="flex justify-between opacity-50">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="w-1.5 h-1 bg-[#FAF6EE] rounded-[0.5px]" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-[78px] h-[50px] grid gap-1 shrink-0',
        layout === 'collage' ? 'grid-cols-5 grid-rows-2' : 'grid-cols-3 grid-rows-2'
      )}
    >
      {Array.from({ length: layout === 'collage' ? 3 : 6 }).map((_, idx) => {
        const id = imageIds[idx];
        return (
          <div
            key={idx}
            className={cn(
              'rounded-[4px] overflow-hidden border border-black/8',
              layout === 'collage' && idx === 0 && 'col-span-3 row-span-2',
              layout === 'collage' && idx > 0 && 'col-span-2 row-span-1'
            )}
            style={{ backgroundColor: palette[idx % palette.length] }}
          >
            {id ? (
              <img
                src={api.attachments.url(id)}
                alt=""
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <svg viewBox="0 0 24 20" className="w-full h-full opacity-55">
                <circle cx="17" cy="6" r="2.2" fill="#FFF4D6" />
                <path
                  d="M0 16 L8 9 L14 14 L18 11 L24 16 L24 20 L0 20 Z"
                  fill="#1F2E34"
                  opacity="0.45"
                />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function MiniPhotoStackPreview({
  imageIds,
}: {
  imageIds: readonly string[];
}) {
  const first = imageIds[0];
  const second = imageIds[1];
  return (
    <div
      aria-hidden="true"
      className="relative w-[78px] h-[48px] flex items-center justify-center shrink-0"
    >
      <div className="w-[36px] h-[36px] rounded-[5px] bg-white dark:bg-[#2A3842] p-[2.5px] shadow-sm border border-black/10 rotate-[8deg] translate-x-3 overflow-hidden">
        {second ? (
          <img
            src={api.attachments.url(second)}
            alt=""
            className="w-full h-full object-cover rounded-[3px]"
          />
        ) : (
          <div className="w-full h-full rounded-[3px] bg-gradient-to-br from-[#8AB4C5] to-[#4A7C7E]" />
        )}
      </div>
      <div className="absolute left-3 w-[38px] h-[38px] rounded-[5px] bg-white dark:bg-[#2A3842] p-[2.5px] shadow-md border border-black/10 -rotate-[7deg] overflow-hidden">
        {first ? (
          <img
            src={api.attachments.url(first)}
            alt=""
            className="w-full h-full object-cover rounded-[3px]"
          />
        ) : (
          <div className="w-full h-full rounded-[3px] bg-gradient-to-br from-[#D6A66C] to-[#7D563B]" />
        )}
      </div>
    </div>
  );
}

export function MiniNotePreview({
  variant,
  showHeading,
  tint,
}: {
  variant: NoteVariant;
  showHeading?: boolean;
  tint?: NotePaperTintId;
}) {
  const spec = resolveNoteDesign(variant);
  const resolvedTint = resolveNotePaperTint(tint ?? spec.defaultTint);
  const headingVisible =
    typeof showHeading === 'boolean' ? showHeading : spec.defaultShowHeading;

  const bg = spec.usesPaperTint ? resolvedTint.bgHex : '#FAF5E9';
  const border = spec.usesPaperTint ? resolvedTint.borderHex : '#E5DEC9';

  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-[68px] h-[46px] rounded-[6px] relative overflow-hidden p-1.5 flex flex-col justify-between shrink-0',
        spec.id === 'sticky' && '-rotate-2 shadow-xs'
      )}
      style={{
        backgroundColor: bg,
        border: `1px solid ${border}`,
        backgroundImage: spec.hasRuledLines
          ? 'repeating-linear-gradient(180deg, transparent 0px, transparent 8px, rgba(120,104,80,0.2) 8px, rgba(120,104,80,0.2) 9px)'
          : spec.hasDotGrid
            ? 'radial-gradient(circle, rgba(70,62,48,0.34) 1px, transparent 1px)'
            : undefined,
        backgroundSize: spec.hasDotGrid ? '7px 7px' : undefined,
        clipPath: spec.hasTornEdge
          ? 'polygon(0% 3%, 8% 0%, 19% 4%, 33% 1%, 48% 4%, 64% 0%, 80% 3%, 100% 1%, 99% 95%, 86% 100%, 71% 96%, 54% 100%, 38% 96%, 22% 100%, 8% 96%, 0% 99%)'
          : undefined,
      }}
    >
      {headingVisible && (
        <div
          className="pb-1 border-b"
          style={{
            borderColor: spec.hasIndexHeaderRule
              ? 'rgba(182, 75, 50, 0.55)'
              : 'rgba(90, 78, 56, 0.25)',
          }}
        >
          <span
            className="block h-[2.5px] w-7 rounded-full"
            style={{ backgroundColor: resolvedTint.mutedTextHex, opacity: 0.7 }}
          />
        </div>
      )}
      <div className="space-y-1 mt-auto">
        <span
          className="block h-[2px] w-full rounded-full"
          style={{ backgroundColor: resolvedTint.textHex, opacity: 0.35 }}
        />
        <span
          className="block h-[2px] w-[72%] rounded-full"
          style={{ backgroundColor: resolvedTint.textHex, opacity: 0.28 }}
        />
      </div>
    </div>
  );
}

export function MiniKeepsakePreview({
  kind,
}: {
  kind:
    | 'stats'
    | 'quote'
    | 'ticket'
    | 'weather'
    | 'checklist'
    | 'location-pin'
    | 'divider'
    | 'photo-strip';
}) {
  if (kind === 'checklist') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#F8F3E6] dark:bg-[#23313A] px-2 py-1.5 flex flex-col justify-between shrink-0"
      >
        {[true, true, false].map((checked, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-[2px] border flex items-center justify-center text-[6px]',
                checked
                  ? 'bg-[#2F6B5D] border-[#2F6B5D] text-white'
                  : 'border-[#9B9180]'
              )}
            >
              {checked ? '✓' : ''}
            </span>
            <span className="h-[2px] flex-1 rounded-full bg-[#8D8475]/50" />
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'location-pin') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF5E9] dark:bg-[#23313A] px-1.5 flex items-center gap-1.5 shrink-0"
      >
        <span className="h-5 w-5 rounded-full bg-[#2F6B5D] text-white flex items-center justify-center text-[9px] shrink-0">
          ●
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <span className="block h-[2.5px] w-10 rounded-full bg-[#3D3528]/65 dark:bg-white/55" />
          <span className="block text-[6px] font-mono text-[#7D7567] dark:text-white/50 truncate">
            47.2° N
          </span>
        </div>
      </div>
    );
  }
  if (kind === 'divider') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF5E9] dark:bg-[#23313A] px-2 flex items-center gap-1.5 shrink-0"
      >
        <span className="flex-1 h-px bg-[#B64B32]/55" />
        <span className="px-1.5 py-0.5 rounded-[2px] bg-[#B64B32] text-[6px] font-serif text-white">
          DAY
        </span>
        <span className="flex-1 h-px bg-[#B64B32]/55" />
      </div>
    );
  }
  if (kind === 'photo-strip') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF5E9] dark:bg-[#23313A] flex items-center justify-center shrink-0"
      >
        <div className="w-[24px] h-[38px] rounded-[2px] bg-[#1F1C18] p-[2px] grid grid-rows-3 gap-[2px]">
          <span className="bg-[#5D8A7B] rounded-[1px]" />
          <span className="bg-[#C48A5A] rounded-[1px]" />
          <span className="bg-[#4A6FA5] rounded-[1px]" />
        </div>
      </div>
    );
  }
  if (kind === 'weather') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#F7F1E2] dark:bg-[#23313A] px-2 flex items-center justify-between shrink-0"
      >
        <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0">
          <circle cx="14" cy="14" r="5.5" fill="#DDA03A" />
          <g stroke="#DDA03A" strokeWidth="1.6" strokeLinecap="round">
            <line x1="14" y1="3" x2="14" y2="6" />
            <line x1="14" y1="22" x2="14" y2="25" />
            <line x1="3" y1="14" x2="6" y2="14" />
            <line x1="22" y1="14" x2="25" y2="14" />
          </g>
        </svg>
        <span className="font-serif text-xs font-bold text-[#3D3528] dark:text-[#EAEFF2]">
          22°
        </span>
      </div>
    );
  }
  if (kind === 'ticket') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-dashed border-[#B89F74] bg-[#F5ECD9] dark:bg-[#23313A] px-2 py-1.5 flex flex-col justify-between shrink-0"
      >
        <div className="flex items-center justify-between text-[7px] font-mono font-bold text-[#215B4C] dark:text-[#84C6B4]">
          <span>VIE</span>
          <span>✈</span>
          <span>LIS</span>
        </div>
        <div className="h-px border-t border-dashed border-[#B89F74]" />
        <div className="flex gap-0.5 h-2">
          {[3, 1, 2, 1, 3, 2, 1, 2].map((w, i) => (
            <span
              key={i}
              className="bg-[#3D3528]/60 dark:bg-white/35 h-full"
              style={{ width: w * 2 }}
            />
          ))}
        </div>
      </div>
    );
  }
  if (kind === 'quote') {
    return (
      <div
        aria-hidden="true"
        className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF5E9] dark:bg-[#23313A] px-2 py-1.5 flex flex-col justify-center shrink-0"
      >
        <span className="font-serif text-base leading-none text-[#B88746]">“</span>
        <span className="h-[2.5px] w-11 rounded-full bg-[#9B9180]/55 mt-0.5" />
        <span className="h-[2.5px] w-8 rounded-full bg-[#9B9180]/35 mt-1" />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="w-[74px] h-[46px] rounded-lg border border-[#E5DEC9] dark:border-white/12 bg-[#FAF5E9] dark:bg-[#23313A] px-1.5 grid grid-cols-3 gap-1 items-center text-center shrink-0"
    >
      {['4', '12', '8'].map((n, i) => (
        <div key={i} className="flex flex-col items-center">
          <span className="font-serif text-[10px] font-bold text-[#2F6B5D] dark:text-[#86C9B9] leading-none">
            {n}
          </span>
          <span className="h-[2px] w-3 rounded-full bg-[#B7AD9B]/60 mt-1" />
        </div>
      ))}
    </div>
  );
}

export function MiniPaperPatternSwatch({
  pattern,
  active,
}: {
  pattern: BookPaperPattern;
  active?: boolean;
}) {
  const bgStyle: React.CSSProperties =
    pattern === 'dot-grid'
      ? {
          backgroundImage:
            'radial-gradient(circle, rgba(36,56,50,0.28) 1px, transparent 1.1px)',
          backgroundSize: '8px 8px',
        }
      : pattern === 'ruled'
        ? {
            backgroundImage:
              'linear-gradient(90deg, transparent 9px, rgba(184,96,68,0.32) 9px, rgba(184,96,68,0.32) 10px, transparent 10px), repeating-linear-gradient(180deg, transparent 0px, transparent 7px, rgba(36,52,64,0.16) 7px, rgba(36,52,64,0.16) 8px)',
          }
        : pattern === 'laid'
          ? {
              backgroundImage:
                'repeating-linear-gradient(180deg, transparent 0px, transparent 3px, rgba(92,72,44,0.14) 3px, rgba(92,72,44,0.14) 4px)',
            }
          : {
              backgroundImage:
                'radial-gradient(rgba(92,72,44,0.08) 0.6px, transparent 0.6px)',
              backgroundSize: '6px 6px',
            };

  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-full h-9 rounded-md border bg-[#FBF7EE] transition-colors',
        active ? 'border-[var(--journal-handle-brass)]' : 'border-[#DFD6C2]'
      )}
      style={bgStyle}
    />
  );
}

export function MiniBookPresetPreview({
  preset,
}: {
  preset: BookStylePreset;
}) {
  const styles: Record<
    BookStylePreset,
    { cover: string; accent: string; page: string; pattern: string }
  > = {
    archival: {
      cover: '#23443C',
      accent: '#C9A45A',
      page: '#FAF6EE',
      pattern: 'border-[#C9A45A]/55',
    },
    editorial: {
      cover: '#232830',
      accent: '#E2E5EA',
      page: '#FDFCF9',
      pattern: 'border-[#232830]/20',
    },
    field: {
      cover: '#8C4E35',
      accent: '#D49A5E',
      page: '#F5ECDC',
      pattern: 'border-[#8C4E35]/40',
    },
    keepsake: {
      cover: '#632935',
      accent: '#DDB86B',
      page: '#FAF4E7',
      pattern: 'border-[#632935]/35',
    },
  };
  const s = styles[preset];
  return (
    <div
      aria-hidden="true"
      className="w-[56px] h-[38px] rounded-[5px] p-[2px] flex gap-[2px] shrink-0 shadow-xs"
      style={{ backgroundColor: s.cover }}
    >
      <div
        className={cn(
          'flex-1 rounded-[2px] border flex flex-col justify-between p-1',
          s.pattern
        )}
        style={{ backgroundColor: s.page }}
      >
        <span className="h-[2px] w-3 rounded-full" style={{ backgroundColor: s.accent }} />
        <span className="h-[2px] w-full rounded-full bg-black/15" />
      </div>
      <div
        className={cn(
          'flex-1 rounded-[2px] border flex flex-col justify-center gap-0.5 p-1',
          s.pattern
        )}
        style={{ backgroundColor: s.page }}
      >
        <span className="h-[2px] w-full rounded-full bg-black/15" />
        <span className="h-[2px] w-3/4 rounded-full bg-black/15" />
      </div>
    </div>
  );
}

export function MiniPage1LayoutPreview({
  layout,
}: {
  layout: FrontPage1Layout;
}) {
  const isLeft = layout === 'editorial' || layout === 'colophon';
  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-[42px] h-[48px] rounded-[5px] border border-[#DDD4BF] bg-[#FAF6EE] p-1.5 flex flex-col justify-between shrink-0',
        isLeft ? 'items-start' : 'items-center'
      )}
    >
      <span className="h-[2px] w-4 rounded-full bg-[#B88746]/65" />
      <div
        className={cn(
          'w-full flex flex-col gap-1',
          isLeft ? 'items-start' : 'items-center'
        )}
      >
        <span className="h-2.5 w-2.5 rounded-full border border-[#2F6B5D]/60" />
        <span className="h-[3px] w-5/6 rounded-full bg-[#3A352C]/70" />
        <span className="h-[2px] w-3/5 rounded-full bg-[#3A352C]/35" />
      </div>
      <div className="w-full grid grid-cols-3 gap-0.5 pt-1 border-t border-black/10">
        <span className="h-[2px] rounded-full bg-black/25" />
        <span className="h-[2px] rounded-full bg-black/25" />
        <span className="h-[2px] rounded-full bg-black/25" />
      </div>
    </div>
  );
}

export function MiniPage2LayoutPreview({
  layout,
}: {
  layout: FrontPage2Layout;
}) {
  return (
    <div
      aria-hidden="true"
      className="w-[42px] h-[48px] rounded-[5px] border border-[#DDD4BF] bg-[#FAF6EE] p-1.5 flex flex-col gap-1 shrink-0"
    >
      <span className="h-[2.5px] w-5 rounded-full bg-[#3A352C]/70" />
      {layout === 'grid' ? (
        <div className="grid grid-cols-2 gap-1 flex-1 pt-0.5">
          <span className="rounded-[2px] bg-[#E8DFCE]" />
          <span className="rounded-[2px] bg-[#E8DFCE]" />
          <span className="rounded-[2px] bg-[#E8DFCE]" />
          <span className="rounded-[2px] bg-[#E8DFCE]" />
        </div>
      ) : layout === 'timeline' ? (
        <div className="flex-1 flex gap-1 pt-0.5">
          <span className="w-[1.5px] bg-[#2F6B5D]/60 rounded-full" />
          <div className="flex-1 flex flex-col justify-around">
            <span className="h-[2px] w-full bg-black/25 rounded-full" />
            <span className="h-[2px] w-4/5 bg-black/25 rounded-full" />
            <span className="h-[2px] w-3/4 bg-black/25 rounded-full" />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-around pt-0.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={cn(
                'flex items-center justify-between gap-1',
                layout === 'ledger' && 'pb-0.5 border-b border-black/10'
              )}
            >
              <span className="h-[2px] w-4 bg-black/35 rounded-full" />
              <span className="h-[2px] w-1.5 bg-[#B88746]/70 rounded-full" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export type MobileTileIconKind =
  | 'map'
  | 'stamp'
  | 'stops'
  | 'gallery'
  | 'photo'
  | 'note'
  | 'stickers'
  | 'weather'
  | 'quote'
  | 'ticket'
  | 'stats'
  | 'checklist'
  | 'location-pin'
  | 'divider'
  | 'photo-strip'
  | 'cover'
  | 'index'
  | 'auto';

export function IllustratedToolboxIcon({
  kind,
  className = 'w-9 h-9',
}: {
  kind: MobileTileIconKind;
  className?: string;
}) {
  switch (kind) {
    case 'checklist':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="8" y="7" width="24" height="26" rx="3" fill="#F8F3E6" stroke="#3C3B37" strokeWidth="1.5" />
          <rect x="12" y="13" width="4.5" height="4.5" rx="1" fill="#2F6B5D" />
          <line x1="19" y1="15.2" x2="28" y2="15.2" stroke="#3C3B37" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="12" y="21" width="4.5" height="4.5" rx="1" fill="#2F6B5D" />
          <line x1="19" y1="23.2" x2="26" y2="23.2" stroke="#3C3B37" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'location-pin':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <path d="M20 7 C14 7 10 11.5 10 17 C10 24.5 20 33 20 33 C20 33 30 24.5 30 17 C30 11.5 26 7 20 7 Z" fill="#2F6B5D" stroke="#3C3B37" strokeWidth="1.5" />
          <circle cx="20" cy="17" r="4" fill="#FAF6EE" />
        </svg>
      );
    case 'divider':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <line x1="5" y1="20" x2="13" y2="20" stroke="#B64B32" strokeWidth="2" strokeLinecap="round" />
          <rect x="13" y="15" width="14" height="10" rx="2" fill="#B64B32" stroke="#3C3B37" strokeWidth="1.3" />
          <line x1="27" y1="20" x2="35" y2="20" stroke="#B64B32" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'photo-strip':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="13" y="5" width="14" height="30" rx="2" fill="#1E1C19" stroke="#3C3B37" strokeWidth="1.4" />
          <rect x="15.5" y="7.5" width="9" height="6.5" rx="0.8" fill="#7FB0A3" />
          <rect x="15.5" y="16.5" width="9" height="6.5" rx="0.8" fill="#D59A62" />
          <rect x="15.5" y="25.5" width="9" height="6.5" rx="0.8" fill="#6F94BD" />
        </svg>
      );
    case 'map':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <path
            d="M5 10 L15 7 L25 10 L35 7 L35 30 L25 33 L15 30 L5 33 Z"
            fill="#F4EEDB"
            stroke="#3C3B37"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="15" y1="7" x2="15" y2="30" stroke="#3C3B37" strokeWidth="1.2" opacity="0.5" />
          <line x1="25" y1="10" x2="25" y2="33" stroke="#3C3B37" strokeWidth="1.2" opacity="0.5" />
          <path
            d="M10 25 Q15 15 21 23 T29 19"
            fill="none"
            stroke="#4E7E6C"
            strokeWidth="1.8"
            strokeDasharray="2.4 2.2"
            strokeLinecap="round"
          />
          <circle cx="30" cy="14" r="3.4" fill="#D56C54" stroke="#3C3B37" strokeWidth="1.3" />
          <circle cx="30" cy="14" r="1.2" fill="#FFF8EE" />
        </svg>
      );
    case 'stamp':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <ellipse cx="19" cy="31" rx="10" ry="3.2" fill="none" stroke="#C86852" strokeWidth="1.8" />
          <path
            d="M18 19 C17 14 15 11 19 8 C23 5 27 8 26 12 C25 15 22 17 22 20 Z"
            fill="#C79663"
            stroke="#3C3B37"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect
            x="11"
            y="20"
            width="18"
            height="6"
            rx="2"
            transform="rotate(14 20 23)"
            fill="#9B6E46"
            stroke="#3C3B37"
            strokeWidth="1.5"
          />
          <rect
            x="10.5"
            y="25"
            width="17"
            height="2.6"
            rx="1"
            transform="rotate(14 19 26)"
            fill="#4A3F35"
          />
        </svg>
      );
    case 'stops':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <line x1="11" y1="11" x2="11" y2="29" stroke="#3C3B37" strokeWidth="1.5" />
          <circle cx="11" cy="11" r="3.2" fill="#D56C54" stroke="#3C3B37" strokeWidth="1.4" />
          <circle cx="11" cy="20" r="3.2" fill="#5D8A7B" stroke="#3C3B37" strokeWidth="1.4" />
          <circle cx="11" cy="29" r="3.2" fill="#B5C3A2" stroke="#3C3B37" strokeWidth="1.4" />
          <line x1="18" y1="11" x2="32" y2="11" stroke="#3C3B37" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="18" y1="20" x2="30" y2="20" stroke="#3C3B37" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="18" y1="29" x2="27" y2="29" stroke="#3C3B37" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'gallery':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect
            x="7"
            y="10"
            width="20"
            height="17"
            rx="2"
            transform="rotate(-9 17 18)"
            fill="#FFFFFF"
            stroke="#3C3B37"
            strokeWidth="1.5"
          />
          <rect
            x="12"
            y="12"
            width="21"
            height="19"
            rx="2"
            transform="rotate(4 22 21)"
            fill="#FFFFFF"
            stroke="#3C3B37"
            strokeWidth="1.5"
          />
          <rect
            x="14.5"
            y="14.5"
            width="16"
            height="12"
            transform="rotate(4 22 20)"
            fill="#B7D4DF"
            stroke="#3C3B37"
            strokeWidth="1.1"
          />
          <path d="M14.5 26 L19.5 19.5 L24 24 L27 21 L30 26.5 Z" fill="#638E76" />
          <circle cx="26.5" cy="18" r="1.8" fill="#E8B954" />
        </svg>
      );
    case 'photo':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect
            x="9"
            y="7"
            width="22"
            height="26"
            rx="2.5"
            transform="rotate(6 20 20)"
            fill="#FFFFFF"
            stroke="#3C3B37"
            strokeWidth="1.6"
          />
          <rect
            x="12"
            y="10"
            width="16"
            height="15"
            transform="rotate(6 20 17.5)"
            fill="#BED9E2"
            stroke="#3C3B37"
            strokeWidth="1.2"
          />
          <path d="M11.5 24 L17 17.5 L22 22.5 L25 19.5 L27.5 25.5 Z" fill="#628E76" />
          <circle cx="24" cy="14" r="2" fill="#E8B954" />
        </svg>
      );
    case 'note':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect
            x="8"
            y="7"
            width="21"
            height="26"
            rx="3"
            fill="#F9F4E4"
            stroke="#3C3B37"
            strokeWidth="1.6"
          />
          <line x1="12" y1="13" x2="25" y2="13" stroke="#9B9486" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="12" y1="18" x2="23" y2="18" stroke="#9B9486" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="12" y1="23" x2="20" y2="23" stroke="#9B9486" strokeWidth="1.5" strokeLinecap="round" />
          <path
            d="M22 27 L32 17 L34.5 19.5 L24.5 29.5 L20.5 30.5 Z"
            fill="#6084A5"
            stroke="#3C3B37"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'stickers':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <circle cx="20" cy="20" r="13" fill="#E68A6E" stroke="#3C3B37" strokeWidth="1.5" />
          <rect x="9" y="12" width="11" height="10" rx="2" transform="rotate(-10 14 17)" fill="#F3C355" stroke="#3C3B37" strokeWidth="1.2" />
          <rect x="19" y="10" width="10" height="9" rx="2" transform="rotate(12 24 14)" fill="#78AB8A" stroke="#3C3B37" strokeWidth="1.2" />
          <rect x="12" y="21" width="11" height="9" rx="2" transform="rotate(-6 17 25)" fill="#6C9AC4" stroke="#3C3B37" strokeWidth="1.2" />
          <path d="M25 32 Q31 30 33 24 L26 24 Z" fill="#FAF6EE" stroke="#3C3B37" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
    case 'weather':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <circle cx="17" cy="16" r="6.5" fill="#EBB44A" stroke="#3C3B37" strokeWidth="1.5" />
          <path
            d="M15 29 H29 A5 5 0 0 0 29 19.5 A6.5 6.5 0 0 0 16.5 21 A4.5 4.5 0 0 0 15 29 Z"
            fill="#FFFFFF"
            stroke="#3C3B37"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'quote':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="7" y="9" width="26" height="22" rx="4" fill="#FAF4E6" stroke="#3C3B37" strokeWidth="1.5" />
          <text x="13" y="25" fontFamily="Georgia, serif" fontSize="18" fontWeight="700" fill="#B88746">“</text>
          <line x1="21" y1="18" x2="29" y2="18" stroke="#3C3B37" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="21" y1="23" x2="27" y2="23" stroke="#9B9486" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'ticket':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <path
            d="M6 13 H34 V18 A2.5 2.5 0 0 0 34 23 V28 H6 V23 A2.5 2.5 0 0 0 6 18 Z"
            fill="#F4E9D2"
            stroke="#3C3B37"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="24" y1="14" x2="24" y2="27" stroke="#3C3B37" strokeWidth="1.2" strokeDasharray="2 2" />
          <line x1="11" y1="19" x2="19" y2="19" stroke="#2F6B5D" strokeWidth="2" strokeLinecap="round" />
          <line x1="11" y1="23" x2="17" y2="23" stroke="#9B9486" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'stats':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="8" y="21" width="6" height="11" rx="1.5" fill="#B88746" stroke="#3C3B37" strokeWidth="1.4" />
          <rect x="17" y="13" width="6" height="19" rx="1.5" fill="#2F6B5D" stroke="#3C3B37" strokeWidth="1.4" />
          <rect x="26" y="17" width="6" height="15" rx="1.5" fill="#D56C54" stroke="#3C3B37" strokeWidth="1.4" />
        </svg>
      );
    case 'cover':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="9" y="6" width="22" height="28" rx="3" fill="#23443C" stroke="#3C3B37" strokeWidth="1.5" />
          <rect x="9" y="6" width="5" height="28" rx="1.5" fill="#172F2A" />
          <rect x="17" y="12" width="10" height="8" rx="1.5" fill="none" stroke="#DDB86B" strokeWidth="1.4" />
        </svg>
      );
    case 'index':
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect x="6" y="8" width="14" height="24" rx="2" fill="#FAF6EE" stroke="#3C3B37" strokeWidth="1.4" />
          <rect x="20" y="8" width="14" height="24" rx="2" fill="#FAF6EE" stroke="#3C3B37" strokeWidth="1.4" />
          <line x1="23" y1="14" x2="31" y2="14" stroke="#2F6B5D" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="23" y1="19" x2="30" y2="19" stroke="#9B9486" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="23" y1="24" x2="29" y2="24" stroke="#9B9486" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'auto':
    default:
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <path d="M10 30 L26 14" stroke="#3C3B37" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M26 7 L27.5 11.5 L32 13 L27.5 14.5 L26 19 L24.5 14.5 L20 13 L24.5 11.5 Z" fill="#DDA03A" stroke="#3C3B37" strokeWidth="1.2" />
        </svg>
      );
  }
}
