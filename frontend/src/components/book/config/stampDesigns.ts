export type StampDesignId = 'visa' | 'round' | 'rectangle' | 'oval' | 'diamond' | 'wax-seal';

export interface StampDesignSpec {
  readonly id: StampDesignId;
  readonly labelKey: string;
  readonly defaultWidthPct: number;
  readonly defaultHeightPct: number;
  readonly aspectRatio: number;
}

export const STAMP_DESIGNS: readonly StampDesignSpec[] = [
  {
    id: 'visa',
    labelKey: 'book.elements.stampStyle.visa',
    defaultWidthPct: 34,
    defaultHeightPct: 16,
    aspectRatio: 1.54,
  },
  {
    id: 'round',
    labelKey: 'book.elements.stampStyle.round',
    defaultWidthPct: 24,
    defaultHeightPct: 18,
    aspectRatio: 1,
  },
  {
    id: 'rectangle',
    labelKey: 'book.elements.stampStyle.rectangle',
    defaultWidthPct: 28,
    defaultHeightPct: 16,
    aspectRatio: 1.45,
  },
  {
    id: 'oval',
    labelKey: 'book.elements.stampStyle.oval',
    defaultWidthPct: 28,
    defaultHeightPct: 16,
    aspectRatio: 1.5,
  },
  {
    id: 'diamond',
    labelKey: 'book.elements.stampStyle.diamond',
    defaultWidthPct: 24,
    defaultHeightPct: 18,
    aspectRatio: 1.15,
  },
  {
    id: 'wax-seal',
    labelKey: 'book.elements.stampStyle.waxSeal',
    defaultWidthPct: 22,
    defaultHeightPct: 17,
    aspectRatio: 1,
  },
] as const;

export const STAMP_DESIGN_IDS = STAMP_DESIGNS.map((design) => design.id);

export function resolveStampDesign(designId: string | undefined): StampDesignSpec {
  return STAMP_DESIGNS.find((item) => item.id === designId) ?? STAMP_DESIGNS[0];
}
