export const NOTE_STORE = { key: 'wegmarkerl-journal-notes', keep: 100 } as const;

/** Screen pixels; the card lies outside the scaled book. */
export const CARD = {
  width: 300,
  spread: { side: 74, bottom: 34 },
  /** From 12 px at the sides of a 320 px screen to 26 and 30 px at 390 px. */
  single: { left: 'clamp(12px, calc(20vw - 52px), 26px)', right: 'clamp(12px, calc(26vw - 71px), 30px)', bottom: 'clamp(12px, calc(26vw - 71px), 30px)' },
  tab: { spreadSide: 90, spreadBottom: 8, singleSide: 40, singleBottom: 7 },
  halfGutter: 24,
} as const;

/** Longer names are shortened to the first name and an initial. */
export const FULL_NAME_CHARS = 18;

/** Smallest height of a button on the waiting page, in screen pixels. */
export const PAGE_BUTTON_PX = 40;

export const COPY_DATE_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

/** Longer than an ordinary toast: lost work must not go unread. */
export const LOST_TOAST_MS = 12_000;
