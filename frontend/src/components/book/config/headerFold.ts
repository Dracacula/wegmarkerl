export const HEADER_FOLD = {
  clearancePx: 16,
  order: ['status', 'mode', 'together', 'share'],
} as const satisfies { clearancePx: number; order: readonly string[] };
