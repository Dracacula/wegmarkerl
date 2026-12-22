import { Settings2, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import type { ShareSurfaceAccess } from '../domain/chapterSharing';
import type { ChapterLinks } from '../state/useChapterLinks';
import { ShareLinkForm } from './ShareLinkForm';
import { ShareLinkList } from './ShareLinkList';
import { PILL_OUTLINE, WIDE_BUTTON } from './sharingStyles';

interface Props {
  trip: JournalTripDto;
  access: ShareSurfaceAccess;
  links: ChapterLinks;
  today: string;
  sheet: boolean;
  /** Only the phone sheet leads to a separate settings sheet; the desk menu holds the settings itself. */
  onOpenSettings?(): void;
}

function Explanation({ trip, access, sheet, onOpenSettings }: Pick<Props, 'trip' | 'access' | 'sheet' | 'onOpenSettings'>) {
  const { t } = useTranslation();
  const owner = trip.ownerDisplayName;
  const choose = access === 'choose';
  return (
    <div className="flex flex-col gap-3" data-testid={choose ? 'share-choose' : 'share-explain'}>
      <div className="rounded-xl px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--book-ink-2)]" style={{ background: 'var(--book-brass-soft)' }}>
        <b className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--book-ink)]">
          <Users aria-hidden="true" width={15} height={15} className="shrink-0" />
          {choose ? t('book.share.chooseTitle') : owner ? t('book.share.explainTitle', { owner }) : t('book.share.explainTitleNoOwner')}
        </b>
        {choose ? t('book.share.chooseBody') : owner ? t('book.share.explainBody', { owner }) : t('book.share.explainBodyNoOwner')}
      </div>
      {onOpenSettings && (
        <button type="button" data-testid="share-open-settings" onClick={onOpenSettings} className={WIDE_BUTTON(sheet)} style={{ ...PILL_OUTLINE, fontWeight: 600 }}>
          <Settings2 aria-hidden="true" width={15} height={15} />
          {t('book.share.openSettings')}
        </button>
      )}
    </div>
  );
}

export function keepOnEscape(links: ChapterLinks) {
  return (event: KeyboardEvent) => {
    if (links.confirmingId === null) return;
    event.preventDefault();
    links.keep();
  };
}

export function ShareChapterBody({ trip, access, links, today, sheet, onOpenSettings }: Props) {
  if (access !== 'create') return <Explanation trip={trip} access={access} sheet={sheet} onOpenSettings={onOpenSettings} />;
  return (
    <>
      <ShareLinkForm today={today} sheet={sheet} creating={links.creating} failed={links.createFailed} create={links.create} />
      <ShareLinkList links={links} sheet={sheet} />
    </>
  );
}
