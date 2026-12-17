import type React from 'react';
import {
  COVER_CLOTH_PALETTES,
  FOIL_ACCENT_PALETTES,
  resolvePaperToneTokens,
  type BookPaperPattern,
  type BookStylePreset,
  type HardcoverDesign,
} from './bookDesign';

export interface InnerBookTheme {
  preset: BookStylePreset;
  pattern: BookPaperPattern;
  isDarkPaper: boolean;
  /** Primary page background color. */
  paperBg: string;
  /** Slightly warmer/deeper paper tone for nested keepsakes and cards. */
  paperWarm: string;
  /** Stacked page-deck edge stripe palette matched to current paper tone. */
  deckBase: string;
  deckStripe: string;
  deckHighlight: string;
  /** Layered CSS background-image + background-size for the page surface. */
  surfaceImage: string;
  surfaceSize: string;
  /** Distinct endpaper / flyleaf styling for Pages 1–2. */
  endpaperBg: string;
  endpaperPattern: string;
  /** Accent metallic / ink color for corner ornaments and hairlines. */
  ornamentColor: string;
  /** Frame treatment applied to chapter pages. */
  frameStyle: 'double-archival' | 'editorial-hairline' | 'field-ticks' | 'keepsake-rosette';
  /** Chapter header typographic style. */
  headerStyle: 'classic-serif' | 'editorial-italic' | 'field-mono' | 'keepsake-serif';
  /** Folio numeral decoration. */
  folioStyle: 'diamond' | 'minimal' | 'bracketed' | 'italic';
  /** CSS variables scoped onto the open book container. */
  cssVars: React.CSSProperties;
}

/**
 * Tactile woven cotton-rag fiber SVG (warm, crisp, distinct from legacy flat noise).
 */
function buildCottonFiberSvg(dark: boolean): string {
  const stroke = dark ? '%23FFFFFF' : '%234A3C28';
  const op1 = dark ? '0.032' : '0.038';
  const op2 = dark ? '0.022' : '0.026';
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='${stroke}' stroke-linecap='round'%3E%3Cpath d='M4 12h18M42 8h22M74 18h14M10 34h26M56 30h19M2 56h15M32 52h28M72 58h18M14 78h24M52 74h20M80 86h12' stroke-opacity='${op1}' stroke-width='0.7'/%3E%3Cpath d='M16 4v14M64 14v16M28 42v18M84 36v14M12 68v18M48 64v16M70 74v14' stroke-opacity='${op2}' stroke-width='0.55'/%3E%3C/g%3E%3C/svg%3E")`;
}

/**
 * Fine bookbinder laid-paper horizontal wire & chain lines.
 */
function buildLaidPaperImage(dark: boolean): { image: string; size: string } {
  const wire = dark ? 'rgba(255,250,240,0.038)' : 'rgba(92,72,44,0.055)';
  const chain = dark ? 'rgba(255,250,240,0.022)' : 'rgba(92,72,44,0.035)';
  return {
    image: `repeating-linear-gradient(180deg, transparent 0px, transparent 5px, ${wire} 5px, ${wire} 6px), repeating-linear-gradient(90deg, transparent 0px, transparent 47px, ${chain} 47px, ${chain} 48px)`,
    size: '48px 6px, 48px 100%',
  };
}

/**
 * Crisp 18px expedition notebook dot-grid.
 */
function buildDotGridImage(dark: boolean): { image: string; size: string } {
  const dot = dark ? 'rgba(218,232,240,0.16)' : 'rgba(34,54,48,0.18)';
  return {
    image: `radial-gradient(circle, ${dot} 1px, transparent 1.15px)`,
    size: '18px 18px',
  };
}

/**
 * Editorial ruled ledger lines (24px rhythm + subtle vertical margin rule).
 */
function buildRuledPaperImage(dark: boolean): { image: string; size: string } {
  const rule = dark ? 'rgba(220,232,240,0.085)' : 'rgba(36,52,64,0.095)';
  const margin = dark ? 'rgba(214,154,92,0.16)' : 'rgba(184,96,68,0.18)';
  return {
    image: `linear-gradient(90deg, transparent 31px, ${margin} 31px, ${margin} 32px, transparent 32px), repeating-linear-gradient(180deg, transparent 0px, transparent 23px, ${rule} 23px, ${rule} 24px)`,
    size: '100% 100%, 100% 24px',
  };
}

/**
 * Subtle geometric blind-embossed endpaper motif for Pages 1–2.
 */
function buildEndpaperMotif(dark: boolean): string {
  const stroke = dark ? '%23E8DFCE' : '%234D412E';
  const op = dark ? '0.05' : '0.055';
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'%3E%3Cg fill='none' stroke='${stroke}' stroke-opacity='${op}' stroke-width='0.75'%3E%3Cpath d='M32 6L58 32L32 58L6 32Z'/%3E%3Ccircle cx='32' cy='32' r='6'/%3E%3Cpath d='M0 32h6M58 32h6M32 0v6M32 58v6'/%3E%3C/g%3E%3C/svg%3E")`;
}

/**
 * Resolves the complete inner-book visual identity from cover design + theme mode.
 * Every BookStylePreset and BookPaperPattern visibly transforms the open spread.
 */
