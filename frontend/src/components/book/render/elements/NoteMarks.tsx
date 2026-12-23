import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { NOTE_CUT } from '../../config/noteDesigns';
import { FOCUS } from '../../config/shell';

export function NoteReadTrigger({ onOpen }: { onOpen(origin: HTMLElement): void }) {
  const { t } = useTranslation();
  const name = t('book.elements.noteReadAll');
  return (
    <button
      type="button"
      data-turn-through="true"
      className={cn('pointer-events-auto', NOTE_CUT.trigger, FOCUS, 'focus-visible:outline-offset-2')}
      aria-label={name}
      title={name}
      onClick={(event) => onOpen(event.currentTarget)}
    />
  );
}

/** No handler of its own: a press on it is a press on the note, which selects and drags it. */
export function NoteCutTag({ elementId }: { elementId: string }) {
  const { t } = useTranslation();
  const hint = t('book.elements.noteCutOffHint');
  return (
    <span data-testid={`book-note-cut-${elementId}`} className={NOTE_CUT.tag} style={{ fontFamily: 'var(--font-label)' }} title={hint}>
      {t('book.elements.noteCutOff')}
      <span className="sr-only">: {hint}</span>
    </span>
  );
}
