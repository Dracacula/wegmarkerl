import { useEffect, useRef, type RefObject } from 'react';
import { Copy, Mail, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { ARCHIVE_LIMIT_PER_TRIP } from '../../config/membership';
import { FOCUS } from '../../config/shell';
import type { BookMode } from '../../domain/stageScale';
import { focusBook } from '../../selectors';
import type { UseBookResult } from '../../state/useBook';
import { CARD } from './config';
import { NoteAlert, NoteButton } from './NoteButton';
import { archiveFull, listNames, oneFullStop, shortName, type Note } from './noteModel';
import { setDismissed, useDismissed } from './noteStore';
import { useNoteAction, type NoteStep } from './useNoteAction';

interface Props {
  trip: JournalTripDto;
  note: Note;
  chapterOf: UseBookResult['chapter'];
  mode: BookMode;
  /** The half of the spread the chapter is open on. */
  side: 'left' | 'right';
  /** The book shows only this one page of a spread. */
  alone?: boolean;
  /** A page is turning under it; it keeps its state. */
  hidden?: boolean;
}

/** Sits on one half of the spread, or on the single page. */
function place(mode: BookMode, onLeftHalf: boolean, inset: number, single: { left?: number | string; right?: number | string }) {
  if (mode === 'single') return single;
  return !onLeftHalf ? { right: `min(${inset}px, 6%)` } : { right: `calc(50% + min(${inset}px, 6%))` };
}

function Question({ trip, note, chapterOf, mode, side, alone = false, card }: Omit<Props, 'hidden'> & { card: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  const { busy, run, error } = useNoteAction(chapterOf, trip.tripId);
  const invitation = note.kind === 'invitation';
  const sharing = trip.sharing!;
  const inviter = trip.ownerDisplayName ?? sharing.sharedWith[0];
  const actor = sharing.waitingCopy?.causedByDisplayName;
  const heading = (nameOf: (name: string) => string) =>
    invitation
      ? inviter ? t('book.note.invitedBy', { name: nameOf(inviter) }) : t('book.note.invited')
      : note.kind === 'removed'
        ? actor ? t('book.note.removedBy', { name: nameOf(actor) }) : t('book.note.removed')
        : actor ? t('book.note.offBy', { name: nameOf(actor) }) : t('book.note.off');
  const full = invitation && archiveFull(trip);
  const buttonH = mode === 'single' ? 44 : 32;
  const step = (name: NoteStep, label: string, pendingLabel: string) => ({
    height: buttonH,
    pending: busy === name,
    disabled: busy !== null,
    onClick: () => void run(name),
    children: busy === name ? pendingLabel : label,
  });
  const closeSize = mode === 'single' ? 'h-11 w-11' : 'h-8 w-8';

  return (
    <div
      ref={card}
      role="region"
      aria-label={heading((name) => name)}
      tabIndex={-1}
      data-testid="chapter-note"
      data-turn-through="true"
      className={`pointer-events-auto absolute flex flex-col rounded-[3px] font-sans text-[13px] leading-[1.45] text-[var(--book-ink-2)] ${FOCUS}`}
      style={{
        ...place(mode, side === 'left' && !alone, CARD.spread.side, { left: CARD.single.left, right: CARD.single.right }),
        bottom: mode === 'single' ? CARD.single.bottom : CARD.spread.bottom,
        width: mode === 'single' ? undefined : `min(${CARD.width}px, calc(${alone ? 100 : 50}% - ${CARD.halfGutter * 2}px))`,
        background: 'var(--book-kraft)',
        boxShadow: 'var(--book-shadow-pop)',
        transform: 'rotate(-.7deg)',
        hyphens: 'manual',
        overflowWrap: 'anywhere',
      }}
    >
      <span aria-hidden="true" className="absolute -top-2 left-1/2 -ml-8 h-4 w-16 -rotate-2" style={{ background: 'var(--book-tape)' }} />
      {invitation && (
        <button
          type="button"
          aria-label={t('book.note.putAside')}
          onClick={() => setDismissed(note.key, true)}
          className={`absolute right-0.5 top-0.5 grid place-items-center rounded-full border-0 bg-transparent text-[var(--book-ink-3)] ${closeSize} ${FOCUS}`}
        >
          <X aria-hidden="true" width={15} height={15} />
        </button>
      )}
      <div className="flex flex-col gap-3 px-4 pb-3.5 pt-4 [overflow-wrap:anywhere]">
        <div>
          <h5 className="m-0 mb-1 mr-8 text-[18px] font-normal leading-[1.3] text-[var(--book-ink)]" style={{ fontFamily: 'var(--font-hand)' }}>
            {heading(shortName)}
          </h5>
          {error ? (
            <NoteAlert>{error}</NoteAlert>
          ) : full ? (
            <p className="m-0 font-semibold text-[var(--book-ink)]">{t('book.note.limit', { count: ARCHIVE_LIMIT_PER_TRIP })}</p>
          ) : (
            <p className="m-0">
              {invitation ? (
                <>
                  {sharing.sharedWith.length > 0 ? oneFullStop(t('book.note.designTogether', { names: listNames(t, sharing.sharedWith.map(shortName)) })) : t('book.note.designShared')}
                  {trip.activeChapter && (
                    <>
                      {' '}
                      <strong className="font-semibold text-[var(--book-ink)]">{t('book.note.archives')}</strong>
                      {t('book.note.archivesRead')}
                    </>
                  )}
                </>
              ) : (
                t('book.note.copyBody')
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 [&>*]:flex-auto">
          {invitation ? (
            <>
              <NoteButton tone="green" {...step('Accept', t('book.note.accept'), t('book.note.joining'))} disabled={busy !== null || full} />
              <NoteButton tone="outline" {...step('Decline', t('book.note.decline'), t('book.note.declining'))} />
            </>
          ) : (
            <>
              <NoteButton tone="green" icon={<Copy aria-hidden="true" width={14} height={14} />} {...step('Copy', t('book.note.makeCopy'), t('book.note.copying'))} />
              <NoteButton
                tone="outline"
                height={buttonH}
                disabled={busy !== null}
                onClick={() => {
                  setDismissed(note.key, true);
                  focusBook();
                }}
              >
                {t('book.note.later')}
              </NoteButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** The paper card over the open page, or the tab a put-aside invitation leaves behind. */
export function ChapterNote({ hidden = false, ...props }: Props) {
  const { t } = useTranslation();
  const { note, mode, side, alone = false } = props;
  const dismissed = useDismissed(note.key);
  const card = useRef<HTMLDivElement>(null);
  const tab = useRef<HTMLButtonElement>(null);
  const was = useRef({ key: note.key, dismissed });

  // Focus follows the person's own put aside and pull out, never a note that just appeared.
  useEffect(() => {
    const before = was.current;
    was.current = { key: note.key, dismissed };
    if (before.key !== note.key || before.dismissed === dismissed) return;
    (dismissed ? tab : card).current?.focus({ preventScroll: true });
  }, [note.key, dismissed]);

  if (dismissed && note.kind !== 'invitation') return null;
  return (
    <div className={`pointer-events-none absolute inset-0 z-[4] ${hidden ? 'invisible' : ''}`}>
      {dismissed ? (
        <button
          ref={tab}
          type="button"
          aria-label={t('book.note.pullOut')}
          data-turn-through="true"
          onClick={() => setDismissed(note.key, false)}
          className={`pointer-events-auto absolute flex items-center gap-2 rounded-t-[3px] border-0 px-3.5 text-[15px] leading-none text-[var(--book-ink)] ${mode === 'single' ? 'h-11' : 'h-[30px]'} ${FOCUS}`}
          style={{
            ...place(mode, side === 'left' && !alone, CARD.tab.spreadSide, { right: CARD.tab.singleSide }),
            bottom: mode === 'single' ? CARD.tab.singleBottom : CARD.tab.spreadBottom,
            fontFamily: 'var(--font-hand)',
            background: 'var(--book-kraft)',
            boxShadow: 'var(--book-shadow-pop)',
            transform: 'rotate(-.7deg)',
            hyphens: 'manual',
            overflowWrap: 'anywhere',
          }}
        >
          <Mail aria-hidden="true" width={15} height={15} />
          {t('book.note.tab')}
        </button>
      ) : (
        <Question key={note.key} {...props} card={card} />
      )}
    </div>
  );
}
