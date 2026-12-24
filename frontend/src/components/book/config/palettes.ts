export type ArchivalInkId = 'terracotta' | 'forest' | 'navy' | 'brass' | 'charcoal';

export interface ArchivalInkSpec {
  readonly id: ArchivalInkId;
  readonly labelKey: string;
  readonly lightColor: string;
  readonly darkColor: string;
  readonly swatchHex: string;
}

export const ARCHIVAL_INK_PALETTE: readonly ArchivalInkSpec[] = [
  {
    id: 'terracotta',
    labelKey: 'book.elements.ink.terracotta',
    lightColor: '#9E3D28',
    darkColor: '#E5947B',
    swatchHex: '#B64B32',
  },
  {
    id: 'forest',
    labelKey: 'book.elements.ink.forest',
    lightColor: '#1B5E4B',
    darkColor: '#7CC6AF',
    swatchHex: '#1B5E4B',
  },
  {
    id: 'navy',
    labelKey: 'book.elements.ink.navy',
    lightColor: '#1F3E66',
    darkColor: '#8FB2DF',
    swatchHex: '#1F3E66',
  },
  {
    id: 'brass',
    labelKey: 'book.elements.ink.brass',
    lightColor: '#8C6826',
    darkColor: '#E0BE74',
    swatchHex: '#B48834',
  },
  {
    id: 'charcoal',
    labelKey: 'book.elements.ink.charcoal',
    lightColor: '#2E2B25',
    darkColor: '#D6D0C4',
    swatchHex: '#3A362E',
  },
] as const;

export const ARCHIVAL_INK_IDS = ARCHIVAL_INK_PALETTE.map((ink) => ink.id);

export function resolveArchivalInk(
  inkId: string | undefined,
  isDark: boolean
): ArchivalInkSpec & { readonly resolvedColor: string } {
  const spec =
    ARCHIVAL_INK_PALETTE.find((item) => item.id === inkId) ?? ARCHIVAL_INK_PALETTE[0];
  return {
    ...spec,
    resolvedColor: isDark ? spec.darkColor : spec.lightColor,
  };
}

export type NotePaperTintId = 'yellow' | 'sage' | 'rose' | 'sky' | 'cream' | 'kraft';

export interface NotePaperTintSpec {
  readonly id: NotePaperTintId;
  readonly labelKey: string;
  readonly bgHex: string;
  readonly borderHex: string;
  readonly textHex: string;
  readonly mutedTextHex: string;
}

export const NOTE_PAPER_TINTS: readonly NotePaperTintSpec[] = [
  {
    id: 'yellow',
    labelKey: 'book.elements.tint.yellow',
    bgHex: '#FAF0B5',
    borderHex: 'rgba(138, 114, 34, 0.24)',
    textHex: '#2A2516',
    mutedTextHex: '#594D26',
  },
  {
    id: 'sage',
    labelKey: 'book.elements.tint.sage',
    bgHex: '#DCECD9',
    borderHex: 'rgba(42, 92, 58, 0.22)',
    textHex: '#1E2D22',
    mutedTextHex: '#3E5B45',
  },
  {
    id: 'rose',
    labelKey: 'book.elements.tint.rose',
    bgHex: '#F7DCD9',
    borderHex: 'rgba(146, 62, 58, 0.22)',
    textHex: '#321E1D',
    mutedTextHex: '#6E3F3C',
  },
  {
    id: 'sky',
    labelKey: 'book.elements.tint.sky',
    bgHex: '#D9EAF7',
    borderHex: 'rgba(45, 92, 134, 0.22)',
    textHex: '#1B2835',
    mutedTextHex: '#3B5670',
  },
  {
    id: 'cream',
    labelKey: 'book.elements.tint.cream',
    bgHex: '#F8F3E6',
    borderHex: 'rgba(122, 106, 78, 0.24)',
    textHex: '#29241B',
    mutedTextHex: '#665B48',
  },
  {
    id: 'kraft',
    labelKey: 'book.elements.tint.kraft',
    bgHex: '#D8BE96',
    borderHex: 'rgba(92, 68, 36, 0.28)',
    textHex: '#281E12',
    mutedTextHex: '#584429',
  },
] as const;

export const NOTE_PAPER_TINT_IDS = NOTE_PAPER_TINTS.map((tint) => tint.id);

export function resolveNotePaperTint(tintId: string | undefined): NotePaperTintSpec {
  return NOTE_PAPER_TINTS.find((item) => item.id === tintId) ?? NOTE_PAPER_TINTS[0];
}

export type NoteFontFamilyId = 'serif' | 'sans' | 'handwritten';

export interface NoteFontFamilySpec {
  readonly id: NoteFontFamilyId;
  readonly labelKey: string;
  readonly cssFontFamily: string;
  readonly italic: boolean;
}

export const NOTE_FONT_FAMILIES: readonly NoteFontFamilySpec[] = [
  {
    id: 'serif',
    labelKey: 'book.elements.font.serif',
    cssFontFamily: 'var(--font-serif, Georgia, serif)',
    italic: false,
  },
  {
    id: 'sans',
    labelKey: 'book.elements.font.sans',
    cssFontFamily: 'var(--font-sans, system-ui, sans-serif)',
    italic: false,
  },
  {
    id: 'handwritten',
    labelKey: 'book.elements.font.handwritten',
    cssFontFamily: '"Bradley Hand", "Segoe Print", "Comic Sans MS", Georgia, cursive',
    italic: true,
  },
] as const;

export const NOTE_FONT_FAMILY_IDS = NOTE_FONT_FAMILIES.map((font) => font.id);

export function resolveNoteFontFamily(fontId: string | undefined): NoteFontFamilySpec {
  return NOTE_FONT_FAMILIES.find((item) => item.id === fontId) ?? NOTE_FONT_FAMILIES[0];
}
