export const NOTE_STORE = { key: 'wegmarkerl-journal-notes', keep: 100 } as const;

/** Screen pixels; the card lies outside the scaled book. */
export const CARD = {
  width: 300,
  spread: { side: 74, bottom: 34 },
  single: { left: 26, right: 30, bottom: 30 },
  tab: { spreadSide: 90, spreadBottom: 8, singleSide: 40, singleBottom: 7 },
  halfGutter: 24,
} as const;

/** Smallest height of a button on the waiting page, in screen pixels. */
export const PAGE_BUTTON_PX = 40;

export const COPY_DATE_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
