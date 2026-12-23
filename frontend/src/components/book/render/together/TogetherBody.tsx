import { useState, type ReactNode } from 'react';
import { Archive, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChapterPeople } from '../../state/useChapterPeople';
import { ArchiveList } from '../archive/ArchiveList';
import { MinePart } from './MinePart';
import { OwnerSwitch, type OwnerQuestion } from './OwnerSwitch';
import { OldNoteView } from './OldNoteView';
import { LinkRow, type Size } from './parts';
import { PeopleList } from './PeopleList';
import { keptPrivateNote, minePlan, sharingOf } from './togetherModel';
import { useKeptFocus } from './useKeptFocus';
import { useStep } from './useStep';
import type { TogetherProps, TogetherView } from './useTogetherPanel';

type Confirm = { kind: 'leave' } | { kind: 'remove'; userId: string } | OwnerQuestion;

const FIRST_FOCUS = { leave: 'stay', off: 'off-no', remove: 'remove-no', note: 'note-leave' } as const;
const openedBy = (confirm: Confirm) => (confirm.kind === 'remove' ? `remove:${confirm.userId}` : confirm.kind === 'leave' ? 'leave' : 'switch');

function Sections({ parts }: { parts: readonly ReactNode[] }) {
  return parts.filter(Boolean).map((part, index) => (
    <div key={index} className={index > 0 ? 'mt-3.5 border-0 border-t border-solid border-[var(--book-rule-strong)] pt-3.5' : ''}>
      {part}
    </div>
  ));
}

export function TogetherBody({ trip, userId, membership, view, setView, onReadArchived, sheet }: TogetherProps & Size) {
  const { t } = useTranslation();
  const owner = trip.role === 'Owner';
  const sharing = sharingOf(trip);
  const listed = sharing.enabled && trip.role !== 'Viewer';
  const roster = useChapterPeople(trip.tripId, listed);
  const step = useStep();
  const focus = useKeptFocus(step.busy);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const question = confirm?.kind === 'off' || (confirm?.kind === 'note' && !sharing.enabled) ? confirm : null;
  const keptNote = owner ? keptPrivateNote(sharing, membership.docOf(trip.tripId)) : null;
  const open = (next: TogetherView, focusKey: string) => {
    focus.aim(focusKey);
    setView(next);
  };

  const ask = (next: Confirm | null) => {
    if (next) focus.aim(FIRST_FOCUS[next.kind]);
    else if (confirm) focus.aim(openedBy(confirm));
    step.clear();
    setConfirm(next);
  };
  const people = listed && (
    <PeopleList
      roster={roster}
      userId={userId}
      manage={owner}
      step={step}
      removing={confirm?.kind === 'remove' ? confirm.userId : null}
      setRemoving={(target) => ask(target === null ? null : { kind: 'remove', userId: target })}
      sheet={sheet}
    />
  );
  const mine = !owner && (confirm?.kind === 'leave' || minePlan(trip, false).length > 0) && (
    <MinePart
      trip={trip}
      membership={membership}
      step={step}
      leaving={confirm?.kind === 'leave' && sharing.inSharedChapter}
      setLeaving={(next) => ask(next ? { kind: 'leave' } : null)}
      onNotNow={() => focus.aim('copy')}
      sheet={sheet}
    />
  );

  return (
    <div ref={focus.root} tabIndex={-1} onFocus={focus.onFocus} className="outline-none" data-testid="together-body">
      {view === 'note' && keptNote ? (
        <OldNoteView text={keptNote} sheet={sheet} onBack={() => open('main', 'old-note')} />
      ) : view === 'archive' ? (
        <ArchiveList
          tripId={trip.tripId}
          backLabel={t('book.together.back')}
          onBack={() => open('main', 'archive')}
          onRead={onReadArchived}
        />
      ) : (
        <Sections
          parts={
            owner
              ? [
                  <OwnerSwitch key="switch" trip={trip} membership={membership} step={step} question={question} ask={ask} aim={focus.aim} sheet={sheet} />,
                  !question && people,
                  !question && keptNote && (
                    <LinkRow key="note" icon={Lock} title={t('book.together.oldNote')} text={t('book.together.oldNoteRow')} focusKey="old-note" testId="together-old-note-row" onOpen={() => open('note', 'note-back')} />
                  ),
                ]
              : [
                  mine,
                  people,
                  <LinkRow
                    key="archive"
                    icon={Archive}
                    title={t('book.together.archiveRow')}
                    text={sharing.archivedChapterCount > 0 ? t('book.together.archiveCount', { count: sharing.archivedChapterCount }) : t('book.together.archiveEmpty')}
                    focusKey="archive"
                    testId="together-archive"
                    onOpen={() => setView('archive')}
                  />,
                ]
          }
        />
      )}
    </div>
  );
}
