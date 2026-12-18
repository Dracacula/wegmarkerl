import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { RevisionedStatus } from '../state/revisionedDocumentController';
import { SaveStatus } from './SaveStatus';

beforeAll(() => setAppLocale('en'));

const chapters = [{ tripId: 't1', title: 'Trip' }];
const book = (status: RevisionedStatus) => ({ chapter: () => ({ status, loadLatest: vi.fn(), overwrite: vi.fn() }) }) as never;

describe('SaveStatus', () => {
  it('says Saved, and Saving… while a save runs, as live text a screen reader hears', () => {
    const { rerender } = render(<SaveStatus book={book('saved')} chapters={chapters} iconOnly={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    rerender(<SaveStatus book={book('saving')} chapters={chapters} iconOnly={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
  });

  it('keeps the words as hidden text when only its icon shows', () => {
    render(<SaveStatus book={book('saved')} chapters={chapters} iconOnly />);
    const status = screen.getByRole('status', { name: 'Saved' });
    expect(status.querySelector('.sr-only')).toHaveTextContent('Saved');
  });

  it('turns into the sync problem button when a save was refused, with its name in both forms', () => {
    const { rerender } = render(<SaveStatus book={book('error')} chapters={chapters} iconOnly={false} />);
    expect(screen.getByTestId('sync-bar')).toHaveTextContent('Changes not saved');
    rerender(<SaveStatus book={book('conflict')} chapters={chapters} iconOnly />);
    expect(screen.getByTestId('sync-bar')).toHaveTextContent('');
    expect(screen.getByTestId('sync-bar')).toHaveAccessibleName('Changes not saved');
    expect(screen.queryByTestId('save-status')).toBeNull();
  });
});
