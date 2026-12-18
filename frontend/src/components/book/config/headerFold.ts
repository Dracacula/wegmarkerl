export const HEADER_FOLD = {
  clearancePx: 16,
  order: ['status', 'quickAdd', 'share'],
} as const satisfies { clearancePx: number; order: readonly string[] };
