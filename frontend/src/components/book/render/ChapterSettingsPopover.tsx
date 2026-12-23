import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS } from '../config/shell';
import { ChapterSettingsBody, chapterSettingsSubtitle } from './ChapterSettingsBody';
import { ChapterPopover } from './ChapterSurface';
import { chromeButtonStyle } from './chromeButtonStyle';
import type { ShareSettings } from './ShareChapterPopover';

interface Props extends ShareSettings {
  chapterName: string;
  design: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
  tripHref?: string;
}

export function ChapterSettingsPopover({ chapterName, design, open, onOpenChange, tripHref, ...settings }: Props) {
  const { t } = useTranslation();
  const label = t('book.chapterSettings.button');
  return (
    <ChapterPopover
      open={open}
      onOpenChange={onOpenChange}
      design={design}
      tripHref={tripHref}
      title={t('book.chapterSettings.title')}
      subtitle={chapterSettingsSubtitle(t, settings.ownChapter, chapterName)}
      testId="chapter-settings-popover"
      trigger={
        <button
          type="button"
          data-testid="chapter-settings-open"
          aria-label={label}
          title={label}
          className={`inline-flex size-8 items-center justify-center rounded-full border-0 p-0 ${FOCUS}`}
          style={chromeButtonStyle({ open })}
        >
          <SlidersHorizontal aria-hidden="true" width={16} height={16} className="text-[var(--book-brass-ink)]" />
        </button>
      }
    >
      {(leaveFor) => <ChapterSettingsBody fillMode={settings.fillMode} onOpenFill={() => leaveFor(settings.onOpenFill)} />}
    </ChapterPopover>
  );
}
