import type { JournalResponseDto } from '@/lib/types';
import {
  parseJournalDocument,
  serializeJournalDocument,
  type JournalElement,
} from './journalDocument';

// Local copies of the removed server cover types; this old UI is deleted with the book rewrite.
export type JournalCoverColor = 'forest' | 'burgundy' | 'navy' | 'linen';
export type JournalCoverEmblem = 'compass' | 'globe' | 'anchor' | 'mountains' | 'sailboat';

export interface JournalBookCoverDto {
  coverColor: JournalCoverColor;
  emblem: JournalCoverEmblem;
  title: string;
  subtitle: string;
  coverPhotoAttachmentId: string | null;
  goldFoil: boolean;
  embossed: boolean;
  updatedAt?: string | null;
}

export type SaveJournalCoverRequest = Omit<JournalBookCoverDto, 'updatedAt'>;

export type LegacyJournalResponse = JournalResponseDto & {
  cover?: JournalBookCoverDto | null;
};

export type BookStylePreset = 'archival' | 'editorial' | 'field' | 'keepsake';

export type ExtendedCoverColor =
  | JournalCoverColor
  | 'charcoal'
  | 'ochre'
  | 'terracotta'
  | 'slate';

export type SpineBandColor =
  | 'match'
  | 'none'
  | 'charcoal'
  | 'forest'
  | 'burgundy'
  | 'navy'
  | 'leather'
  | 'linen';

export type FoilAccentColor = 'gold' | 'silver' | 'copper' | 'ivory' | 'ink';

export type BookmarkRibbonColor =
  | 'ochre'
  | 'crimson'
  | 'forest'
  | 'navy'
  | 'slate'
  | 'none';

export type BookPaperTone = 'ivory' | 'cotton' | 'sandstone' | 'slate';

export type BookPaperPattern = 'cotton' | 'dot-grid' | 'ruled' | 'laid';

export type CoverPlateStyle = 'plate' | 'frame' | 'none';

export type CoverMetadataLayout = 'ledger' | 'inline' | 'none';

export type ExtendedCoverEmblem = JournalCoverEmblem | 'monogram' | 'none';

export type FrontPage1Layout = 'classic' | 'editorial' | 'colophon' | 'scrapbook';

export type FrontPage2Layout = 'ruled' | 'grid' | 'timeline' | 'ledger';

export interface HardcoverDesign {
  stylePreset: BookStylePreset;
  coverColor: ExtendedCoverColor;
  spineColor: SpineBandColor;
  accentColor: FoilAccentColor;
  ribbonColor: BookmarkRibbonColor;
  paperTone: BookPaperTone;
  paperPattern: BookPaperPattern;
  plateStyle: CoverPlateStyle;
  emblem: ExtendedCoverEmblem;
  monogram: string;
  coverPhotoAttachmentId: string | null;
  title: string;
  subtitle: string;
  authorName: string;
  spineText: string;
  showYearBadge: boolean;
  metadataLayout: CoverMetadataLayout;
  goldFoil: boolean;
  embossed: boolean;
  showContours: boolean;
}

export interface Page1AuthorDesign {
  layout: FrontPage1Layout;
  heading: string;
  authorName: string;
  dedication: string;
  showStats: boolean;
  showEmblem: boolean;
  photoAttachmentId: string | null;
  elements: JournalElement[];
}

export interface Page2IndexDesign {
  layout: FrontPage2Layout;
  heading: string;
  subtitle: string;
  showDates: boolean;
  showCountries: boolean;
  showStopCounts: boolean;
  showThumbnails: boolean;
  showPageNumbers: boolean;
  showDottedLeaders: boolean;
  elements: JournalElement[];
}

export interface BookDesignState {
  cover: HardcoverDesign;
  page1: Page1AuthorDesign;
  page2: Page2IndexDesign;
}

export interface ClothPalette {
  id: ExtendedCoverColor;
  bg: string;
  bgDark: string;
  edge: string;
  inkOnCloth: string;
  mutedOnCloth: string;
  plateBg: string;
  plateInk: string;
  isLight: boolean;
}

