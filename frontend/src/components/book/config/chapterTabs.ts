type DividerId = 'index' | 'folder' | 'flag';

/** How a divider draws its fore-edge tab, and the band that runs down the chapter's opener page. */
export interface DividerStyle {
  radius: string;
  clip?: string;
  /** Extra bottom padding so the swallowtail cut does not eat the label. */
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

/** Phone: tabs fold to flags on a strip beside the page; `hit` is the tap target in screen px, `width` what is drawn. */
export const PHONE_FLAGS = {
  width: 10,
  hit: 44,
  top: 14,
  flagH: 40,
  gap: 5,
  radius: '0 3px 3px 0',
  shadow: '1px 1px 0 var(--book-deck)',
  /** Ring and shadow stay off the paper the flag comes out of. */
  clip: 'inset(-6px -6px -6px 0)',
  /** The open chapter's flag reaches out further, so it differs on every colour and theme. */
  activeShadow: '1px 1px 0 var(--book-deck), 0 0 0 1.5px var(--book-desk-ink)',
} as const;
