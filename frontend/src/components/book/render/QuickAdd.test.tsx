import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { AttachmentDto } from '@/lib/types';
import type { RevisionedStatus } from '../state/revisionedDocumentController';
import type { UseBookResult } from '../state/useBook';
import { QuickAdd } from './QuickAdd';

beforeAll(() => setAppLocale('en'));

const TARGET = { tripId: 't1', pageId: 'p1', date: '2026-06-15', dayNumber: 2, title: 'Harbour' };

function fakeBook(status: RevisionedStatus, overrides: Partial<UseBookResult> = {}) {
  const loadLatest = vi.fn();
  const overwrite = vi.fn();
  const book = {
    today: '2026-06-15',
    quickAddTarget: TARGET,
    chapter: () => ({ status, loadLatest, overwrite }),
    quickAdd: vi.fn(() => ({ tripId: 't1', pageId: 'p1', elementId: 'e' })),
    uploadPhoto: vi.fn(async () => ({ id: 'att-9' }) as AttachmentDto),
    ...overrides,
  } as unknown as UseBookResult;
  return { book, loadLatest, overwrite };
}

describe('QuickAdd pad', () => {
  it('names the page it adds to', () => {
    render(<QuickAdd book={fakeBook('idle').book} variant="pad" />);
    expect(screen.getByText('Harbour')).toBeInTheDocument();
    expect(screen.getByText('Today, Mon, Jun 15')).toBeInTheDocument();
  });

  it('is absent when no chapter can take an addition', () => {
    const { container } = render(<QuickAdd book={fakeBook('idle', { quickAddTarget: null }).book} variant="pad" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('on a conflict says so and offers load latest and overwrite, each acting once', () => {
    const { book, loadLatest, overwrite } = fakeBook('conflict');
    render(<QuickAdd book={book} variant="pad" />);
    expect(screen.getByTestId('sync-conflict')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sync-load-latest'));
    expect(loadLatest).toHaveBeenCalledOnce();
    expect(overwrite).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('sync-overwrite'));
    expect(overwrite).toHaveBeenCalledOnce();
  });

  it('on a failed save says so without offering to overwrite', () => {
    render(<QuickAdd book={fakeBook('error').book} variant="pad" />);
    expect(screen.getByTestId('sync-error')).toBeInTheDocument();
    expect(screen.queryByTestId('sync-overwrite')).toBeNull();
  });

  it('shows nothing about syncing while the chapter is saved or saving', () => {
    for (const status of ['idle', 'saving', 'saved'] as const) {
      const { unmount } = render(<QuickAdd book={fakeBook(status).book} variant="pad" />);
      expect(screen.queryByTestId('sync-conflict')).toBeNull();
      expect(screen.queryByTestId('sync-error')).toBeNull();
      unmount();
    }
  });

  it('a note goes through quickAdd for the target chapter and a blank one does not', () => {
    const { book } = fakeBook('idle');
    render(<QuickAdd book={book} variant="pad" />);
    fireEvent.click(screen.getByTestId('quick-add-note'));
    expect(screen.getByTestId('quick-add-submit')).toBeDisabled();
    fireEvent.change(screen.getByTestId('quick-add-text'), { target: { value: '  a line  ' } });
    fireEvent.click(screen.getByTestId('quick-add-submit'));
    expect(book.quickAdd).toHaveBeenCalledWith('note', { text: 'a line', tripId: 't1' });
    expect(screen.getByRole('status')).toHaveTextContent('Added to Harbour');
  });

  it('photos are uploaded to the target trip, then added one by one', async () => {
    const { book } = fakeBook('idle');
    render(<QuickAdd book={book} variant="pad" />);
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('quick-add-files'), { target: { files: [file] } });
    await waitFor(() => expect(book.quickAdd).toHaveBeenCalledWith('photo', { attachmentId: 'att-9', tripId: 't1' }));
    expect(book.uploadPhoto).toHaveBeenCalledWith('t1', file);
  });

  it('a failed upload is reported and adds nothing', async () => {
    const { book } = fakeBook('idle', { uploadPhoto: vi.fn(async () => Promise.reject(new Error('no'))) });
    render(<QuickAdd book={book} variant="pad" />);
    fireEvent.change(screen.getByTestId('quick-add-files'), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    expect(await screen.findByText('That could not be added')).toBeInTheDocument();
    expect(book.quickAdd).not.toHaveBeenCalled();
  });
});