export const COVER_CLOTH_PALETTES: Record<ExtendedCoverColor, ClothPalette> = {
  forest: {
    id: 'forest',
    bg: '#1B4D3E',
    bgDark: '#13382D',
    edge: '#0E2921',
    inkOnCloth: '#F6EFE0',
    mutedOnCloth: 'rgba(246, 239, 224, 0.72)',
    plateBg: '#F6F1E5',
    plateInk: '#1A2B24',
    isLight: false,
  },
  burgundy: {
    id: 'burgundy',
    bg: '#5B2331',
    bgDark: '#441924',
    edge: '#2F1018',
    inkOnCloth: '#F8EFE6',
    mutedOnCloth: 'rgba(248, 239, 230, 0.72)',
    plateBg: '#F8F2E8',
    plateInk: '#2F171D',
    isLight: false,
  },
  navy: {
    id: 'navy',
    bg: '#1C304A',
    bgDark: '#132236',
    edge: '#0B1624',
    inkOnCloth: '#F2F4F8',
    mutedOnCloth: 'rgba(242, 244, 248, 0.72)',
    plateBg: '#F5F3EC',
    plateInk: '#162538',
    isLight: false,
  },
  linen: {
    id: 'linen',
    bg: '#DED4C0',
    bgDark: '#C9BEA8',
    edge: '#9E927B',
    inkOnCloth: '#24221E',
    mutedOnCloth: 'rgba(36, 34, 30, 0.68)',
    plateBg: '#FAF7F0',
    plateInk: '#1E2428',
    isLight: true,
  },
  charcoal: {
    id: 'charcoal',
    bg: '#262B30',
    bgDark: '#1A1E22',
    edge: '#111417',
    inkOnCloth: '#F2EFE9',
    mutedOnCloth: 'rgba(242, 239, 233, 0.70)',
    plateBg: '#F5F2EB',
    plateInk: '#1C2024',
    isLight: false,
  },
  ochre: {
    id: 'ochre',
    bg: '#8C6226',
    bgDark: '#6E4B1B',
    edge: '#4D3411',
    inkOnCloth: '#FCF7EC',
    mutedOnCloth: 'rgba(252, 247, 236, 0.76)',
    plateBg: '#FAF6EC',
    plateInk: '#2E2110',
    isLight: false,
  },
  terracotta: {
    id: 'terracotta',
    bg: '#8B4232',
    bgDark: '#6E3225',
    edge: '#4B2017',
    inkOnCloth: '#FBF3EC',
    mutedOnCloth: 'rgba(251, 243, 236, 0.74)',
    plateBg: '#FAF4EC',
    plateInk: '#311A14',
    isLight: false,
  },
  slate: {
    id: 'slate',
    bg: '#3B4D59',
    bgDark: '#2B3A44',
    edge: '#1B252C',
    inkOnCloth: '#F2F5F7',
    mutedOnCloth: 'rgba(242, 245, 247, 0.72)',
    plateBg: '#F5F4EE',
    plateInk: '#1E2B33',
    isLight: false,
  },
};

export const SPINE_BAND_HEX: Record<Exclude<SpineBandColor, 'match' | 'none'>, string> = {
  charcoal: '#1D2226',
  forest: '#143A2F',
  burgundy: '#461A25',
  navy: '#142338',
  leather: '#5C3A21',
  linen: '#CFC4AE',
};

export const FOIL_ACCENT_PALETTES: Record<
  FoilAccentColor,
  { solid: string; gradient: string; subtle: string }
> = {
  gold: {
    solid: '#D6B15E',
    gradient: 'linear-gradient(135deg, #E8CB7D 0%, #C4973D 50%, #F0D998 100%)',
    subtle: 'rgba(214, 177, 94, 0.42)',
  },
  silver: {
    solid: '#C9D1D9',
    gradient: 'linear-gradient(135deg, #E4E9EE 0%, #A9B4BF 52%, #ECEFF2 100%)',
    subtle: 'rgba(201, 209, 217, 0.42)',
  },
  copper: {
    solid: '#C98359',
    gradient: 'linear-gradient(135deg, #E0A079 0%, #A9623A 50%, #E7B08C 100%)',
    subtle: 'rgba(201, 131, 89, 0.42)',
  },
  ivory: {
    solid: '#F5EFE2',
    gradient: 'linear-gradient(135deg, #FAF6EC 0%, #E4DAC4 100%)',
    subtle: 'rgba(245, 239, 226, 0.42)',
  },
  ink: {
    solid: '#1E262C',
    gradient: 'linear-gradient(135deg, #2D3840 0%, #161D22 100%)',
    subtle: 'rgba(30, 38, 44, 0.34)',
  },
};

export const RIBBON_PALETTES: Record<
  Exclude<BookmarkRibbonColor, 'none'>,
  { base: string; top: string; mid: string; bottom: string }
> = {
  ochre: {
    base: '#C77A17',
    top: '#DC932A',
    mid: '#BD7011',
    bottom: '#A25C0A',
  },
  crimson: {
    base: '#9B2C32',
    top: '#B53B41',
    mid: '#8F242A',
    bottom: '#731A1F',
  },
  forest: {
    base: '#1B5E4B',
    top: '#24735C',
    mid: '#185241',
    bottom: '#123F32',
  },
  navy: {
    base: '#203A5C',
    top: '#2B4C76',
    mid: '#1C3350',
    bottom: '#14253B',
  },
  slate: {
    base: '#4C5B66',
    top: '#607280',
    mid: '#44525C',
    bottom: '#344048',
  },
};

