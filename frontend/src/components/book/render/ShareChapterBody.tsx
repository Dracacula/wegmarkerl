import { useLayoutEffect, useRef, type RefObject } from 'react';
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
  onOpenSettings?(): void;
}

interface ExplanationProps extends Pick<Props, 'trip' | 'access' | 'sheet' | 'onOpenSettings'> {
  box: RefObject<HTMLDivElement | null>;
  settingsButton: RefObject<HTMLButtonElement | null>;
}

function Explanation({ trip, access, sheet, onOpenSettings, box, settingsButton }: ExplanationProps) {
  const { t } = useTranslation();
  const owner = trip.ownerDisplayName;
  const choose = access === 'choose';
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-3 outline-none" data-testid={choose ? 'share-choose' : 'share-explain'}>
      <div className="rounded-xl px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--book-ink-2)]" style={{ background: 'var(--book-brass-soft)' }}>
        <b className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--book-ink)]">
          <Users aria-hidden="true" width={15} height={15} className="shrink-0" />
          {choose ? t('book.share.chooseTitle') : owner ? t('book.share.explainTitle', { owner }) : t('book.share.explainTitleNoOwner')}
        </b>
        {choose ? t('book.share.chooseBody') : owner ? t('book.share.explainBody', { owner }) : t('book.share.explainBodyNoOwner')}
      </div>
      {onOpenSettings && (
        <button ref={settingsButton} type="button" data-testid="share-open-settings" onClick={onOpenSettings} className={WIDE_BUTTON(sheet)} style={{ ...PILL_OUTLINE, fontWeight: 600 }}>
          <Settings2 aria-hidden="true" width={15} height={15} />
          {t('book.share.openSettings')}
        </button>
      )}
    </div>
  );
}

function ExplainedSharing({ links, sheet, ...explanation }: Omit<Props, 'today'>) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const count = links.links.length;
  const previousCount = useRef(count);
  // Before the popover's focus trap reacts to the removed row and takes the focus itself.
  useLayoutEffect(() => {
    const revokedLast = previousCount.current > 0 && count === 0;
    previousCount.current = count;
    if (revokedLast && document.activeElement === document.body) (settingsButton.current ?? box.current)?.focus();
  }, [count]);

  return (
    <>
      <Explanation {...explanation} sheet={sheet} box={box} settingsButton={settingsButton} />
      {(count > 0 || links.listFailed || links.reloading) && (
        <ShareLinkList links={links} sheet={sheet} title={t('book.share.personalListTitle')} intro={t('book.share.personalListIntro')} />
      )}
    </>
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
  const { t } = useTranslation();
  if (access !== 'create') return <ExplainedSharing trip={trip} access={access} links={links} sheet={sheet} onOpenSettings={onOpenSettings} />;
  return (
    <>
      <ShareLinkForm today={today} sheet={sheet} creating={links.creating} failed={links.createFailed} create={links.create} />
      <ShareLinkList links={links} sheet={sheet} title={t('book.share.listTitle')} />
    </>
  );
}
