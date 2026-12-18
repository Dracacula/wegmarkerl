import type { CSSProperties, ReactElement } from 'react';
import {
  STICKER_DEFAULT_ASPECTS,
  STICKER_DEFAULT_COLORS,
  type StickerColorVariant,
  type StickerId,
} from '@/components/book/domain/chapterDocument';

export type StickerCategory = 'tape' | 'travel';

export interface StickerCatalogItem {
  id: StickerId;
  labelKey: string;
  category: StickerCategory;
  defaultAspect: number;
  defaultColorVariant: StickerColorVariant;
}

export interface StickerColorVariantConfig {
  id: StickerColorVariant;
  labelKey: string;
  cssColor: string;
}

export const STICKER_COLOR_VARIANTS: Record<
  StickerColorVariant,
  StickerColorVariantConfig
> = {
  ink: {
    id: 'ink',
    labelKey: 'book.elements.stickers.colors.ink',
    cssColor: 'var(--book-ink)',
  },
  terracotta: {
    id: 'terracotta',
    labelKey: 'book.elements.stickers.colors.terracotta',
    cssColor: 'var(--danger)',
  },
  brass: {
    id: 'brass',
    labelKey: 'book.elements.stickers.colors.brass',
    cssColor: 'var(--walk-accent)',
  },
  forest: {
    id: 'forest',
    labelKey: 'book.elements.stickers.colors.forest',
    cssColor: 'var(--book-green)',
  },
  kraft: {
    id: 'kraft',
    labelKey: 'book.elements.stickers.colors.kraft',
    cssColor: 'var(--walk-ink)',
  },
};

