import React from 'react';

export interface DayHeaderProps {
  title: string;
  dateLabel?: string | null;
  stopsLabel: string;
  weatherToggle?: React.ReactNode;
  actions?: React.ReactNode;
  layoutToggle?: React.ReactNode | null;
  statusBar?: React.ReactNode;
}

/**
 * Two-tier timeline header: full-width day title on top so long names never get crushed by
 * toolbar controls, with tabular date/stop metadata on the bottom-start edge and compact
 * day actions + view switcher anchored to the bottom-end edge.
 */
export function DayHeader({
  title,
  dateLabel,
  stopsLabel,
  weatherToggle,
  actions,
  layoutToggle,
  statusBar,
}: DayHeaderProps) {
  const hasLeadingControls = Boolean(weatherToggle || actions);
  const hasAnyControls = Boolean(hasLeadingControls || layoutToggle);

  return (
    <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface)] space-y-2 shrink-0">
      <h2 className="text-sm font-semibold leading-snug tracking-[-0.01em] text-[var(--ink-primary)] [text-wrap:pretty] break-words">
        {title}
      </h2>

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="flex items-center gap-2.5 min-w-0 text-xs font-numeric">
          {dateLabel && (
            <span className="font-medium text-[var(--ink-secondary)] whitespace-nowrap">
              {dateLabel}
            </span>
          )}
          <span className="text-[var(--ink-muted)] whitespace-nowrap">{stopsLabel}</span>
        </div>

        {hasAnyControls && (
          <div className="flex items-center gap-1 ms-auto shrink-0">
            {weatherToggle}
            {actions}
            {layoutToggle && (
              <div className={hasLeadingControls ? 'ms-1 shrink-0' : 'shrink-0'}>
                {layoutToggle}
              </div>
            )}
          </div>
        )}
      </div>

      {statusBar}
    </div>
  );
}
