import { useTranslation } from 'react-i18next';
import { SUBTLE } from '../sharingStyles';
import { useInnerEscape } from '../useInnerEscape';
import { ActionButton, Actions, Box, type Size } from './parts';
import type { Step } from './useStep';

interface Props extends Size {
  excerpt: string;
  step: Step;
  onAnswer(key: string, sharePrivateNote: boolean): void;
  onCancel(): void;
}

export function PrivateNoteQuestion({ excerpt, step, onAnswer, onCancel, sheet }: Props) {
  const { t } = useTranslation();
  const { busy, pending } = step;
  useInnerEscape(busy ? null : onCancel);
  const progress = (key: string) => pending === key && t('book.together.busy.on');

  return (
    <Box title={t('book.together.shareNoteTitle')} plain busy={busy}>
      <p className="m-0">{t('book.together.shareNoteBody')}</p>
      <div className="my-2.5 rounded-[10px] bg-[var(--book-pop)] px-3 py-2 font-serif text-[13px] leading-normal text-[var(--book-ink)] shadow-[inset_0_0_0_1px_var(--book-rule-strong)]">
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{excerpt}</span>
      </div>
      <p className={`m-0 ${SUBTLE}`}>{t('book.together.shareNoteKept')}</p>
      <Actions>
        <ActionButton sheet={sheet} focusKey="note-leave" green disabled={busy} busyText={progress('note-leave')} onClick={() => onAnswer('note-leave', false)}>
          {t('book.together.shareNoteLeave')}
        </ActionButton>
        <ActionButton sheet={sheet} focusKey="note-share" disabled={busy} busyText={progress('note-share')} onClick={() => onAnswer('note-share', true)}>
          {t('book.together.shareNoteShare')}
        </ActionButton>
        <ActionButton sheet={sheet} focusKey="note-cancel" disabled={busy} onClick={onCancel}>
          {t('book.together.notNow')}
        </ActionButton>
      </Actions>
    </Box>
  );
}
