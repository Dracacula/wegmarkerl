import { useRef, useState } from 'react';
import { ImagePlus, PencilLine, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import { FOCUS } from '../config/shell';
import { CHAPTER_LIMITS } from '../config/stage';
import type { UseBookResult } from '../state/useBook';
import { formatPageDate } from './pageDates';
import { SyncNotice } from './SyncNotice';

export type QuickAddVariant = 'header' | 'bar';

type QuickAddBook = Pick<UseBookResult, 'quickAddTarget' | 'quickAdd' | 'uploadPhoto' | 'chapter' | 'today'>;

const PAD_BUTTON = `flex min-h-[38px] w-full items-center gap-2 rounded-lg border-0 px-2.5 py-1 text-left text-[13px] font-semibold leading-tight ${FOCUS}`;

function QuickAddBody({ book }: { book: QuickAddBook }) {
  const { t, i18n } = useTranslation();
  const { quickAddTarget: target, today } = book;
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  if (!target) return null;

  const doc = book.chapter(target.tripId);
  const dayTitle = target.title || (target.dayNumber != null ? t('book.page.day', { number: target.dayNumber }) : '');
  const date = formatPageDate(target.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
  const heading = target.date === today ? t('book.tray.quick.today', { date }) : date;

  const addNote = () => {
    const body = text.trim();
    if (!body) return;
    if (book.quickAdd('note', { text: body, tripId: target.tripId })) {
      setText('');
      setWriting(false);
      setFailed(false);
      setAdded(true);
    }
  };

  const addPhotos = async (picked: FileList | null) => {
    if (!picked || picked.length === 0) return;
    setBusy(true);
    setFailed(false);
    setAdded(false);
    try {
      for (const file of Array.from(picked)) {
        const uploaded = await book.uploadPhoto(target.tripId, file);
        book.quickAdd('photo', { attachmentId: uploaded.id, tripId: target.tripId });
      }
      setAdded(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      if (files.current) files.current.value = '';
    }
  };

  return (
    <div data-testid="quick-add" className="flex flex-col gap-1.5" style={{ fontFamily: 'var(--font-sans)', color: 'var(--book-ink)' }}>
      <span className="font-numeric text-xs font-semibold tracking-[0.04em] text-[var(--book-green-ink)]">{heading}</span>
      <b className="mb-1.5 min-w-0 break-words text-[17px] font-medium leading-[1.15]" style={{ fontFamily: 'var(--font-serif)' }}>
        {dayTitle}
      </b>
      {doc && <SyncNotice doc={doc} />}
      {writing ? (
        <div data-no-book-swipe="true" className="flex flex-col gap-1.5">
          <textarea
            autoFocus
            rows={4}
            value={text}
            maxLength={CHAPTER_LIMITS.noteChars}
            aria-label={t('book.tray.quick.noteLabel')}
            data-testid="quick-add-text"
            onChange={(e) => setText(e.target.value)}
            className={`w-full resize-none rounded-lg border-0 p-2 text-[13px] ${FOCUS}`}
            style={{ background: 'var(--book-paper-warm)', color: 'var(--book-ink)', fontFamily: 'var(--font-hand)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' }}
          />
          <div className="flex gap-1.5">
            <button type="button" data-testid="quick-add-submit" disabled={!text.trim()} onClick={addNote} className={`${PAD_BUTTON} justify-center disabled:opacity-50`} style={{ background: 'var(--book-brass-soft)' }}>
              {t('book.tray.quick.add')}
            </button>
            <button type="button" onClick={() => setWriting(false)} className={`${PAD_BUTTON} justify-center`} style={{ boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' }}>
              {t('book.tray.quick.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <button type="button" data-testid="quick-add-note" onClick={() => { setWriting(true); setAdded(false); }} className={PAD_BUTTON} style={{ background: 'var(--book-brass-soft)' }}>
            <PencilLine aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
            <span className="min-w-0 break-words">{t('book.tray.quick.note')}</span>
          </button>
          <button type="button" data-testid="quick-add-photos" disabled={busy} onClick={() => files.current?.click()} className={`${PAD_BUTTON} disabled:opacity-60`} style={{ background: 'var(--book-brass-soft)' }}>
            <ImagePlus aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
            <span className="min-w-0 break-words">{t('book.tray.quick.photos')}</span>
          </button>
          <input ref={files} type="file" accept="image/*" multiple hidden data-testid="quick-add-files" onChange={(e) => void addPhotos(e.target.files)} />
        </>
      )}
      <p role="status" className="m-0 min-h-0 text-[12px] text-[var(--book-ink-3)]">
        {failed ? t('book.tray.quick.failed') : added ? t('book.tray.quick.added', { title: dayTitle }) : ''}
      </p>
    </div>
  );
}

/** One button that opens the notepad, in the app header or the phone bar. It adds without entering design mode. */
export function QuickAdd({ book, variant, iconOnly = false }: { book: QuickAddBook; variant: QuickAddVariant; iconOnly?: boolean }) {
  const { t } = useTranslation();
  if (!book.quickAddTarget) return null;

  const bar = variant === 'bar';
  const label = t(bar ? 'book.tray.quick.open' : 'book.tray.quick.label');
  return (
    <Popover
      align="end"
      side={bar ? 'top' : 'bottom'}
      trigger={
        <button
          type="button"
          data-testid="quick-add-open"
          aria-label={label}
          title={label}
          className={`inline-flex items-center justify-center gap-1.5 border-0 text-sm font-semibold ${
            bar ? 'h-10 rounded-full px-4' : `h-8 rounded-full ${iconOnly ? 'w-8 p-0' : 'px-3.5'}`
          } ${FOCUS}`}
          style={{
            background: 'var(--book-pop)',
            color: 'var(--book-ink)',
            boxShadow: bar ? '0 0 0 1.5px var(--book-brass), 0 4px 10px -3px rgb(40 30 10/.35)' : '0 0 0 1px var(--book-rule-strong)',
          }}
        >
          <Plus aria-hidden="true" width={bar ? 18 : 16} height={bar ? 18 : 16} className="shrink-0 text-[var(--book-brass-ink)]" />
          {!iconOnly && <span className="min-w-0 truncate whitespace-nowrap">{label}</span>}
        </button>
      }
    >
      <QuickAddBody book={book} />
    </Popover>
  );
}
