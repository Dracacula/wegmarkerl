import type { ReactNode } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { pageType } from '../../config/pageType';

/** Pencil-dashed hatched area for content that does not exist yet (sheet e). */
export function HatchedPlaceholder({
  kind,
  label,
  testId,
}: {
  kind: string;
  label: ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      data-placeholder={kind}
      className="flex h-full w-full items-center justify-center rounded-[6px] border-[1.5px] border-dashed border-[var(--book-pencil)] p-2 text-center text-[var(--book-ink-3)]"
      style={{
        backgroundImage:
          'repeating-linear-gradient(135deg, transparent 0 6px, var(--book-rule) 6px 7px)',
      }}
    >
      <span className="flex flex-col items-center gap-1">
        <ImageIcon aria-hidden="true" style={{ width: 'calc(4 * var(--ju))', height: 'calc(4 * var(--ju))' }} strokeWidth={1.6} />
        <b className="font-medium italic" style={{ fontSize: pageType(1.9) }}>
          {label}
        </b>
      </span>
    </div>
  );
}
