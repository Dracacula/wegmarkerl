import type { ReactNode } from 'react';
import { PAGE_FLAG } from '../config/shell';

interface Props {
  testId: string;
  data?: Record<string, string | undefined>;
  children: ReactNode;
}

/** The paper tab above a page in design mode; what it says is up to the page. */
export function PageFlagFrame({ testId, data, children }: Props) {
  return (
    <div
      data-testid={testId}
      {...Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]))}
      data-no-book-swipe="true"
      onPointerDown={(event) => event.stopPropagation()}
      className="flex items-center gap-2 overflow-hidden whitespace-nowrap pb-1.5 pl-2.5 pr-1 text-xs text-[var(--book-ink-3)]"
      style={{
        height: PAGE_FLAG.h,
        borderRadius: '5px 5px 0 0',
        background: 'var(--book-grain), var(--book-paper-warm)',
        boxShadow: '0 0 0 1px var(--book-desk-line), 0 -2px 5px -1px rgb(20 16 8/.2)',
      }}
    >
      {children}
    </div>
  );
}
