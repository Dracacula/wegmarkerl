type DividerId = 'index' | 'folder' | 'flag';

export interface DividerStyle {
  radius: string;
  clip?: string;
  tailPad: number;
  band: 'solid' | 'double' | 'dashed';
}

export const DIVIDER_STYLES: Readonly<Record<DividerId, DividerStyle>> = {
  index: { radius: '0 7px 7px 0', tailPad: 0, band: 'solid' },
  folder: { radius: '0', clip: 'polygon(0 0, 62% 0, 100% 12%, 100% 88%, 62% 100%, 0 100%)', tailPad: 0, band: 'double' },
  flag: { radius: '0', clip: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%)', tailPad: 14, band: 'dashed' },
};

export function dividerStyleOf(id: string | undefined): DividerStyle {
  return DIVIDER_STYLES[(id ?? 'index') as DividerId] ?? DIVIDER_STYLES.index;
}

export const EDGE_BAND = { width: 5, rule: 1.5, dash: 2 } as const;

export const PHONE_FLAGS = {
  width: 10,
  hit: 44,
  top: 14,
  flagH: 40,
  gap: 5,
  radius: '0 3px 3px 0',
  shadow: '1px 1px 0 var(--book-deck)',
  clip: 'inset(-6px -6px -6px 0)',
  activeShadow: '1px 1px 0 var(--book-deck), 0 0 0 1.5px var(--book-desk-ink)',
} as const;
