import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { focusBook } from '../../selectors';
import type { UseBookResult } from '../../state/useBook';
import { useChapterMembership } from '../../state/useChapterMembership';

export type NoteStep = 'Accept' | 'Decline' | 'Copy';

export function useNoteAction(chapterOf: UseBookResult['chapter'], tripId: string) {
  const { t } = useTranslation();
  const membership = useChapterMembership(chapterOf);
  const [busy, setBusy] = useState<NoteStep | null>(null);
  const [problem, setProblem] = useState<'failed' | 'unsaved' | null>(null);

  const run = async (step: NoteStep) => {
    setBusy(step);
    setProblem(null);
    const outcome = step === 'Copy' ? await membership.takeCopy(tripId) : await membership.answer(tripId, step);
    setBusy(null);
    if (outcome === 'failed' || outcome === 'unsaved') setProblem(outcome);
    else focusBook();
  };

  return { busy, run, error: problem ? t(problem === 'unsaved' ? 'book.note.unsaved' : 'book.note.failed') : null };
}
