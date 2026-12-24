import type { ReactNode } from 'react';
import { DESK_BAR_H } from '../config/shell';

export function SharedTitleBar({ title, counter }: { title: string; counter: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center px-6 text-[var(--book-desk-muted)]" style={{ height: DESK_BAR_H }}>
      <b className="min-w-0 flex-1 truncate text-lg font-semibold text-[var(--book-desk-ink)]" style={{ fontFamily: 'var(--font-serif)' }}>
        {title}
      </b>
      {counter}
    </div>
  );
}
