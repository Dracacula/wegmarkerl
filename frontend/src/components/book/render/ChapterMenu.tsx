import { Ellipsis, Share2, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Menu, MenuItem } from '@/components/ui/dropdown-menu';
import { FOCUS } from '../config/shell';
import type { ChapterSharing } from '../domain/chapterSharing';

export type ChapterSurfaceName = 'share' | 'settings';

interface ItemsProps {
  sharing: ChapterSharing;
  onOpen(surface: ChapterSurfaceName): void;
}

const ICON = 17;

/** The phone's entries for the two header controls the desk shows as buttons. */
export function ChapterMenuItems({ sharing, onOpen }: ItemsProps) {
  const { t } = useTranslation();
  return (
    <>
      {sharing.share !== 'none' && (
        <MenuItem onSelect={() => onOpen('share')}>
          <Share2 aria-hidden="true" width={ICON} height={ICON} className="shrink-0 text-[var(--ink-muted)]" />
          <span data-testid="chapter-menu-share">{t('book.share.menu')}</span>
        </MenuItem>
      )}
      {sharing.hasSettings && (
        <MenuItem onSelect={() => onOpen('settings')}>
          <SlidersHorizontal aria-hidden="true" width={ICON} height={ICON} className="shrink-0 text-[var(--ink-muted)]" />
          <span data-testid="chapter-menu-settings">{t('book.chapterSettings.menu')}</span>
        </MenuItem>
      )}
    </>
  );
}

export function ChapterMenu({ sharing, onOpen }: ItemsProps) {
  const { t } = useTranslation();
  const label = t('book.chapterSettings.menuLabel');
  return (
    <Menu
      align="end"
      trigger={
        <button
          type="button"
          data-testid="chapter-menu"
          aria-label={label}
          title={label}
          className={`grid size-9 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] ${FOCUS}`}
        >
          <Ellipsis aria-hidden="true" width={20} height={20} />
        </button>
      }
    >
      <ChapterMenuItems sharing={sharing} onOpen={onOpen} />
    </Menu>
  );
}
