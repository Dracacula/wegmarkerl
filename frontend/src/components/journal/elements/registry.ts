import type { JournalElement, JournalElementType } from '../journalDocument';

export type ElementCategoryId =
  | 'core'
  | 'notes'
  | 'media'
  | 'keepsakes'
  | 'accents';

export type ElementAvailabilityRule = 'singleton' | 'per-country' | 'unlimited';

export interface ElementLayoutProfile {
  readonly kind: 'wide' | 'compact' | 'accent';
  readonly semanticRank: number;
  readonly idealHeight: number;
  readonly pairedHeight?: number;
  readonly isWide?: (element: JournalElement) => boolean;
}

export interface JournalElementPlugin {
  readonly type: JournalElementType;
  readonly category: ElementCategoryId;
  readonly labelKey: string;
  readonly availability: ElementAvailabilityRule;
  readonly supportsFrontMatter: boolean;
  readonly layoutProfile: ElementLayoutProfile;
}

const BUILTIN_PLUGINS: readonly JournalElementPlugin[] = [
  {
    type: 'map',
    category: 'core',
    labelKey: 'journal.toolbox.map',
    availability: 'singleton',
    supportsFrontMatter: false,
    layoutProfile: { kind: 'wide', semanticRank: 1, idealHeight: 41 },
  },
  {
    type: 'stamp',
    category: 'accents',
    labelKey: 'journal.toolbox.stamp',
    availability: 'per-country',
    supportsFrontMatter: false,
    layoutProfile: { kind: 'accent', semanticRank: 13, idealHeight: 16 },
  },
  {
    type: 'stops',
    category: 'core',
    labelKey: 'journal.toolbox.stops',
    availability: 'unlimited',
    supportsFrontMatter: false,
    layoutProfile: { kind: 'compact', semanticRank: 2, idealHeight: 26, pairedHeight: 29 },
  },
  {
    type: 'gallery',
    category: 'media',
    labelKey: 'journal.toolbox.gallery',
    availability: 'unlimited',
    supportsFrontMatter: false,
    layoutProfile: { kind: 'compact', semanticRank: 3, idealHeight: 28, pairedHeight: 29 },
  },
  {
    type: 'photo',
    category: 'media',
    labelKey: 'journal.toolbox.photo',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 4, idealHeight: 34, pairedHeight: 28 },
  },
  {
    type: 'photo-strip',
    category: 'media',
    labelKey: 'journal.toolbox.photoStrip',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 5, idealHeight: 36, pairedHeight: 34 },
  },
  {
    type: 'stats',
    category: 'keepsakes',
    labelKey: 'journal.keepsake.stats',
    availability: 'unlimited',
    supportsFrontMatter: false,
    layoutProfile: { kind: 'wide', semanticRank: 6, idealHeight: 21 },
  },
  {
    type: 'ticket',
    category: 'keepsakes',
    labelKey: 'journal.keepsake.ticket',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'wide', semanticRank: 7, idealHeight: 22 },
  },
  {
    type: 'weather',
    category: 'keepsakes',
    labelKey: 'journal.keepsake.weather',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 8, idealHeight: 19 },
  },
  {
    type: 'quote',
    category: 'keepsakes',
    labelKey: 'journal.keepsake.quote',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 9, idealHeight: 19 },
  },
  {
    type: 'checklist',
    category: 'keepsakes',
    labelKey: 'journal.toolbox.checklist',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 10, idealHeight: 24, pairedHeight: 24 },
  },
  {
    type: 'location-pin',
    category: 'keepsakes',
    labelKey: 'journal.toolbox.locationPin',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'compact', semanticRank: 11, idealHeight: 13 },
  },
  {
    type: 'divider',
    category: 'accents',
    labelKey: 'journal.toolbox.divider',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'wide', semanticRank: 12, idealHeight: 9 },
  },
  {
    type: 'note',
    category: 'notes',
    labelKey: 'journal.toolbox.note',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: {
      kind: 'wide',
      semanticRank: 12,
      idealHeight: 24,
      pairedHeight: 22,
      isWide: (element) =>
        element.type === 'note' &&
        element.variant !== 'sticky' &&
        element.variant !== 'torn-paper',
    },
  },
  {
    type: 'sticker',
    category: 'accents',
    labelKey: 'journal.toolbox.stickers',
    availability: 'unlimited',
    supportsFrontMatter: true,
    layoutProfile: { kind: 'accent', semanticRank: 14, idealHeight: 14 },
  },
];

const pluginMap = new Map<JournalElementType, JournalElementPlugin>(
  BUILTIN_PLUGINS.map((plugin) => [plugin.type, plugin])
);

export const ELEMENT_PLUGIN_IDS: readonly JournalElementType[] = BUILTIN_PLUGINS.map(
  (plugin) => plugin.type
);

export function registerElementPlugin(plugin: JournalElementPlugin): void {
  pluginMap.set(plugin.type, plugin);
}

export function unregisterElementPlugin(type: JournalElementType): boolean {
  return pluginMap.delete(type);
}

export function getElementPlugin(
  type: JournalElementType
): JournalElementPlugin | undefined {
  return pluginMap.get(type);
}

export function getElementPlugins(): JournalElementPlugin[] {
  return Array.from(pluginMap.values());
}

export function getElementPluginsByCategory(
  category: ElementCategoryId
): JournalElementPlugin[] {
  return Array.from(pluginMap.values()).filter((p) => p.category === category);
}
