interface PlateBox {
  left: number;
  top: number;
  width: number;
}

export const EX_LIBRIS_STYLE = {
  box: { left: 126, top: 232, width: 240 } satisfies PlateBox,
  padTop: 20,
  padSide: 16,
  padBottom: 18,
  rotationDeg: -1,
  emblem: 38,
  emblemGap: 8,
  captionSize: 15,
  nameSize: 24,
  nameMaxLines: 3,
  rules: 'inset 0 0 0 1px var(--book-ink-3), inset 0 0 0 4px var(--book-paper), inset 0 0 0 5px var(--book-ink-3)',
} as const;

export const LUGGAGE_TAG_STYLE = {
  box: { left: 120, top: 180, width: 252 } satisfies PlateBox,
  height: 318,
  rotationDeg: 4,
  clip: 'polygon(22% 0, 78% 0, 100% 14%, 100% 100%, 0 100%, 0 14%)',
  padTop: 66,
  padSide: 24,
  eyelet: { size: 22, top: 20, ring: 4 },
  captionSize: 14,
  nameSize: 27,
  nameMaxLines: 3,
  nameGap: 20,
  ruleGap: 16,
  ruleOpacity: 0.4,
  noteSize: 17,
  noteMaxLines: 3,
  thread: { width: 1.6, bend: 0.35, curve: { startDx: -10, startY: 0.55, endDx: 8, endY: 0.7 } },
} as const;

export const LIBRARY_CARD_STYLE = {
  box: { left: 56, top: 200, width: 380 } satisfies PlateBox,
  rotationDeg: -2,
  padTop: 22,
  padSide: 26,
  padBottom: 26,
  captionSize: 15,
  headRuleTop: 60,
  headRuleWidth: 2,
  lineH: 44,
  lines: 4,
  nameMaxLines: 2,
  lineWidth: 1.5,
  /** Hard gradient stops alias into dashes once the card is rotated. */
  edgeBlur: 0.75,
  nameSize: 30,
  noteSize: 21,
  noteMaxLines: 2,
} as const;

export const PLATE_NAME_FONT = 'var(--font-hand)';
