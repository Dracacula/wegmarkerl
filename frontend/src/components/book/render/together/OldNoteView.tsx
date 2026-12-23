import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS } from '../../config/shell';
import type { Size } from './parts';

export function OldNoteView({ text, onBack, sheet }: Size & { text: string; onBack(): void }) {
  const { t } = useTranslation();
  return (
    <div data-testid="together-old-note">
      <button type="button" data-focus="note-back" className={`-mt-1 mb-2 inline-flex items-center gap-1 rounded-lg border-0 bg-transparent p-0 text-[13px] font-semibold text-[var(--book-ink)] ${sheet ? 'min-h-11' : 'min-h-8'} ${FOCUS}`} onClick={onBack}>
        <ChevronLeft aria-hidden="true" width={16} height={16} />
        {t('book.together.back')}
      </button>
      <p className="m-0 whitespace-pre-wrap font-serif text-sm leading-relaxed text-[var(--book-ink)] [overflow-wrap:anywhere]">{text}</p>
    </div>
  );
}
