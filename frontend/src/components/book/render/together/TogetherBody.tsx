import { useState, type ReactNode } from 'react';
import { Archive, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../../config/shell';
import { useChapterPeople } from '../../state/useChapterPeople';
import { ArchiveList } from '../archive/ArchiveList';
import { MinePart } from './MinePart';
import { OwnerSwitch } from './OwnerSwitch';
import { Chip, ROW_TEXT, ROW_TITLE, type Size } from './parts';
import { PeopleList } from './PeopleList';
import { minePlan, sharingOf } from './togetherModel';
import { useKeptFocus } from './useKeptFocus';
import { useStep } from './useStep';
import type { TogetherProps } from './useTogetherPanel';

type Confirm = { kind: 'leave' } | { kind: 'off' } | { kind: 'remove'; userId: string };

const FIRST_FOCUS = { leave: 'stay', off: 'off-no', remove: 'remove-no' } as const;
const openedBy = (confirm: Confirm) => (confirm.kind === 'remove' ? `remove:${confirm.userId}` : confirm.kind === 'off' ? 'switch' : 'leave');

function Sections({ parts }: { parts: readonly ReactNode[] }) {
  return parts.filter(Boolean).map((part, index) => (
    <div key={index} className={index > 0 ? 'mt-3.5 border-0 border-t border-solid border-[var(--book-rule-strong)] pt-3.5' : ''}>
      {part}
    </div>
  ));
}

function ArchiveRow({ trip, onOpen }: { trip: JournalTripDto; onOpen(): void }) {
  const { t } = useTranslation();
  const count = sharingOf(trip).archivedChapterCount;
  return (
    <button type="button" data-focus="archive" data-testid="together-archive" onClick={onOpen} className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border-0 bg-transparent p-0 text-left ${FOCUS}`}>
      <Chip icon={Archive} />
      <span className="min-w-0 flex-1">
        <b className={ROW_TITLE}>{t('book.together.archiveRow')}</b>
        <small className={ROW_TEXT}>{count > 0 ? t('book.together.archiveCount', { count }) : t('book.together.archiveEmpty')}</small>
      </span>
      <ChevronRight aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-ink-3)]" />
    </button>
  );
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
      {view === 'archive' ? (
        <ArchiveList
          tripId={trip.tripId}
          backLabel={t('book.together.back')}
          onBack={() => {
            focus.aim('archive');
            setView('main');
          }}
          onRead={onReadArchived}
        />
      ) : (
        <Sections
          parts={
            owner
              ? [
                  <OwnerSwitch key="switch" trip={trip} membership={membership} step={step} confirming={confirm?.kind === 'off'} setConfirming={(next) => ask(next ? { kind: 'off' } : null)} sheet={sheet} />,
                  confirm?.kind !== 'off' && people,
                ]
              : [mine, people, <ArchiveRow key="archive" trip={trip} onOpen={() => setView('archive')} />]
          }
        />
      )}
    </div>
  );
}
