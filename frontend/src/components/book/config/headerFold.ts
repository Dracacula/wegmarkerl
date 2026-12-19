export const HEADER_FOLD = {
  clearancePx: 16,
  order: ['status', 'quickAdd', 'share', 'separator'],
} as const satisfies { clearancePx: number; order: readonly string[] };
