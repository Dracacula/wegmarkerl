import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { ChapterTabLook } from '../domain/chapterTabs';
import { ChapterTabOptions } from './ChapterTabOptions';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from '../state/editingApi';

interface Options {
  /** The chapter on screen; none on the cover, the bookplate and the contents. */
  tripId: string | undefined;
  look: ChapterTabLook | undefined;
  edits: BookEdits;
}

/** The open chapter's tab in the toolbox. It never takes over the tray when a page turns: Layouts stays the way in. */
export function useChapterTab({ tripId, look, edits }: Options): TrayPageTab | undefined {
  const { t } = useTranslation();
  if (!tripId || !look) return undefined;
  return {
    id: TRAY_PAGE_TABS.chapter,
    pageId: TRAY_PAGE_TABS.chapter,
    passive: true,
    label: t('book.tabs.toolbox.tab'),
    icon: <Bookmark aria-hidden="true" width={15} height={15} />,
    render: ({ touch, wrap }) => <ChapterTabOptions tripId={tripId} look={look} edits={edits} touch={touch} wrap={wrap} />,
  };
}
