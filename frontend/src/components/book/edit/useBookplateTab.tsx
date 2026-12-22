import { Stamp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { JournalBookplate } from '../domain/bookDocument';
import { BOOKPLATE_PAGE_ID } from '../domain/bookScope';
import { BookplateOptions } from './BookplateOptions';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from '../state/editingApi';

interface Options {
  /** The inside cover is on screen. */
  active: boolean;
  bookplate: JournalBookplate;
  edits: BookEdits;
}

/** The bookplate's tab in the toolbox: its design. Only while the inside cover is on screen. */
export function useBookplateTab({ active, bookplate, edits }: Options): TrayPageTab | undefined {
  const { t } = useTranslation();
  if (!active) return undefined;
  return {
    id: TRAY_PAGE_TABS.bookplate,
    pageId: BOOKPLATE_PAGE_ID,
    label: t('book.bookplate.toolbox.tab'),
    icon: <Stamp aria-hidden="true" width={15} height={15} />,
    render: ({ touch, wrap }) => <BookplateOptions bookplate={bookplate} edits={edits} touch={touch} wrap={wrap} />,
  };
}
