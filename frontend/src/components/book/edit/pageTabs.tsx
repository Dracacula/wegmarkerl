import { Bookmark, ListTree, Stamp, type LucideIcon } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { CSSProperties } from 'react';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { JournalBookContents, JournalBookplate } from '../domain/bookDocument';
import { BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from '../domain/bookScope';
import type { ChapterTabLook } from '../domain/chapterTabs';
import type { BookEdits } from '../state/editingApi';
import { BookplateOptions } from './BookplateOptions';
import { ChapterTabOptions } from './ChapterTabOptions';
import { ContentsOptions } from './ContentsOptions';
import type { TrayPageTab } from './Tray';

export const tabIcon = (Icon: LucideIcon, style?: CSSProperties) => <Icon aria-hidden="true" width={15} height={15} style={style} />;

export function bookplateTab(t: TFunction, bookplate: JournalBookplate, edits: BookEdits): TrayPageTab {
  return {
    id: TRAY_PAGE_TABS.bookplate,
    pageId: BOOKPLATE_PAGE_ID,
    label: t('book.bookplate.toolbox.tab'),
    icon: tabIcon(Stamp),
    render: ({ touch, wrap }) => <BookplateOptions bookplate={bookplate} edits={edits} touch={touch} wrap={wrap} />,
  };
}

export function contentsTab(t: TFunction, contents: JournalBookContents, listedChapters: number, edits: BookEdits): TrayPageTab {
  return {
    id: TRAY_PAGE_TABS.contents,
    pageId: CONTENTS_PAGE_ID,
    label: t('book.contents.toolbox.tab'),
    icon: tabIcon(ListTree),
    render: ({ touch, wrap }) => <ContentsOptions contents={contents} listedChapters={listedChapters} edits={edits} touch={touch} wrap={wrap} />,
  };
}

export function chapterTab(t: TFunction, tripId: string, look: ChapterTabLook, edits: BookEdits): TrayPageTab {
  return {
    id: TRAY_PAGE_TABS.chapter,
    pageId: TRAY_PAGE_TABS.chapter,
    passive: true,
    label: t('book.tabs.toolbox.tab'),
    icon: tabIcon(Bookmark),
    render: ({ touch, wrap }) => <ChapterTabOptions tripId={tripId} look={look} edits={edits} touch={touch} wrap={wrap} />,
  };
}
