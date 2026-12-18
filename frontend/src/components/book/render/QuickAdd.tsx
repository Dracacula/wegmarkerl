import { useRef, useState } from 'react';
import { ImagePlus, PencilLine, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import { TRAY } from '../config/tray';
import { CHAPTER_LIMITS } from '../config/stage';
import type { UseBookResult } from '../state/useBook';
import { formatPageDate } from './pageDates';
import { SyncNotice } from './SyncNotice';

export type QuickAddVariant = 'pad' | 'button' | 'bar';

type QuickAddBook = Pick<UseBookResult, 'quickAddTarget' | 'quickAdd' | 'uploadPhoto' | 'chapter' | 'today'>;

const FOCUS = 'outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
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

/** The notepad on the desk, or one button that opens the same notepad. It adds without entering design mode. */
export function QuickAdd({ book, variant }: { book: QuickAddBook; variant: QuickAddVariant }) {
  const { t } = useTranslation();
  if (!book.quickAddTarget) return null;

  if (variant === 'button' || variant === 'bar') {
    const bar = variant === 'bar';
    return (
      <Popover
        align="end"
        side={bar ? 'top' : 'bottom'}
        trigger={
          <button
            type="button"
            data-testid="quick-add-open"
            aria-label={t('book.tray.quick.open')}
            className={`inline-flex items-center gap-1.5 rounded-full border-0 text-sm font-semibold ${bar ? 'h-10 px-4' : 'h-9 px-3'} ${FOCUS}`}
            style={{
              background: bar ? 'var(--book-pin)' : 'var(--book-pop)',
              color: bar ? 'var(--book-on-brass)' : 'var(--book-ink)',
              boxShadow: bar ? '0 0 0 1px var(--book-brass-ink), 0 3px 8px -2px rgb(40 30 10/.4)' : '0 0 0 1.5px var(--book-brass), 0 4px 10px -3px rgb(40 30 10/.35)',
            }}
          >
            <Plus aria-hidden="true" width={bar ? 18 : 16} height={bar ? 18 : 16} className={bar ? undefined : 'text-[var(--book-brass-ink)]'} />
            <span className={bar ? 'min-w-0 truncate' : 'max-sm:sr-only'}>{t('book.tray.quick.open')}</span>
          </button>
        }
      >
        <QuickAddBody book={book} />
      </Popover>
    );
  }

  return (
    <aside
      aria-label={t('book.tray.quick.label')}
      data-testid="quick-add-pad"
      data-no-book-swipe="true"
      className="relative rounded-[3px]"
      style={{
        width: TRAY.pad.w,
        padding: '22px 12px 12px',
        background: 'var(--book-paper)',
        color: 'var(--book-ink)',
        boxShadow: '0 0 0 1px var(--book-desk-line), 2px 2px 0 var(--book-paper-edge), 4px 4px 0 var(--book-deck), 6px 10px 18px -6px rgb(40 30 10/.35)',
      }}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-3 rounded-t-[3px]" style={{ background: 'var(--book-weave), var(--book-linen)' }} />
      <QuickAddBody book={book} />
    </aside>
  );
}
