import { BrandMark } from '@/components/layout/Shell';

export function SharedTripTitle({
  title,
  dateRangeLabel,
}: {
  title: string;
  dateRangeLabel: string;
}) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="shrink-0">
        <BrandMark to="/" />
      </div>
      <span
        aria-hidden="true"
        className="hidden sm:inline-block h-4 w-px bg-[var(--border-strong)] shrink-0"
      />
      <div className="min-w-0">
        <h1 className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] truncate leading-tight">
          {title}
        </h1>
        {dateRangeLabel && (
          <p className="hidden sm:block text-xs text-[var(--ink-muted)] font-numeric truncate leading-tight mt-0.5">
            {dateRangeLabel}
          </p>
        )}
      </div>
    </div>
  );
}
