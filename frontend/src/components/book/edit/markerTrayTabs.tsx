import { Bookmark, Ribbon, StickyNote } from 'lucide-react';
import type { TFunction } from 'i18next';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { JournalMarker, JournalMarkerKind } from '../domain/bookMarkers';
import { MARKER_CATALOG } from '../domain/catalog';
import type { BookEdits } from '../state/editingApi';
import { MarkerOptions } from './MarkerOptions';
import { MarkersTab } from './MarkersTab';
import { tabIcon } from './pageTabs';
import type { TrayPageTab } from './Tray';

const KIND_ICON = { ribbon: Ribbon, tab: Bookmark, sticky: StickyNote } as const;

interface Options {
  t: TFunction;
  marker: JournalMarker | undefined;
  edits: BookEdits;
  leadRequest: number;
  full: boolean;
  canAdd(kind: JournalMarkerKind): boolean;
  onAdd(kind: JournalMarkerKind): void;
}

/** The tray's markers tab, with the selected marker's own tab leading it. */
export function markerTrayTabs({ t, marker, edits, leadRequest, full, canAdd, onAdd }: Options): TrayPageTab[] {
  const tabs: TrayPageTab[] = [
    {
      id: TRAY_PAGE_TABS.markers,
      pageId: TRAY_PAGE_TABS.markers,
      passive: true,
      label: t('book.markers.tray.tab'),
      icon: tabIcon(Bookmark),
      render: ({ touch, wrap }) => <MarkersTab touch={touch} wrap={wrap} full={full} canAdd={canAdd} onAdd={onAdd} />,
    },
  ];
  if (!marker) return tabs;
  const color = marker.kind === 'sticky' ? `var(--book-sticky-${marker.tint ?? MARKER_CATALOG.stickyTints[0]})` : `var(--book-tab-${marker.colour ?? 'brass'})`;
  tabs.unshift({
    id: TRAY_PAGE_TABS.marker,
    pageId: TRAY_PAGE_TABS.marker,
    lead: { request: leadRequest },
    label: t(`book.markers.name.${marker.kind}`),
    icon: tabIcon(KIND_ICON[marker.kind], { color }),
    render: ({ touch, wrap }) => <MarkerOptions marker={marker} edits={edits} touch={touch} wrap={wrap} />,
  });
  return tabs;
}