export const STICKER_CATALOG: readonly StickerCatalogItem[] = [
  // Tapes & Pins
  {
    id: 'washi-tape',
    labelKey: 'book.elements.stickers.items.washiTape',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['washi-tape'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['washi-tape'],
  },
  {
    id: 'torn-tape',
    labelKey: 'book.elements.stickers.items.tornTape',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['torn-tape'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['torn-tape'],
  },
  {
    id: 'striped-tape',
    labelKey: 'book.elements.stickers.items.stripedTape',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['striped-tape'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['striped-tape'],
  },
  {
    id: 'dotted-tape',
    labelKey: 'book.elements.stickers.items.dottedTape',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['dotted-tape'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['dotted-tape'],
  },
  {
    id: 'photo-corner',
    labelKey: 'book.elements.stickers.items.photoCorner',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['photo-corner'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['photo-corner'],
  },
  {
    id: 'brass-pin',
    labelKey: 'book.elements.stickers.items.brassPin',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS['brass-pin'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['brass-pin'],
  },
  {
    id: 'paperclip',
    labelKey: 'book.elements.stickers.items.paperclip',
    category: 'tape',
    defaultAspect: STICKER_DEFAULT_ASPECTS.paperclip,
    defaultColorVariant: STICKER_DEFAULT_COLORS.paperclip,
  },
  // Travel & Nature
  {
    id: 'compass-rose',
    labelKey: 'book.elements.stickers.items.compassRose',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['compass-rose'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['compass-rose'],
  },
  {
    id: 'postmark',
    labelKey: 'book.elements.stickers.items.postmark',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS.postmark,
    defaultColorVariant: STICKER_DEFAULT_COLORS.postmark,
  },
  {
    id: 'train-ticket',
    labelKey: 'book.elements.stickers.items.trainTicket',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['train-ticket'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['train-ticket'],
  },
  {
    id: 'sea-shell',
    labelKey: 'book.elements.stickers.items.seaShell',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['sea-shell'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['sea-shell'],
  },
  {
    id: 'mountain-peaks',
    labelKey: 'book.elements.stickers.items.mountainPeaks',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['mountain-peaks'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['mountain-peaks'],
  },
  {
    id: 'pine-tree',
    labelKey: 'book.elements.stickers.items.pineTree',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['pine-tree'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['pine-tree'],
  },
  {
    id: 'sunburst',
    labelKey: 'book.elements.stickers.items.sunburst',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS.sunburst,
    defaultColorVariant: STICKER_DEFAULT_COLORS.sunburst,
  },
  {
    id: 'coffee-cup',
    labelKey: 'book.elements.stickers.items.coffeeCup',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['coffee-cup'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['coffee-cup'],
  },
  {
    id: 'vintage-camera',
    labelKey: 'book.elements.stickers.items.vintageCamera',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['vintage-camera'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['vintage-camera'],
  },
  {
    id: 'luggage-tag',
    labelKey: 'book.elements.stickers.items.luggageTag',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['luggage-tag'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['luggage-tag'],
  },
  {
    id: 'hand-arrow',
    labelKey: 'book.elements.stickers.items.handArrow',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['hand-arrow'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['hand-arrow'],
  },
  {
    id: 'flag-pin',
    labelKey: 'book.elements.stickers.items.flagPin',
    category: 'travel',
    defaultAspect: STICKER_DEFAULT_ASPECTS['flag-pin'],
    defaultColorVariant: STICKER_DEFAULT_COLORS['flag-pin'],
  },
] as const;

export interface StickerGraphicProps {
  stickerId: StickerId;
  colorVariant?: StickerColorVariant;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
}

function renderStickerSvgContent(stickerId: StickerId): {
  viewBox: string;
  body: ReactElement;
} {
  switch (stickerId) {
    case 'washi-tape':
      return {
        viewBox: '0 0 120 40',
        body: (
          <g>
            {/* Translucent washi strip with softly serrated cut ends */}
            <path
              d="M6 7 L114 6 L112 12 L116 17 L112 23 L115 29 L113 34 L7 35 L9 29 L5 23 L9 17 L5 12 Z"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Delicate diagonal paper weave stripes */}
            <g
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1.35"
              strokeLinecap="round"
            >
              <line x1="18" y1="8" x2="11" y2="33" />
              <line x1="30" y1="8" x2="23" y2="33" />
              <line x1="42" y1="8" x2="35" y2="33" />
              <line x1="54" y1="8" x2="47" y2="33" />
              <line x1="66" y1="8" x2="59" y2="33" />
              <line x1="78" y1="8" x2="71" y2="33" />
              <line x1="90" y1="8" x2="83" y2="33" />
              <line x1="102" y1="8" x2="95" y2="33" />
            </g>
            <line
              x1="12"
              y1="11"
              x2="108"
              y2="10.5"
              stroke="currentColor"
              strokeOpacity="0.2"
              strokeWidth="0.9"
              strokeDasharray="3 4"
            />
          </g>
        ),
      };

    case 'torn-tape':
      return {
        viewBox: '0 0 104 40',
        body: (
          <g>
            {/* Hand-torn kraft masking tape silhouette */}
            <path
              d="M9 8 L96 7 L93 11 L98 15 L94 20 L99 24 L94 28 L97 33 L8 34 L12 29 L6 25 L11 20 L7 15 L12 11 Z"
              fill="currentColor"
              fillOpacity="0.25"
              stroke="currentColor"
              strokeOpacity="0.52"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Subtle horizontal masking paper creases */}
            <path
              d="M16 14 Q52 12.5 88 14.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              d="M15 26.5 Q50 28 89 25.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              d="M28 20.5 Q54 19.5 76 20.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        ),
      };

    case 'brass-pin':
      return {
        viewBox: '0 0 48 48',
        body: (
          <g>
            {/* Cast shadow beneath pinhead */}
            <ellipse
              cx="26.5"
              cy="28"
              rx="12.5"
              ry="11.5"
              fill="currentColor"
              fillOpacity="0.16"
            />
            {/* Steel pin needle peeking out */}
            <line
              x1="28"
              y1="28"
              x2="38"
              y2="38"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {/* Machined brass outer disc */}
            <circle
              cx="22"
              cy="22"
              r="12.5"
              fill="currentColor"
              fillOpacity="0.26"
              stroke="currentColor"
              strokeWidth="2"
            />
            {/* Inner recessed ring */}
            <circle
              cx="22"
              cy="22"
              r="7.5"
              fill="currentColor"
              fillOpacity="0.18"
              stroke="currentColor"
              strokeOpacity="0.7"
              strokeWidth="1.2"
            />
            {/* Turned brass highlight arc */}
            <path
              d="M16.5 17.5 A7 7 0 0 1 25.5 15.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.85"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="22" cy="22" r="2.2" fill="currentColor" />
          </g>
        ),
      };

    case 'paperclip':
      return {
        viewBox: '0 0 44 80',
        body: (
          <g>
            {/* Subtle contact shadow */}
            <path
              d="M17.5 22 L17.5 58 A9 9 0 0 0 35.5 58 L35.5 19 A12 12 0 0 0 11.5 19 L11.5 54"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.16"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {/* Wire paperclip */}
            <path
              d="M15.5 24 L15.5 57 A7.5 7.5 0 0 0 30.5 57 L30.5 19 A10.5 10.5 0 0 0 9.5 19 L9.5 54 A13.5 13.5 0 0 0 36.5 54 L36.5 27"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ),
      };

    case 'compass-rose':
      return {
        viewBox: '0 0 80 80',
        body: (
          <g>
            {/* Outer cartographic rings */}
            <circle
              cx="40"
              cy="40"
              r="31"
              fill="currentColor"
              fillOpacity="0.06"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle
              cx="40"
              cy="40"
              r="26"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            {/* Minor ordinal points */}
            <polygon
              points="40,40 54,26 44,44"
              fill="currentColor"
              fillOpacity="0.24"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,40 54,54 36,44"
              fill="currentColor"
              fillOpacity="0.24"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,40 26,54 36,36"
              fill="currentColor"
              fillOpacity="0.24"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,40 26,26 44,36"
              fill="currentColor"
              fillOpacity="0.24"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            {/* Primary N/E/S/W two-tone star needles */}
            <polygon
              points="40,12 45,35 40,40"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,12 35,35 40,40"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,68 35,45 40,40"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="40,68 45,45 40,40"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="68,40 45,45 40,40"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="68,40 45,35 40,40"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="12,40 35,35 40,40"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <polygon
              points="12,40 35,45 40,40"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <circle cx="40" cy="40" r="3" fill="currentColor" />
            {/* Crisp hand-drawn North indicator */}
            <path
              d="M37.3 7.5 L37.3 2.5 L42.7 7.5 L42.7 2.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ),
      };

    case 'train-ticket':
      return {
        viewBox: '0 0 108 60',
        body: (
          <g>
            {/* Notched vintage railway ticket stub */}
            <path
              d="M8 10 H100 V23 A7 7 0 0 0 100 37 V50 H8 V37 A7 7 0 0 0 8 23 Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Inner double frame */}
            <rect
              x="14"
              y="15"
              width="80"
              height="30"
              rx="1.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.55"
              strokeWidth="1.1"
            />
            {/* Perforated stub divider */}
            <line
              x1="74"
              y1="11"
              x2="74"
              y2="49"
              stroke="currentColor"
              strokeOpacity="0.7"
              strokeWidth="1.3"
              strokeDasharray="2.5 2.5"
            />
            {/* Typographic ticket rules */}
            <line
              x1="21"
              y1="23"
              x2="65"
              y2="23"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <line
              x1="21"
              y1="30"
              x2="55"
              y2="30"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line
              x1="21"
              y1="37"
              x2="46"
              y2="37"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            {/* Stub punch & wheel badge */}
            <circle
              cx="84"
              cy="30"
              r="5.5"
              fill="currentColor"
              fillOpacity="0.18"
              stroke="currentColor"
              strokeWidth="1.3"
            />
            <circle cx="84" cy="30" r="1.5" fill="currentColor" />
          </g>
        ),
      };

    case 'sea-shell':
      return {
        viewBox: '0 0 77 70',
        body: (
          <g>
            {/* Scallop shell silhouette */}
            <path
              d="M38.5 56 C30 56 26 52 24 47 C13 44 8 34 11 24 C14 14 25 8 38.5 8 C52 8 63 14 66 24 C69 34 64 44 53 47 C51 52 47 56 38.5 56 Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            {/* Shell hinge base */}
            <path
              d="M27 54 L23 61 H54 L50 54"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            {/* Radiating ribs */}
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            >
              <path d="M38.5 52 V11" />
              <path d="M36 52 C32 39 27 24 23 13" />
              <path d="M41 52 C45 39 50 24 54 13" />
              <path d="M33 51 C24 41 16 31 13 22" />
              <path d="M44 51 C53 41 61 31 64 22" />
            </g>
            {/* Delicate growth arcs */}
            <path
              d="M21 31 Q38.5 24 56 31"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.4"
              strokeWidth="1.1"
              strokeDasharray="2 3"
            />
          </g>
        ),
      };

    case 'mountain-peaks':
      return {
        viewBox: '0 0 105 70',
        body: (
          <g>
            {/* Secondary alpine ridge */}
            <path
              d="M8 58 L32 27 L49 46 L68 16 L97 58 Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Shaded east faces for woodcut depth */}
            <polygon
              points="68,16 77,32 71,34 83,58 97,58"
              fill="currentColor"
              fillOpacity="0.22"
            />
            <polygon
              points="32,27 38,38 33,40 43,58 52,58"
              fill="currentColor"
              fillOpacity="0.18"
            />
            {/* Snow cap ridges */}
            <path
              d="M60 28 L65 31 L69 27 L73 30 L76 28"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M25 36 L29 38.5 L33 35.5 L37 38"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Summit cross */}
            <path
              d="M68 16 V9 M65.5 11.5 H70.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* Contour baseline */}
            <path
              d="M5 58 H100"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M20 63 H85"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.4"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        ),
      };

    case 'pine-tree':
      return {
        viewBox: '0 0 62 80',
        body: (
          <g>
            {/* Layered alpine spruce silhouette */}
            <path
              d="M31 8 L45 28 H37 L49 45 H39 L53 62 H9 L23 45 H13 L25 28 H17 Z"
              fill="currentColor"
              fillOpacity="0.17"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            {/* Right-side woodcut shading */}
            <path
              d="M31 8 L45 28 H37 L49 45 H39 L53 62 H31 Z"
              fill="currentColor"
              fillOpacity="0.14"
            />
            {/* Trunk */}
            <rect
              x="28"
              y="62"
              width="6"
              height="10"
              rx="1"
              fill="currentColor"
              fillOpacity="0.32"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            {/* Ground line */}
            <path
              d="M17 72 H45"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        ),
      };

    case 'sunburst':
      return {
        viewBox: '0 0 80 80',
        body: (
          <g>
            {/* Alternating long and short woodcut rays */}
            <g
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
            >
              <line x1="40" y1="6" x2="40" y2="18" />
              <line x1="40" y1="62" x2="40" y2="74" />
              <line x1="6" y1="40" x2="18" y2="40" />
              <line x1="62" y1="40" x2="74" y2="40" />
              <line x1="16" y1="16" x2="24.5" y2="24.5" />
              <line x1="55.5" y1="55.5" x2="64" y2="64" />
              <line x1="64" y1="16" x2="55.5" y2="24.5" />
              <line x1="24.5" y1="55.5" x2="16" y2="64" />
            </g>
            <g
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeLinecap="round"
              strokeWidth="1.4"
            >
              <line x1="27" y1="10" x2="31" y2="19" />
              <line x1="53" y1="10" x2="49" y2="19" />
              <line x1="70" y1="27" x2="61" y2="31" />
              <line x1="70" y1="53" x2="61" y2="49" />
              <line x1="53" y1="70" x2="49" y2="61" />
              <line x1="27" y1="70" x2="31" y2="61" />
              <line x1="10" y1="53" x2="19" y2="49" />
              <line x1="10" y1="27" x2="19" y2="31" />
            </g>
            {/* Sun disc */}
            <circle
              cx="40"
              cy="40"
              r="15.5"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="2"
            />
            <circle
              cx="40"
              cy="40"
              r="10"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="2 2.5"
            />
          </g>
        ),
      };

    case 'coffee-cup':
      return {
        viewBox: '0 0 77 70',
        body: (
          <g>
            {/* Rising steam curls */}
            <path
              d="M27 21 C24 16 30 13 27 8"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.7"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M38 19 C35 14 41 11 38 6"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.7"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Cup handle */}
            <path
              d="M52 30 H58 A6.5 6.5 0 0 1 58 43 H51"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Cup body */}
            <path
              d="M15 26 H53 V39 C53 49 46 54 34 54 C22 54 15 49 15 39 Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Espresso crema line */}
            <line
              x1="19"
              y1="31"
              x2="49"
              y2="31"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            {/* Saucer */}
            <path
              d="M9 57 Q34 64 59 57"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M20 62 H48"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.5"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </g>
        ),
      };

    case 'vintage-camera':
      return {
        viewBox: '0 0 94 70',
        body: (
          <g>
            {/* Top shutter & advance dials */}
            <rect
              x="16"
              y="14"
              width="12"
              height="6"
              rx="1.5"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M35 20 L40 12 H58 L63 20"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Camera body */}
            <rect
              x="10"
              y="20"
              width="74"
              height="40"
              rx="5"
              fill="currentColor"
              fillOpacity="0.13"
              stroke="currentColor"
              strokeWidth="2"
            />
            {/* Leatherette grip band */}
            <line
              x1="10"
              y1="30"
              x2="84"
              y2="30"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            {/* Viewfinder window */}
            <rect
              x="67"
              y="23"
              width="10"
              height="5"
              rx="1"
              fill="currentColor"
              fillOpacity="0.3"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            {/* Twin-ring rangefinder lens */}
            <circle
              cx="47"
              cy="42"
              r="13.5"
              fill="var(--book-paper, transparent)"
              fillOpacity="0.4"
              stroke="currentColor"
              strokeWidth="2"
            />
            <circle
              cx="47"
              cy="42"
              r="8.5"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M42.5 38.5 A5.5 5.5 0 0 1 49.5 36.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <circle cx="47" cy="42" r="2.2" fill="currentColor" />
          </g>
        ),
      };

    case 'luggage-tag':
      return {
        viewBox: '0 0 116 70',
        body: (
          <g>
            {/* Tie string loop */}
            <path
              d="M17 35 C6 35 4 21 15 21 C22 21 25 27 28 31"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.75"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {/* Chamfered luggage tag body */}
            <path
              d="M27 23 L39 14 H104 A4 4 0 0 1 108 18 V52 A4 4 0 0 1 104 56 H39 L27 47 Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Stitched inner border */}
            <path
              d="M32 25.5 L41 19 H102 V51 H41 L32 44.5 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.1"
              strokeDasharray="3 2.5"
            />
            {/* Brass eyelet grommet */}
            <circle
              cx="42"
              cy="35"
              r="5"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <circle cx="42" cy="35" r="2" fill="none" stroke="currentColor" strokeWidth="1" />
            {/* Ruled address lines */}
            <line
              x1="54"
              y1="28"
              x2="94"
              y2="28"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <line
              x1="54"
              y1="36"
              x2="88"
              y2="36"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <line
              x1="54"
              y1="44"
              x2="78"
              y2="44"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </g>
        ),
      };

    case 'hand-arrow':
      return {
        viewBox: '0 0 108 60',
        body: (
          <g>
            {/* Organic hand-inked curved annotation swoop */}
            <path
              d="M10 44 C28 16, 62 12, 92 28"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Secondary fountain-pen dry ink accent */}
            <path
              d="M15 41 C31 20, 60 16, 86 28"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.3"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeDasharray="6 5"
            />
            {/* Hand-drawn arrowhead */}
            <path
              d="M78 16 L94 29 L75 36"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Small ink dot tail accent */}
            <circle cx="7" cy="48" r="2" fill="currentColor" fillOpacity="0.7" />
          </g>
        ),
      };

    case 'striped-tape':
      return {
        viewBox: '0 0 120 40',
        body: (
          <g>
            <path
              d="M7 8 L113 6 L111 13 L115 19 L111 26 L114 33 L8 34 L10 27 L6 20 L10 13 Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeOpacity="0.48"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <g stroke="currentColor" strokeOpacity="0.62" strokeWidth="4.2">
              <line x1="18" y1="8" x2="10" y2="33" />
              <line x1="32" y1="8" x2="24" y2="33" />
              <line x1="46" y1="7.5" x2="38" y2="33" />
              <line x1="60" y1="7.5" x2="52" y2="33" />
              <line x1="74" y1="7" x2="66" y2="33" />
              <line x1="88" y1="7" x2="80" y2="33" />
              <line x1="102" y1="6.5" x2="94" y2="33" />
            </g>
          </g>
        ),
      };

    case 'dotted-tape':
      return {
        viewBox: '0 0 120 40',
        body: (
          <g>
            <path
              d="M7 8 L113 7 L111 14 L115 20 L111 27 L114 33 L8 34 L10 26 L6 19 L10 13 Z"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeOpacity="0.44"
              strokeWidth="1.15"
              strokeLinejoin="round"
            />
            <g fill="currentColor" fillOpacity="0.58">
              <circle cx="18" cy="14" r="2.1" />
              <circle cx="32" cy="14" r="2.1" />
              <circle cx="46" cy="14" r="2.1" />
              <circle cx="60" cy="14" r="2.1" />
              <circle cx="74" cy="14" r="2.1" />
              <circle cx="88" cy="14" r="2.1" />
              <circle cx="102" cy="14" r="2.1" />
              <circle cx="25" cy="25" r="2.1" />
              <circle cx="39" cy="25" r="2.1" />
              <circle cx="53" cy="25" r="2.1" />
              <circle cx="67" cy="25" r="2.1" />
              <circle cx="81" cy="25" r="2.1" />
              <circle cx="95" cy="25" r="2.1" />
            </g>
          </g>
        ),
      };

    case 'photo-corner':
      return {
        viewBox: '0 0 64 64',
        body: (
          <g>
            <path
              d="M8 10 Q8 8 10 8 L54 8 Q57 8 55 11 L11 55 Q8 57 8 54 Z"
              fill="currentColor"
              fillOpacity="0.82"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M14 14 L43 14 L14 43 Z"
              fill="none"
              stroke="#fffdf7"
              strokeOpacity="0.55"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </g>
        ),
      };

    case 'postmark':
      return {
        viewBox: '0 0 136 80',
        body: (
          <g fill="none" stroke="currentColor" strokeLinecap="round">
            {/* Wavy cancellation lines */}
            <path d="M8 28 Q20 22 32 28 T56 28" strokeWidth="1.7" strokeOpacity="0.72" />
            <path d="M8 38 Q20 32 32 38 T56 38" strokeWidth="1.7" strokeOpacity="0.72" />
            <path d="M8 48 Q20 42 32 48 T56 48" strokeWidth="1.7" strokeOpacity="0.72" />
            <path d="M8 58 Q20 52 32 58 T56 58" strokeWidth="1.7" strokeOpacity="0.72" />
            {/* Double circular postmark ring */}
            <circle cx="92" cy="40" r="30" strokeWidth="2.1" strokeOpacity="0.82" />
            <circle cx="92" cy="40" r="24" strokeWidth="1.2" strokeDasharray="3 2" strokeOpacity="0.7" />
            <circle cx="92" cy="40" r="14" strokeWidth="1.4" strokeOpacity="0.78" />
            {/* Mini globe inside stamp */}
            <ellipse cx="92" cy="40" rx="6.5" ry="14" strokeWidth="1.1" strokeOpacity="0.7" />
            <line x1="78" y1="40" x2="106" y2="40" strokeWidth="1.1" strokeOpacity="0.7" />
            <path d="M81 33 Q92 36 103 33" strokeWidth="1" strokeOpacity="0.65" />
            <path d="M81 47 Q92 44 103 47" strokeWidth="1" strokeOpacity="0.65" />
          </g>
        ),
      };

    case 'flag-pin':
      return {
        viewBox: '0 0 60 72',
        body: (
          <g>
            {/* Pin shaft */}
            <line
              x1="22"
              y1="10"
              x2="14"
              y2="64"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Pin head */}
            <circle cx="22.5" cy="9.5" r="3.2" fill="currentColor" />
            {/* Pennant flag */}
            <path
              d="M22 14 L52 21 L44 30 L50 39 L18 33 Z"
              fill="currentColor"
              fillOpacity="0.82"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M23 20 L42 24.5"
              stroke="#fffdf7"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        ),
      };
  }
}

export function StickerGraphic({
  stickerId,
  colorVariant,
  className,
  style,
  'aria-label': ariaLabel,
}: StickerGraphicProps) {
  const resolvedVariant: StickerColorVariant =
    colorVariant ?? STICKER_DEFAULT_COLORS[stickerId];
  const colorConfig = STICKER_COLOR_VARIANTS[resolvedVariant];
  const { viewBox, body } = renderStickerSvgContent(stickerId);

  return (
    <svg
      viewBox={viewBox}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ color: colorConfig.cssColor, ...style }}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      focusable="false"
    >
      {body}
    </svg>
  );
}
