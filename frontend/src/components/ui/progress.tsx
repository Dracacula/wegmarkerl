import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  value: number;
  max: number;
  /** Without a name the bar is decoration beside a text that says the same. */
  label?: string;
  className?: string;
}

export function ProgressBar({ value, max, label, className }: ProgressBarProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const semantics = label
    ? { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value }
    : { 'aria-hidden': true };

  return (
    <div {...semantics} className={cn('h-1 rounded-[var(--radius-pill)] bg-[var(--surface-inset)] overflow-hidden', className)}>
      <div
        className="h-full bg-[var(--route-primary)] rounded-[var(--radius-pill)] origin-left rtl:origin-right transition-transform duration-200 ease-linear motion-reduce:transition-none"
        style={{ transform: `scaleX(${share})` }}
      />
    </div>
  );
}
