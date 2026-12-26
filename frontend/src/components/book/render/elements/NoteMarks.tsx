import { useTranslation } from 'react-i18next';
import { NOTE_CUT } from '../../config/noteDesigns';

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
