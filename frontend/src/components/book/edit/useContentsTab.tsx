import { ListTree } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CONTENTS_PAGE_ID } from '../domain/bookScope';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { JournalBookContents } from '../domain/bookDocument';
import { ContentsOptions } from './ContentsOptions';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from '../state/editingApi';

interface Options {
  /** The contents page is on screen. */
  active: boolean;
  contents: JournalBookContents;
  listedChapters: number;
  edits: BookEdits;
}

/** The contents page's tab in the toolbox: its design and days. Only while that page is on screen. */
export function useContentsTab({ active, contents, listedChapters, edits }: Options): TrayPageTab | undefined {
  const { t } = useTranslation();
  if (!active) return undefined;
  return {
    id: TRAY_PAGE_TABS.contents,
    pageId: CONTENTS_PAGE_ID,
    label: t('book.contents.toolbox.tab'),
    icon: <ListTree aria-hidden="true" width={15} height={15} />,
    render: ({ touch, wrap }) => <ContentsOptions contents={contents} listedChapters={listedChapters} edits={edits} touch={touch} wrap={wrap} />,
  };
}