export interface PaperToneTokens {
  id: BookPaperTone;
  paper: string;
  paperEdge: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  rule: string;
  isDarkPaper: boolean;
}

export function resolvePaperToneTokens(
  tone: BookPaperTone,
  appIsDark: boolean
): PaperToneTokens {
  if (tone === 'slate' || (appIsDark && tone === 'ivory')) {
    if (tone === 'slate') {
      return {
        id: 'slate',
        paper: '#1A232A',
        paperEdge: '#293742',
        inkPrimary: '#EAEFF2',
        inkSecondary: '#B5C5CF',
        inkMuted: '#889CA8',
        rule: 'rgba(234, 239, 242, 0.10)',
        isDarkPaper: true,
      };
    }
    return {
      id: 'ivory',
      paper: '#192228',
      paperEdge: '#28353E',
      inkPrimary: '#E8EDF0',
      inkSecondary: '#B0C1CB',
      inkMuted: '#8497A3',
      rule: 'rgba(232, 237, 240, 0.09)',
      isDarkPaper: true,
    };
  }

  switch (tone) {
    case 'cotton':
      return {
        id: 'cotton',
        paper: '#FCFBF8',
        paperEdge: '#E8E4DA',
        inkPrimary: '#16222B',
        inkSecondary: '#3E515D',
        inkMuted: '#5F707D',
        rule: 'rgba(22, 34, 43, 0.08)',
        isDarkPaper: false,
      };
    case 'sandstone':
      return {
        id: 'sandstone',
        paper: '#F3EBDC',
        paperEdge: '#DFD2BA',
        inkPrimary: '#241D15',
        inkSecondary: '#4E4133',
        inkMuted: '#736352',
        rule: 'rgba(36, 29, 21, 0.095)',
        isDarkPaper: false,
      };
    case 'ivory':
    default:
      return {
        id: 'ivory',
        paper: '#FBF8F1',
        paperEdge: '#E6DFCE',
        inkPrimary: '#15222B',
        inkSecondary: '#3C505C',
        inkMuted: '#5A6B78',
        rule: 'rgba(21, 34, 43, 0.085)',
        isDarkPaper: false,
      };
  }
}

export const BOOK_STYLE_PRESETS: Record<
  BookStylePreset,
  Partial<HardcoverDesign>
> = {
  archival: {
    stylePreset: 'archival',
    plateStyle: 'plate',
    spineColor: 'charcoal',
    metadataLayout: 'ledger',
    paperTone: 'ivory',
    paperPattern: 'cotton',
    showContours: true,
    goldFoil: true,
    embossed: false,
  },
  editorial: {
    stylePreset: 'editorial',
    plateStyle: 'frame',
    spineColor: 'match',
    metadataLayout: 'inline',
    paperTone: 'cotton',
    paperPattern: 'cotton',
    showContours: false,
    goldFoil: true,
    embossed: false,
  },
  field: {
    stylePreset: 'field',
    plateStyle: 'none',
    spineColor: 'leather',
    metadataLayout: 'inline',
    paperTone: 'sandstone',
    paperPattern: 'dot-grid',
    showContours: true,
    goldFoil: false,
    embossed: true,
  },
  keepsake: {
    stylePreset: 'keepsake',
    plateStyle: 'frame',
    spineColor: 'match',
    metadataLayout: 'ledger',
    paperTone: 'ivory',
    paperPattern: 'laid',
    showContours: false,
    goldFoil: true,
    embossed: false,
  },
};

export function createDefaultBookDesign(
  serverCover?: JournalBookCoverDto | null
): BookDesignState {
  return {
    cover: {
      stylePreset: 'archival',
      coverColor: (serverCover?.coverColor as ExtendedCoverColor) ?? 'forest',
      spineColor: 'charcoal',
      accentColor: 'gold',
      ribbonColor: 'ochre',
      paperTone: 'ivory',
      paperPattern: 'cotton',
      plateStyle: 'plate',
      emblem: (serverCover?.emblem as ExtendedCoverEmblem) ?? 'compass',
      monogram: '',
      coverPhotoAttachmentId: serverCover?.coverPhotoAttachmentId ?? null,
      title: serverCover?.title ?? '',
      subtitle: serverCover?.subtitle ?? '',
      authorName: '',
      spineText: '',
      showYearBadge: true,
      metadataLayout: 'ledger',
      goldFoil: serverCover?.goldFoil ?? true,
      embossed: serverCover?.embossed ?? false,
      showContours: true,
    },
    page1: {
      layout: 'classic',
      heading: '',
      authorName: '',
      dedication: '',
      showStats: true,
      showEmblem: true,
      photoAttachmentId: null,
      elements: [],
    },
    page2: {
      layout: 'ruled',
      heading: '',
      subtitle: '',
      showDates: true,
      showCountries: true,
      showStopCounts: true,
      showThumbnails: false,
      showPageNumbers: true,
      showDottedLeaders: true,
      elements: [],
    },
  };
}

