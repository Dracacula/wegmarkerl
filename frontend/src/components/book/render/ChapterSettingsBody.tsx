import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FILL_MODE_OPTIONS } from '../config/fillModes';
import { FOCUS } from '../config/shell';
import type { FillMode } from '../domain/chapterTypes';
import { SUBTLE } from './sharingStyles';

interface Props {
  fillMode: FillMode;
  onOpenFill(): void;
}

export function chapterSettingsSubtitle(t: (key: string, options?: Record<string, unknown>) => string, ownChapter: boolean, chapterName: string): string {
  return ownChapter ? t('book.chapterSettings.yourChapter', { title: chapterName }) : chapterName;
}

export function ChapterSettingsBody({ fillMode, onOpenFill }: Props) {
  const { t } = useTranslation();
  const FillIcon = FILL_MODE_OPTIONS.find((option) => option.id === fillMode)!.icon;
  return (
    <div className="flex flex-col" data-testid="chapter-settings-body">
      <button type="button" data-testid="chapter-fill-row" onClick={onOpenFill} className={`flex w-full items-center gap-3 rounded-xl border-0 bg-transparent p-0 text-left ${FOCUS}`}>
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-[var(--book-brass-ink)]" style={{ background: 'var(--book-brass-soft)' }}>
          <FillIcon width={16} height={16} />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[13px] font-semibold text-[var(--book-ink)]">{t('book.chapterSettings.fillRow')}</b>
          <span className={SUBTLE}>{t(`book.fill.modes.${fillMode}.name`)}</span>
        </span>
        <ChevronRight aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-ink-3)]" />
      </button>
    </div>
  );
}
