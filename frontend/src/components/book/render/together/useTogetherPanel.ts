import { useTranslation } from 'react-i18next';
import type { JournalArchivedChapterDto, JournalTripDto } from '@/lib/types';
import type { ChapterMembership } from '../../state/useChapterMembership';

export type TogetherView = 'main' | 'archive' | 'note';

export interface TogetherProps {
  trip: JournalTripDto;
  chapterName: string;
  userId: string | undefined;
  membership: ChapterMembership;
  view: TogetherView;
  setView(next: TogetherView): void;
  onReadArchived(chapter: JournalArchivedChapterDto): void;
}

export function useTogetherHeading({ view, chapterName }: Pick<TogetherProps, 'view' | 'chapterName'>) {
  const { t } = useTranslation();
  if (view === 'archive') return { title: t('book.together.archiveTitle'), subtitle: t('book.together.archiveSubtitle') };
  if (view === 'note') return { title: t('book.together.oldNote'), subtitle: t('book.together.oldNoteSubtitle') };
  return { title: t('book.together.title'), subtitle: chapterName };
}
