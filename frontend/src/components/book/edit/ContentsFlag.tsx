import { ListOrdered } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageFlagFrame } from './PageFlagFrame';

/** The contents page lists itself: its tab names the page and carries no menu, because nothing here can be moved or deleted. */
export function ContentsFlag({ number }: { number: number | null }) {
  const { t } = useTranslation();
  return (
    <PageFlagFrame testId="contents-flag">
      <b className="shrink-0 font-numeric text-[13px] font-semibold tracking-[0.02em] text-[var(--book-ink)]">{t('book.tabs.contents')}</b>
      {number !== null && <span className="shrink-0">{t('book.pages.flagPage', { number })}</span>}
      <span className="flex min-w-0 items-center gap-1 border-0 border-l border-solid border-[var(--book-rule-strong)] pl-2">
        <ListOrdered aria-hidden="true" width={12} height={12} className="shrink-0" />
        <span className="truncate">{t('book.contents.listsItself')}</span>
      </span>
    </PageFlagFrame>
  );
}
