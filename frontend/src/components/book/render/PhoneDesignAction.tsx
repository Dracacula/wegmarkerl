import { Share2, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, TOUCH_HIT } from '../config/shell';
import type { ChapterSurfaceName } from './ChapterMenu';

interface Props {
  surface: ChapterSurfaceName;
  onOpen(surface: ChapterSurfaceName): void;
}

/** The phone design bar's one chapter control: Share, or chapter settings for a role that cannot share. */
export function PhoneDesignAction({ surface, onOpen }: Props) {
  const { t } = useTranslation();
  const share = surface === 'share';
  const label = t(share ? 'book.share.button' : 'book.chapterSettings.button');
  const Icon = share ? Share2 : SlidersHorizontal;
  return (
    <button
      type="button"
      data-testid={share ? 'share-open' : 'chapter-settings-open'}
      aria-label={label}
      title={label}
      onClick={() => onOpen(surface)}
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full border-0 p-0 ${TOUCH_HIT} ${FOCUS}`}
      style={{ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: '0 0 0 1px var(--book-rule-strong)' }}
    >
      <Icon aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
    </button>
  );
}