const STORAGE_KEY_PREFIX = 'journal.bookDesign.v2';

function getStorageKey(userId?: string | null): string {
  return userId ? `${STORAGE_KEY_PREFIX}:${userId}` : STORAGE_KEY_PREFIX;
}

function normalizeFrontMatterElements(raw: unknown): JournalElement[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const wrapped = JSON.stringify({
    version: 1,
    generatedDayKeys: [],
    pages: [{ id: 'front', elements: raw }],
  });
  const parsed = parseJournalDocument(wrapped);
  return parsed.pages[0]?.elements ?? [];
}

function serializeFrontMatterElements(elements: JournalElement[]): JournalElement[] {
  if (elements.length === 0) return [];
  const serialized = serializeJournalDocument({
    version: 1,
    generatedDayKeys: [],
    pages: [{ id: 'front', elements }],
  });
  const parsed = parseJournalDocument(serialized);
  return parsed.pages[0]?.elements ?? [];
}

export function loadStoredBookDesign(
  serverCover: JournalBookCoverDto | null | undefined,
  userId?: string | null
): BookDesignState {
  const base = createDefaultBookDesign(serverCover);
  if (typeof window === 'undefined') return base;

  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<BookDesignState>;
    const mergedCover: HardcoverDesign = {
      ...base.cover,
      ...(parsed.cover ?? {}),
      // Authoritative backend fields win when explicitly populated on the server
      title: serverCover?.title ?? parsed.cover?.title ?? base.cover.title,
      subtitle:
        serverCover?.subtitle ?? parsed.cover?.subtitle ?? base.cover.subtitle,
      coverPhotoAttachmentId:
        serverCover !== undefined
          ? (serverCover?.coverPhotoAttachmentId ?? null)
          : (parsed.cover?.coverPhotoAttachmentId ?? null),
      goldFoil: serverCover?.goldFoil ?? parsed.cover?.goldFoil ?? base.cover.goldFoil,
      embossed: serverCover?.embossed ?? parsed.cover?.embossed ?? base.cover.embossed,
    };

    const mergedPage1: Page1AuthorDesign = {
      ...base.page1,
      ...(parsed.page1 ?? {}),
      elements: normalizeFrontMatterElements(parsed.page1?.elements),
    };

    const mergedPage2: Page2IndexDesign = {
      ...base.page2,
      ...(parsed.page2 ?? {}),
      elements: normalizeFrontMatterElements(parsed.page2?.elements),
    };

    return {
      cover: mergedCover,
      page1: mergedPage1,
      page2: mergedPage2,
    };
  } catch {
    return base;
  }
}

export function persistStoredBookDesign(
  design: BookDesignState,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: BookDesignState = {
      cover: design.cover,
      page1: {
        ...design.page1,
        elements: serializeFrontMatterElements(design.page1.elements),
      },
      page2: {
        ...design.page2,
        elements: serializeFrontMatterElements(design.page2.elements),
      },
    };
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

const SERVER_COVER_COLORS = new Set<JournalCoverColor>([
  'forest',
  'burgundy',
  'navy',
  'linen',
]);

const SERVER_COVER_EMBLEMS = new Set<JournalCoverEmblem>([
  'compass',
  'globe',
  'anchor',
  'mountains',
  'sailboat',
]);

export function toServerCoverRequest(
  cover: HardcoverDesign
): SaveJournalCoverRequest {
  const coverColor: JournalCoverColor = SERVER_COVER_COLORS.has(
    cover.coverColor as JournalCoverColor
  )
    ? (cover.coverColor as JournalCoverColor)
    : cover.coverColor === 'ochre' || cover.coverColor === 'terracotta'
      ? 'burgundy'
      : cover.coverColor === 'slate' || cover.coverColor === 'charcoal'
        ? 'navy'
        : 'forest';

  const emblem: JournalCoverEmblem = SERVER_COVER_EMBLEMS.has(
    cover.emblem as JournalCoverEmblem
  )
    ? (cover.emblem as JournalCoverEmblem)
    : 'compass';

  return {
    coverColor,
    emblem,
    title: cover.title.slice(0, 80),
    subtitle: cover.subtitle.slice(0, 80),
    coverPhotoAttachmentId: cover.coverPhotoAttachmentId,
    goldFoil: cover.goldFoil,
    embossed: cover.embossed,
  };
}
