import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';

/** A function, not a component: the header has to stay mounted when the book arrives. */
export function bookStatus(t: TFunction, header: ReactNode, loading: boolean) {
  return (
    <>
      {header}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <div data-testid="book-loading" role="status" className="flex flex-1 items-center justify-center text-[var(--book-desk-muted)]" style={{ background: 'var(--book-weave), var(--book-desk)' }}>
            {t('book.loading')}
          </div>
        ) : (
          <div role="alert" className="flex flex-1 items-center justify-center text-[var(--book-danger-ink)]" style={{ background: 'var(--book-desk)' }}>
            {t('book.error')}
          </div>
        )}
      </main>
    </>
  );
}
