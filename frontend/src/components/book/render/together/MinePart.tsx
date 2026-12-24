import type { ReactNode } from 'react';
import { Copy, LogOut, Mail, User, UserMinus, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalMembershipAnswer, JournalTripDto } from '@/lib/types';
import type { ChapterMembership } from '../../state/useChapterMembership';
import { COPY_DATE_FORMAT } from '../note/config';
import { archiveFull, noteOf } from '../note/noteModel';
import { setDismissed, useDismissed } from '../note/noteStore';
import { ActionButton, Actions, Box, Failure, Hint, InfoRow, type Size } from './parts';
import { hasOwnChapter, minePlan, sharingOf, type MineBlock } from './togetherModel';
import type { Step } from './useStep';

interface Props extends Size {
  trip: JournalTripDto;
  membership: ChapterMembership;
  step: Step;
  leaving: boolean;
  setLeaving(next: boolean): void;
  onNotNow(): void;
}

const AT = 'mine';

export function MinePart({ trip, membership, step, leaving, setLeaving, onNotNow, sheet }: Props) {
  const { t, i18n } = useTranslation();
  const { tripId } = trip;
  const { sharedWith, waitingCopy } = sharingOf(trip);
  const { busy, pending } = step;
  const blocked = archiveFull(trip);
  const noteKey = noteOf(trip, 'opener')?.key ?? null;
  const dismissed = useDismissed(noteKey);
  const own = hasOwnChapter(trip);

  const named = (key: string, name: string | null | undefined, values: Record<string, unknown> = {}) =>
    t(`book.together.${key}`, { ...values, name, context: name ? undefined : 'noName' });
  const names = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(sharedWith);
  const owner = trip.ownerDisplayName;
  const at = waitingCopy ? new Intl.DateTimeFormat(i18n.language, COPY_DATE_FORMAT).format(new Date(waitingCopy.createdAt)) : '';

  const answer = (key: string, value: JournalMembershipAnswer) => step.run(key, AT, () => membership.answer(tripId, value));
  const takeCopy = () => void step.run('copy', AT, () => membership.takeCopy(tripId));
  const progress = (key: string) => pending === key && t(`book.together.busy.${key}`);
  const leave = async (key: string, value: JournalMembershipAnswer) => {
    if (await answer(key, value)) setLeaving(false);
  };
  const full = blocked && <Hint>{t('book.together.archiveFull')}</Hint>;

  if (leaving) {
    return (
      <>
        <Box icon={LogOut} title={t('book.together.leaveTitle')} plain busy={busy}>
          <p className="m-0">{t('book.together.leaveBody')}</p>
          <div className="mt-3 flex flex-col gap-2">
            <ActionButton sheet={sheet} focusKey="leave-copy" green wide disabled={busy} busyText={pending === 'leave-copy' && t('book.together.busy.leave')} onClick={() => void leave('leave-copy', 'LeaveWithCopy')}>
              {t('book.together.leaveCopy')}
            </ActionButton>
            <ActionButton sheet={sheet} focusKey="leave-later" wide disabled={busy} busyText={pending === 'leave-later' && t('book.together.busy.leave')} onClick={() => void leave('leave-later', 'LeaveWithoutCopy')}>
              {t('book.together.leaveLater')}
            </ActionButton>
            <span className="self-end">
              <ActionButton sheet={sheet} focusKey="stay" disabled={busy} onClick={() => setLeaving(false)}>
                {t('book.together.stay')}
              </ActionButton>
            </span>
          </div>
          <Hint>{t('book.together.leaveHint')}</Hint>
        </Box>
        <Failure problem={step.problemAt(AT)} />
      </>
    );
  }

  const renderers: Record<Exclude<MineBlock['kind'], 'copyOffer'>, () => ReactNode> = {
    invitation: () => (
      <Box icon={Mail} title={named('invitedTitle', owner)} busy={busy}>
        <p className="m-0">
          {t('book.together.invitedBody', { names, context: names ? undefined : 'noName' })}
          {own && (
            <>
              {' '}
              <strong className="font-semibold text-[var(--book-ink)]">{t('book.together.ownToArchive')}</strong> {t('book.together.stillReadable')}
            </>
          )}
        </p>
        <Actions>
          <ActionButton sheet={sheet} focusKey="accept" green disabled={busy || blocked} busyText={progress('accept')} onClick={() => void answer('accept', 'Accept')}>
            {t('book.together.accept')}
          </ActionButton>
          <ActionButton sheet={sheet} focusKey="decline" disabled={busy} busyText={progress('decline')} onClick={() => void answer('decline', 'Decline')}>
            {t('book.together.decline')}
          </ActionButton>
        </Actions>
        {full}
      </Box>
    ),
    joined: () => (
      <InfoRow icon={Users} title={t('book.together.joinedTitle')} text={t('book.together.joinedBody', { names, context: names ? undefined : 'noName' })}>
        <ActionButton sheet={sheet} focusKey="leave" icon={LogOut} disabled={busy} onClick={() => setLeaving(true)}>
          {t('book.together.leave')}
        </ActionButton>
      </InfoRow>
    ),
    declined: () => <InfoRow icon={X} title={t('book.together.declinedTitle')} text={named('declinedBody', owner)} />,
    copyWaits: () => (
      <InfoRow icon={Copy} title={t('book.together.copyWaitsTitle', { date: at })} text={t('book.together.copyWaitsBody')}>
        <ActionButton sheet={sheet} focusKey="copy" disabled={busy} busyText={progress('copy')} onClick={takeCopy}>
          {t('book.together.makeCopy')}
        </ActionButton>
      </InfoRow>
    ),
    ownChapter: () => <InfoRow icon={User} title={t('book.together.ownTitle')} text={t('book.together.ownBody')} />,
    notShared: () => <InfoRow icon={User} title={t('book.together.ownTitle')} text={t('book.together.notSharedBody')} />,
    return: () => (
      <div>
        <ActionButton sheet={sheet} focusKey="return" icon={Users} wide disabled={busy || blocked} busyText={progress('return')} onClick={() => void answer('return', 'Return')}>
          {t('book.together.return')}
        </ActionButton>
        {full || (own && <Hint>{t('book.together.returnHint')}</Hint>)}
      </div>
    ),
    needsInvite: () => <Hint>{named('needsInvite', owner)}</Hint>,
    ownerKeeps: () => <Hint>{named('ownerKeeps', owner)}</Hint>,
  };

  const render = (block: MineBlock) => {
    if (block.kind !== 'copyOffer') return renderers[block.kind]();
    const by = waitingCopy?.causedByDisplayName;
    const title = named(block.why === 'Removed' ? 'removedTitle' : 'offByTitle', by);
    return (
      <Box icon={block.why === 'Removed' ? UserMinus : Users} title={title} plain busy={busy}>
        <p className="m-0">
          {block.why === 'Removed' && `${t('book.together.stillOnTrip')} `}
          {t('book.together.copyBody', { date: at })}
        </p>
        <Actions>
          <ActionButton sheet={sheet} focusKey="copy" icon={Copy} green disabled={busy} busyText={progress('copy')} onClick={takeCopy}>
            {t('book.together.makeCopy')}
          </ActionButton>
          <ActionButton sheet={sheet} focusKey="not-now" disabled={busy}
            onClick={() => {
              onNotNow();
              if (noteKey) setDismissed(noteKey, true);
            }}
          >
            {t('book.together.notNow')}
          </ActionButton>
        </Actions>
      </Box>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        {minePlan(trip, dismissed).map((block) => (
          <div key={block.kind}>{render(block)}</div>
        ))}
      </div>
      <Failure problem={step.problemAt(AT)} />
    </>
  );
}
