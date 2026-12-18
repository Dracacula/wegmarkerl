/** The book's actions in the app header give way to icons by the room they have, in this order (Sheet 0, figure 0i). */
export const HEADER_FOLD = {
  clearancePx: 16,
  order: ['status', 'quickAdd', 'share'],
  iconPx: { status: 22, quickAdd: 32, share: 32 },
} as const satisfies { clearancePx: number; order: readonly string[]; iconPx: Record<string, number> };

export type FoldId = (typeof HEADER_FOLD.order)[number];
