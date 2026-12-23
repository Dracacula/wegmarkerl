import { Check, Eye, LogOut, Mail, User, UserMinus, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalPersonAction, JournalPersonDto, JournalMemberState } from '@/lib/types';
import type { ChapterPeople } from '../../state/useChapterPeople';
import { LABEL, SUBTLE } from '../sharingStyles';
import { ActionButton, Actions, Box, Chip, Failure, ROW_TEXT, ROW_TITLE, type Size } from './parts';
import { initialOf } from './togetherModel';
import type { Step } from './useStep';

interface Props extends Size {
  roster: ChapterPeople;
  userId: string | undefined;
  manage: boolean;
  step: Step;
  removing: string | null;
  setRemoving(userId: string | null): void;
}

const STATES: Record<JournalMemberState, { icon: LucideIcon; key: string }> = {
  None: { icon: User, key: 'none' },
  Joined: { icon: Check, key: 'joined' },
  Invited: { icon: Mail, key: 'invited' },
  Declined: { icon: X, key: 'declined' },
  Left: { icon: LogOut, key: 'left' },
  Removed: { icon: UserMinus, key: 'removed' },
};

function Status({ person }: { person: JournalPersonDto }) {
  const { t } = useTranslation();
  if (person.role === 'Owner') return <small className={ROW_TEXT}>{t('book.together.role.owner')}</small>;
  const viewer = person.role === 'Viewer';
  const state = STATES[person.inSharedChapter ? 'Joined' : person.state];
  const Icon = viewer ? Eye : state.icon;
  const joined = !viewer && person.inSharedChapter;
  return (
    <small className={`flex items-center gap-1 ${ROW_TEXT} ${joined ? 'font-semibold !text-[var(--book-green-ink)]' : ''}`}>
      <Icon aria-hidden="true" width={12} height={12} className="shrink-0" />
      <span className="min-w-0">{viewer ? t('book.together.role.viewer') : t(`book.together.state.${state.key}`)}</span>
    </small>
  );
}

export function PeopleList({ roster, userId, manage, step, removing, setRemoving, sheet }: Props) {
  const { t } = useTranslation();
  const { busy, pending } = step;
  const { people } = roster;
  const nameOf = (person: JournalPersonDto) => person.displayName.trim() || t('book.together.unnamed');
  const act = async (person: JournalPersonDto, action: JournalPersonAction) => {
    const done = await step.run(`${action}:${person.userId}`, person.userId, () => roster.act(person.userId, action));
    if (done) setRemoving(null);
  };
  const progress = (action: JournalPersonAction, person: JournalPersonDto) =>
    pending === `${action}:${person.userId}` && t(`book.together.busy.${action.toLowerCase()}`);

  const actionOf = (person: JournalPersonDto) => {
    if (!manage || person.role !== 'Editor') return null;
    const name = nameOf(person);
    if (person.inSharedChapter) {
      const label = t('book.together.removeAria', { name });
      return (
        <button
          type="button"
          data-focus={`remove:${person.userId}`}
          aria-label={label}
          title={label}
          disabled={busy}
          onClick={() => setRemoving(person.userId)}
          className={`grid shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-ink-3)] enabled:hover:bg-[var(--book-brass-soft)] disabled:opacity-60 ${sheet ? 'size-11' : 'size-8'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]`}
        >
          <UserMinus aria-hidden="true" width={16} height={16} />
        </button>
      );
    }
    const action: JournalPersonAction = person.state === 'Invited' ? 'Withdraw' : 'Invite';
    return (
      <ActionButton
        sheet={sheet}
        focusKey={`person:${person.userId}`}
        disabled={busy}
        aria-label={action === 'Withdraw' ? t('book.together.withdrawAria', { name }) : undefined}
        busyText={progress(action, person)}
        onClick={() => void act(person, action)}
      >
        {t(action === 'Withdraw' ? 'book.together.withdraw' : person.state === 'None' ? 'book.together.invite' : 'book.together.inviteAgain')}
      </ActionButton>
    );
  };

  return (
    <div>
      <span className={LABEL}>{t(manage ? 'book.together.people' : 'book.together.inChapter')}</span>
      {!people && (
        <>
          {roster.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2">
              <span className={SUBTLE}>{t('book.together.peopleFailed')}</span>
              <ActionButton sheet={sheet} focusKey="reload" onClick={roster.reload}>
                {t('book.together.reload')}
              </ActionButton>
            </div>
          ) : (
            <p role="status" className={`m-0 ${SUBTLE}`}>
              {t('book.together.loading')}
            </p>
          )}
        </>
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {people?.map((person) => {
          const name = nameOf(person);
          return (
            <li key={person.userId} data-testid="together-person">
              {removing === person.userId && person.inSharedChapter ? (
                <Box title={t('book.together.removeTitle', { name })} plain busy={busy}>
                  <p className="m-0">{t('book.together.removeBody', { name })}</p>
                  <Actions>
                    <ActionButton sheet={sheet} focusKey="remove-yes" green disabled={busy} busyText={progress('Remove', person)} onClick={() => void act(person, 'Remove')}>
                      {t('book.together.removeConfirm')}
                    </ActionButton>
                    <ActionButton sheet={sheet} focusKey="remove-no" disabled={busy} onClick={() => setRemoving(null)}>
                      {t('book.together.removeKeep', { name })}
                    </ActionButton>
                  </Actions>
                </Box>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Chip initial={initialOf(name)} />
                  <span className="min-w-[7rem] flex-1">
                    <b className={ROW_TITLE}>{person.userId === userId ? t('book.together.youName', { name }) : name}</b>
                    <Status person={person} />
                  </span>
                  <span className="ml-auto">{actionOf(person)}</span>
                </div>
              )}
              <Failure problem={step.problemAt(person.userId)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
