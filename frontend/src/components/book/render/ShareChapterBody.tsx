import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import type { ShareSurfaceAccess } from '../domain/chapterSharing';
import type { ChapterLinks } from '../state/useChapterLinks';
import { ShareLinkForm } from './ShareLinkForm';
import { ShareLinkList } from './ShareLinkList';

interface Props {
  trip: JournalTripDto;
  access: ShareSurfaceAccess;
  links: ChapterLinks;
  today: string;
  sheet: boolean;
}

function Explanation({ trip, access, box }: Pick<Props, 'trip' | 'access'> & { box: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  const owner = trip.ownerDisplayName;
  const copyFirst = access === 'copyFirst';
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-3 outline-none" data-testid={copyFirst ? 'share-copy-first' : 'share-explain'}>
      <div className="rounded-xl px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--book-ink-2)]" style={{ background: 'var(--book-brass-soft)' }}>
        {copyFirst ? (
          t('book.share.copyFirst')
        ) : (
          <>
            <b className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--book-ink)]">
              <Users aria-hidden="true" width={15} height={15} className="shrink-0" />
              {owner ? t('book.share.explainTitle', { owner }) : t('book.share.explainTitleNoOwner')}
            </b>
            {owner ? t('book.share.explainBody', { owner }) : t('book.share.explainBodyNoOwner')}
          </>
        )}
      </div>
    </div>
  );
}

function ExplainedSharing({ trip, access, links, sheet }: Omit<Props, 'today'>) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const count = links.links.length;
  const previousCount = useRef(count);
  // Before the popover's focus trap reacts to the removed row and takes the focus itself.
  useLayoutEffect(() => {
    const revokedLast = previousCount.current > 0 && count === 0;
    previousCount.current = count;
    if (revokedLast && document.activeElement === document.body) box.current?.focus();
  }, [count]);

  return (
    <>
      <Explanation trip={trip} access={access} box={box} />
      {(count > 0 || links.listFailed || links.reloading) &&
        (access === 'copyFirst' ? (
          <ShareLinkList links={links} sheet={sheet} title={t('book.share.listTitle')} />
        ) : (
          <ShareLinkList links={links} sheet={sheet} title={t('book.share.personalListTitle')} intro={t('book.share.personalListIntro')} />
        ))}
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

export function ShareChapterBody({ trip, access, links, today, sheet }: Props) {
  const { t } = useTranslation();
  if (access !== 'create') return <ExplainedSharing trip={trip} access={access} links={links} sheet={sheet} />;
  return (
    <>
      <ShareLinkForm today={today} sheet={sheet} creating={links.creating} failed={links.createFailed} create={links.create} />
      <ShareLinkList links={links} sheet={sheet} title={t('book.share.listTitle')} />
    </>
  );
}
