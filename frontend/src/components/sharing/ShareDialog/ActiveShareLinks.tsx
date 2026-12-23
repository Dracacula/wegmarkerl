import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ShareLinkDto } from '@/lib/types';
import { Badge, SectionLabel } from '@/components/ui';
import { LinkListState } from './LinkListState';
import { ShareLinkRow } from './ShareLinkRow';
import { scopeLabelKey } from './shareRules';

function ShareBadges({ link }: { link: ShareLinkDto }) {
  const { t } = useTranslation();
  return (
    <>
      <Badge tone="primary">{t(scopeLabelKey(link.scopeType))}</Badge>
      {link.includeJournal && (
        <Badge tone="primary">{t('atlas.journal.title')}</Badge>
      )}
      {link.includePrivateNotes && (
        <Badge tone="walk">{t('timeline.privateNote')}</Badge>
      )}
      {link.includeTickets && (
        <Badge tone="walk">{t('timeline.tickets')}</Badge>
      )}
      {link.createdByDisplayName && (
        <Badge tone="neutral">
          {t('sharing.createdByBadge', {
            name: link.createdByDisplayName,
          })}
        </Badge>
      )}
    </>
  );
}

export function ActiveShareLinks({
  query,
  revokeDisabled,
  onRequestRevoke,
}: {
  query: UseQueryResult<ShareLinkDto[]>;
  revokeDisabled: boolean;
  onRequestRevoke: (link: ShareLinkDto) => void;
}) {
  const { t } = useTranslation();
  const buildShareUrl = (token: string) => `${window.location.origin}/s/${token}`;

  return (
    <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
      <SectionLabel>{t('sharing.activeLinks')}</SectionLabel>
      <LinkListState
        query={query}
        skeletonClass="h-24 w-full"
        emptyText={t('sharing.noShareLinks')}
      >
        {(link) => (
          <ShareLinkRow
            key={link.id}
            title={link.label}
            badges={<ShareBadges link={link} />}
            expiresAt={link.expiresAt}
            url={buildShareUrl(link.token)}
            copyAriaLabel={link.label}
            revokeDisabled={revokeDisabled}
            onRequestRevoke={() => onRequestRevoke(link)}
          />
        )}
      </LinkListState>
    </div>
  );
}
