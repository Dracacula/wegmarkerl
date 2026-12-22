import { useState, type KeyboardEvent } from 'react';
import { ChevronRight, User, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Switch } from '@/components/ui';
import type { JournalTripDto } from '@/lib/types';
import { FILL_MODE_OPTIONS } from '../config/fillModes';
import { FOCUS } from '../config/shell';
import type { ChapterSharing } from '../domain/chapterSharing';
import type { FillMode } from '../domain/chapterTypes';
import type { MembershipOutcome } from '../state/useChapterMembership';
import { radioArrowTarget } from './radioArrowTarget';
import { LABEL, SUBTLE } from './sharingStyles';

interface Props {
  trip: JournalTripDto;
  sharing: ChapterSharing;
  fillMode: FillMode;
  setSharedEnabled(tripId: string, enabled: boolean): Promise<MembershipOutcome>;
  chooseMembership(tripId: string, useShared: boolean): Promise<MembershipOutcome>;
  onOpenFill(): void;
}

type Membership = 'shared' | 'personal';
const CHOICES: readonly Membership[] = ['shared', 'personal'];

function SharedSwitch({ enabled, busy, onChange }: { enabled: boolean; busy: boolean; onChange(next: boolean): void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0">
        <b id="chapter-shared-label" className="block text-[13px] font-semibold text-[var(--book-ink)]">
          {t('book.chapterSettings.shared')}
        </b>
        <span className={SUBTLE}>{t('book.chapterSettings.sharedHint')}</span>
      </span>
      <Switch
        data-testid="chapter-shared-switch"
        aria-labelledby="chapter-shared-label"
        checked={enabled}
        disabled={busy}
        onCheckedChange={onChange}
        className="mt-0.5 data-[state=checked]:bg-[var(--book-green)]"
      />
    </div>
  );
}

function MembershipChoice({ owner, value, busy, onChange }: { owner: string | null | undefined; value: Membership; busy: boolean; onChange(next: Membership): void }) {
  const { t } = useTranslation();
  const move = (event: KeyboardEvent, from: number) => {
    const next = radioArrowTarget(event, CHOICES, from);
    if (!next) return;
    onChange(next);
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-testid="chapter-choice-${next}"]`)?.focus();
  };
  return (
    <div>
      <span id="chapter-choice-label" className={LABEL}>
        {t('book.chapterSettings.choice')}
      </span>
      <div role="radiogroup" aria-labelledby="chapter-choice-label" className="flex flex-col gap-2">
        {CHOICES.map((choice, index) => {
          const on = choice === value;
          const Icon = choice === 'shared' ? Users : User;
          const body = choice === 'shared' ? (owner ? t('book.chapterSettings.sharedOptionBody', { owner }) : t('book.chapterSettings.sharedOptionBodyNoOwner')) : t('book.chapterSettings.personalOptionBody');
          return (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={busy}
              data-testid={`chapter-choice-${choice}`}
              onClick={() => !on && onChange(choice)}
              onKeyDown={(event) => move(event, index)}
              className={`relative flex flex-col items-stretch rounded-xl border-0 p-3 pr-10 text-left disabled:opacity-60 ${FOCUS}`}
              style={{ background: on ? 'var(--book-green-soft)' : 'var(--book-pop)', boxShadow: on ? 'inset 0 0 0 2px var(--book-green)' : 'inset 0 0 0 1px var(--book-rule-strong)' }}
            >
              <span aria-hidden="true" className="absolute right-3 top-3 size-[18px] rounded-full" style={{ boxShadow: on ? 'inset 0 0 0 5.5px var(--book-green)' : 'inset 0 0 0 1.5px var(--book-ink-3)' }} />
              <b className="flex items-center gap-2 text-sm font-semibold">
                <Icon aria-hidden="true" width={15} height={15} className="text-[var(--book-green-ink)]" />
                {t(`book.chapterSettings.${choice}Option`)}
              </b>
              <span className="mt-0.5 text-[13px] leading-[1.4] text-[var(--book-ink-2)]">{body}</span>
            </button>
          );
        })}
      </div>
      <p className={`m-0 mt-2.5 ${SUBTLE}`}>{t('book.chapterSettings.choiceHint')}</p>
    </div>
  );
}

export function chapterSettingsSubtitle(t: (key: string, options?: Record<string, unknown>) => string, sharing: ChapterSharing, chapterName: string): string {
  const { sharedSwitch, membershipChoice } = sharing.settings;
  return sharedSwitch || membershipChoice ? chapterName : t('book.chapterSettings.yourChapter', { title: chapterName });
}

export function ChapterSettingsBody({ trip, sharing, fillMode, setSharedEnabled, chooseMembership, onOpenFill }: Props) {
  const { t } = useTranslation();
  const { settings } = sharing;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'failed' | 'unsaved' | null>(null);
  const FillIcon = FILL_MODE_OPTIONS.find((option) => option.id === fillMode)!.icon;

  const run = async (change: Promise<MembershipOutcome>) => {
    setBusy(true);
    setProblem(null);
    const outcome = await change;
    setBusy(false);
    if (outcome !== 'ok') setProblem(outcome);
  };

  const parts = [
    settings.sharedSwitch && <SharedSwitch key="switch" enabled={trip.sharedJournalEnabled === true} busy={busy} onChange={(next) => void run(setSharedEnabled(trip.tripId, next))} />,
    settings.membershipChoice && <MembershipChoice key="choice" owner={trip.ownerDisplayName} value={sharing.membership} busy={busy} onChange={(next) => void run(chooseMembership(trip.tripId, next === 'shared'))} />,
    settings.fillRow && (
      <button
        key="fill"
        type="button"
        data-testid="chapter-fill-row"
        onClick={onOpenFill}
        className={`flex w-full items-center gap-3 rounded-xl border-0 bg-transparent p-0 text-left ${FOCUS}`}
      >
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-[var(--book-brass-ink)]" style={{ background: 'var(--book-brass-soft)' }}>
          <FillIcon width={16} height={16} />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[13px] font-semibold text-[var(--book-ink)]">{t('book.chapterSettings.fillRow')}</b>
          <span className={SUBTLE}>{t(`book.fill.modes.${fillMode}.name`)}</span>
        </span>
        <ChevronRight aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-ink-3)]" />
      </button>
    ),
  ].filter(Boolean);

  return (
    <div className="flex flex-col" data-testid="chapter-settings-body">
      {parts.map((part, index) => (
        <div key={index} className={index > 0 ? 'mt-3.5 border-0 border-t border-solid pt-3.5' : ''} style={index > 0 ? { borderColor: 'var(--book-rule-strong)' } : undefined}>
          {part}
        </div>
      ))}
      {problem && (
        <p role="alert" data-testid="chapter-settings-error" className="m-0 mt-3 text-[13px] font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
          {t(problem === 'unsaved' ? 'book.chapterSettings.unsaved' : 'book.chapterSettings.failed')}
        </p>
      )}
    </div>
  );
}