export function resolveInnerBookTheme(
  coverDesign: HardcoverDesign,
  appIsDark: boolean
): InnerBookTheme {
  const paperTokens = resolvePaperToneTokens(coverDesign.paperTone, appIsDark);
  const cloth =
    COVER_CLOTH_PALETTES[coverDesign.coverColor] ?? COVER_CLOTH_PALETTES.forest;
  const foil =
    FOIL_ACCENT_PALETTES[coverDesign.accentColor] ?? FOIL_ACCENT_PALETTES.gold;

  const dark = paperTokens.isDarkPaper;
  const pattern: BookPaperPattern = coverDesign.paperPattern ?? 'cotton';
  const preset: BookStylePreset = coverDesign.stylePreset ?? 'archival';

  // Rich paper palette tuned per tone (clean deck edges + subtle warm card surface)
  const toneExtras = (() => {
    if (dark) {
      return {
        paperWarm: '#202B33',
        deckBase: '#232F38',
        deckStripe: '#141C22',
        deckHighlight: '#31414D',
        endpaperBg: '#161F26',
        ruleStrong: 'rgba(234, 239, 242, 0.18)',
      };
    }
    switch (coverDesign.paperTone) {
      case 'cotton':
        return {
          paperWarm: '#F5F3EE',
          deckBase: '#ECE9E1',
          deckStripe: '#D9D5CA',
          deckHighlight: '#FAF9F6',
          endpaperBg: '#F6F4EE',
          ruleStrong: 'rgba(22, 34, 43, 0.16)',
        };
      case 'sandstone':
        return {
          paperWarm: '#EBE0CC',
          deckBase: '#E5D8C1',
          deckStripe: '#CEBE9F',
          deckHighlight: '#F4ECDC',
          endpaperBg: '#EFE5D3',
          ruleStrong: 'rgba(46, 36, 24, 0.18)',
        };
      case 'ivory':
      default:
        return {
          paperWarm: '#F4EDE0',
          deckBase: '#EBE3D2',
          deckStripe: '#D7CCB6',
          deckHighlight: '#F9F5EB',
          endpaperBg: '#F6EFE2',
          ruleStrong: 'rgba(30, 38, 44, 0.16)',
        };
    }
  })();

  let surfaceImage: string;
  let surfaceSize: string;

  switch (pattern) {
    case 'dot-grid': {
      const dg = buildDotGridImage(dark);
      surfaceImage = `${dg.image}, ${buildCottonFiberSvg(dark)}`;
      surfaceSize = `${dg.size}, 96px 96px`;
      break;
    }
    case 'ruled': {
      const rl = buildRuledPaperImage(dark);
      surfaceImage = `${rl.image}, ${buildCottonFiberSvg(dark)}`;
      surfaceSize = `${rl.size}, 96px 96px`;
      break;
    }
    case 'laid': {
      const ld = buildLaidPaperImage(dark);
      surfaceImage = `${ld.image}, ${buildCottonFiberSvg(dark)}`;
      surfaceSize = `${ld.size}, 96px 96px`;
      break;
    }
    case 'cotton':
    default: {
      surfaceImage = buildCottonFiberSvg(dark);
      surfaceSize = '96px 96px';
      break;
    }
  }

  const presetMap: Record<
    BookStylePreset,
    {
      frameStyle: InnerBookTheme['frameStyle'];
      headerStyle: InnerBookTheme['headerStyle'];
      folioStyle: InnerBookTheme['folioStyle'];
    }
  > = {
    archival: {
      frameStyle: 'double-archival',
      headerStyle: 'classic-serif',
      folioStyle: 'diamond',
    },
    editorial: {
      frameStyle: 'editorial-hairline',
      headerStyle: 'editorial-italic',
      folioStyle: 'minimal',
    },
    field: {
      frameStyle: 'field-ticks',
      headerStyle: 'field-mono',
      folioStyle: 'bracketed',
    },
    keepsake: {
      frameStyle: 'keepsake-rosette',
      headerStyle: 'keepsake-serif',
      folioStyle: 'italic',
    },
  };

  const chosen = presetMap[preset] ?? presetMap.archival;

  const cssVars: React.CSSProperties = {
    ['--journal-paper' as string]: paperTokens.paper,
    ['--journal-paper-warm' as string]: toneExtras.paperWarm,
    ['--journal-paper-edge' as string]: paperTokens.paperEdge,
    ['--journal-paper-surface' as string]: surfaceImage,
    ['--journal-paper-surface-size' as string]: surfaceSize,
    ['--journal-deck-base' as string]: toneExtras.deckBase,
    ['--journal-deck-stripe' as string]: toneExtras.deckStripe,
    ['--journal-deck-highlight' as string]: toneExtras.deckHighlight,
    ['--journal-rule' as string]: paperTokens.rule,
    ['--journal-rule-strong' as string]: toneExtras.ruleStrong,
    ['--journal-ornament' as string]: foil.subtle,
    ['--journal-endpaper-bg' as string]: toneExtras.endpaperBg,
    ['--ink-primary' as string]: paperTokens.inkPrimary,
    ['--ink-secondary' as string]: paperTokens.inkSecondary,
    ['--ink-muted' as string]: paperTokens.inkMuted,
    ['--journal-cover' as string]: appIsDark ? cloth.bgDark : cloth.bg,
    ['--journal-cover-edge' as string]: cloth.edge,
  };

  return {
    preset,
    pattern,
    isDarkPaper: dark,
    paperBg: paperTokens.paper,
    paperWarm: toneExtras.paperWarm,
    deckBase: toneExtras.deckBase,
    deckStripe: toneExtras.deckStripe,
    deckHighlight: toneExtras.deckHighlight,
    surfaceImage,
    surfaceSize,
    endpaperBg: toneExtras.endpaperBg,
    endpaperPattern: buildEndpaperMotif(dark),
    ornamentColor: foil.solid,
    frameStyle: chosen.frameStyle,
    headerStyle: chosen.headerStyle,
    folioStyle: chosen.folioStyle,
    cssVars,
  };
}
