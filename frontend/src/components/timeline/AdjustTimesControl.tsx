import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowRight, Loader2 } from 'lucide-react';
import {
  isOvernightRange,
  proposeDayReflow,
  type AnchorStopEdit,
  type DayCarryOver,
  type DayReflowProposal,
  type ReflowWarning,
} from '@/lib/schedule';
import type { TripDayDto, TripStopDto } from '@/lib/types';
import { formatDuration, formatShortTime } from '@/lib/categories';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { Button, Dialog, Popover } from '@/components/ui';

function formatTimeRangeParts(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  forceCrossesMidnight = false
) {
  const start = formatShortTime(startTime);
  const end = formatShortTime(endTime);
  const overnight = forceCrossesMidnight || isOvernightRange(start, end);
  return { start, end, overnight };
}

function TimeRangeSpan({
  startTime,
  endTime,
  crossesMidnight = false,
  className = '',
}: {
  startTime: string | null | undefined;
  endTime: string | null | undefined;
  crossesMidnight?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { start, end, overnight } = formatTimeRangeParts(
    startTime,
    endTime,
    crossesMidnight
  );
  if (!start) {
    return <span className={`font-numeric ${className}`}>--:--</span>;
  }
  return (
    <span className={`font-numeric whitespace-nowrap ${className}`}>
      {start}
      {end ? (
        <>
          {'–'}
          {end}
          {overnight && (
            <sup
              aria-label={t('timeline.nextDayAria')}
              className="ms-0.5 text-[10px] font-semibold"
            >
              +1
            </sup>
          )}
        </>
      ) : null}
    </span>
  );
}

function formatWarningText(
  warning: ReflowWarning,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  switch (warning.kind) {
    case 'hits-fixed-stop':
      return t('timeline.warningHitsFixedStop', {
        stop: warning.stopTitle,
        target: warning.targetTitle,
        time: warning.targetTime,
        duration: formatDuration(warning.shortfallMinutes),
      });
    case 'missed-departure':
      return t('timeline.warningMissedDeparture', {
        stop: warning.stopTitle,
        target: warning.targetTitle,
        time: warning.targetTime,
        duration: formatDuration(warning.shortfallMinutes),
      });
    case 'crosses-midnight':
      return t('timeline.warningCrossesMidnight', {
        stop: warning.stopTitle,
        time: warning.endTime,
      });
    case 'past-midnight':
      return t('timeline.warningPastMidnight', {
        stop: warning.stopTitle,
      });
    case 'outside-opening-hours':
      switch (warning.warning.kind) {
        case 'before-open':
          return t('timeline.warningOpeningBeforeOpen', {
            stop: warning.stopTitle,
            time: warning.warning.nextOpenTime,
          });
        case 'midday-break':
          return t('timeline.warningOpeningMiddayBreak', {
            stop: warning.stopTitle,
            time: warning.warning.nextOpenTime,
          });
        case 'after-close':
          return t('timeline.warningOpeningAfterClose', {
            stop: warning.stopTitle,
            time: warning.warning.lastCloseTime,
          });
        case 'runs-past-close':
          return t('timeline.warningOpeningRunsPastClose', {
            stop: warning.stopTitle,
            time: warning.warning.closeTime,
          });
      }
  }
}

export interface AdjustTimesPreviewBodyProps {
  proposal: DayReflowProposal;
  anchorEdit?: AnchorStopEdit | null;
  anchorStop?: TripStopDto | null;
}

export function AdjustTimesPreviewBody({
  proposal,
  anchorEdit,
  anchorStop,
}: AdjustTimesPreviewBodyProps) {
  const { t } = useTranslation();
  const hasAnyChanges = proposal.changes.length > 0 || Boolean(anchorEdit);

  return (
    <div className="space-y-3 text-start">
      <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
        {t('timeline.adjustTimesDescription')}
      </p>

      {anchorEdit && anchorStop && (
        <div className="rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)] px-2.5 py-2 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--ink-muted)]">
            <span>{t('timeline.adjustTimesAnchorLabel')}</span>
            {anchorEdit.isTimeFixed && (
              <span className="px-1.5 py-0.5 rounded-[var(--radius-inner)] bg-[var(--surface)] border border-[var(--border-strong)] text-[10px] font-semibold text-[var(--ink-secondary)]">
                {t('timeline.fixedTimeBadge')}
              </span>
            )}
          </div>
          <div className="text-xs font-medium text-[var(--ink-primary)] truncate">
            {anchorStop.title}
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <TimeRangeSpan
              startTime={anchorStop.startTime}
              endTime={anchorStop.endTime}
              className="text-[var(--ink-muted)] line-through"
            />
            <ArrowRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
            <TimeRangeSpan
              startTime={anchorEdit.startTime}
              endTime={anchorEdit.endTime}
              className="font-semibold text-[var(--ink-primary)]"
            />
          </div>
        </div>
      )}

      {proposal.changes.length > 0 ? (
        <ul className="max-h-56 overflow-y-auto atlas-scroll overscroll-contain space-y-2 pe-0.5">
          {proposal.changes.map((change) => (
            <li
              key={change.stopId}
              className="flex flex-col gap-0.5 py-1 border-b border-[var(--border-subtle)] last:border-b-0"
            >
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {change.title}
              </span>
              <div className="flex items-center gap-1.5 text-xs">
                <TimeRangeSpan
                  startTime={change.oldStartTime}
                  endTime={change.oldEndTime}
                  className="text-[var(--ink-muted)] line-through"
                />
                <ArrowRight
                  className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <TimeRangeSpan
                  startTime={change.newStartTime}
                  endTime={change.newEndTime}
                  crossesMidnight={change.crossesMidnight}
                  className="font-semibold text-[var(--ink-primary)]"
                />
              </div>
            </li>
          ))}
        </ul>
      ) : !hasAnyChanges ? (
        <p className="text-xs text-[var(--ink-muted)] py-1">
          {t('timeline.adjustTimesNoChanges')}
        </p>
      ) : null}

      {proposal.fixedAnchors.length > 0 && (
        <div className="pt-1 border-t border-[var(--border-subtle)] space-y-1">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            {t('timeline.adjustTimesFixedSection')}
          </div>
          <ul className="space-y-1">
            {proposal.fixedAnchors.map((anchor) => (
              <li
                key={anchor.stopId}
                className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]"
              >
                <span className="truncate min-w-0">{anchor.title}</span>
                <span className="inline-flex items-center gap-1 shrink-0 font-numeric">
                  <TimeRangeSpan
                    startTime={anchor.startTime}
                    endTime={anchor.endTime}
                  />
                  <span aria-hidden="true">·</span>
                  <span>{t('timeline.fixedTimeBadge')}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {proposal.warnings.length > 0 && (
        <div
          role="alert"
          className="rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger-ink)] px-2.5 py-2 space-y-1.5 text-xs"
        >
          {proposal.warnings.map((warning, idx) => (
            <div key={`${warning.kind}-${warning.stopId}-${idx}`} className="flex items-start gap-1.5">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 mt-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="min-w-0 leading-snug">{formatWarningText(warning, t)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export interface AdjustTimesControlProps {
  day: TripDayDto;
  prevDayCarryOver?: DayCarryOver | null;
  conflictCount: number;
  hasPendingRoutes: boolean;
  canAdjustTimes: boolean;
  adjustDisabledOffline?: boolean;
  onApply: (proposal: DayReflowProposal) => Promise<void>;
}

export function AdjustTimesControl({
  day,
  prevDayCarryOver = null,
  conflictCount,
  hasPendingRoutes,
  canAdjustTimes,
  adjustDisabledOffline = false,
  onApply,
}: AdjustTimesControlProps) {
  const { t } = useTranslation();
  const breakpoint = useBreakpoint();
  const isPhone = breakpoint === 'phone';
  const [open, setOpen] = useState(false);
  const [applying, setApplying] = useState(false);

  const proposal = useMemo(
    () => (open ? proposeDayReflow(day, { prevDayCarryOver }) : null),
    [open, day, prevDayCarryOver]
  );

  const buttonDisabled = hasPendingRoutes || adjustDisabledOffline;
  const buttonTitle = adjustDisabledOffline
    ? t('timeline.adjustTimesOfflineHint')
    : hasPendingRoutes
      ? t('timeline.checkingTravelTimes')
      : t('timeline.adjustTimes');

  const handleApply = async () => {
    if (!proposal || proposal.changes.length === 0 || applying) return;
    setApplying(true);
    try {
      await onApply(proposal);
      setOpen(false);
    } finally {
      setApplying(false);
    }
  };

  const triggerButton = canAdjustTimes ? (
    <Button
      size="sm"
      variant="secondary"
      disabled={buttonDisabled}
      title={buttonTitle}
      onClick={isPhone ? () => setOpen(true) : undefined}
      className="h-7 px-2.5 text-xs shrink-0"
    >
      {t('timeline.adjustTimes')}
    </Button>
  ) : null;

  const footerActions = (
    <div className="flex items-center justify-end gap-1.5 w-full">
      <Button
        size="sm"
        variant="ghost"
        disabled={applying}
        onClick={() => setOpen(false)}
      >
        {t('app.cancel')}
      </Button>
      <Button
        size="sm"
        variant="primary"
        loading={applying}
        disabled={applying || !proposal || proposal.changes.length === 0}
        onClick={() => void handleApply()}
      >
        {t('timeline.applyChanges')}
      </Button>
    </div>
  );

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-control)] text-xs ${
        hasPendingRoutes
          ? 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
          : 'bg-[var(--danger-soft)] text-[var(--danger-ink)]'
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0 font-medium">
        {hasPendingRoutes ? (
          <>
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            <span className="truncate">{t('timeline.checkingTravelTimes')}</span>
          </>
        ) : (
          <>
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-numeric truncate">
              {t('timeline.timeConflictsCount', { count: conflictCount })}
            </span>
          </>
        )}
      </div>

      {canAdjustTimes && (
        <div className="flex items-center gap-1.5 ms-auto shrink-0">
          {isPhone ? (
            <>
              {triggerButton}
              <Dialog
                open={open}
                onOpenChange={setOpen}
                title={t('timeline.adjustTimesTitle')}
                size="sm"
                sheetOnMobile
                footer={footerActions}
              >
                <div className="overscroll-contain">
                  {proposal && <AdjustTimesPreviewBody proposal={proposal} />}
                </div>
              </Dialog>
            </>
          ) : (
            <Popover
              open={open}
              onOpenChange={(next) => {
                if (next && buttonDisabled) return;
                setOpen(next);
              }}
              align="end"
              className="w-80 overscroll-contain"
              trigger={triggerButton}
            >
              <div className="space-y-3">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  {t('timeline.adjustTimesTitle')}
                </div>
                {proposal && <AdjustTimesPreviewBody proposal={proposal} />}
                <div className="pt-1">{footerActions}</div>
              </div>
            </Popover>
          )}
        </div>
      )}
    </div>
  );
}

export interface AnchorAdjustPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorEdit: AnchorStopEdit | null;
  anchorStop: TripStopDto | null;
  proposal: DayReflowProposal | null;
  onApply: () => Promise<void>;
}

/**
 * Modal/bottom-sheet preview opened programmatically when StopCard's
 * "Save and adjust following" produces reflow warnings.
 */
export function AnchorAdjustPreviewDialog({
  open,
  onOpenChange,
  anchorEdit,
  anchorStop,
  proposal,
  onApply,
}: AnchorAdjustPreviewDialogProps) {
  const { t } = useTranslation();
  const [applying, setApplying] = useState(false);

  const handleApply = async () => {
    if (!proposal || !anchorEdit || applying) return;
    setApplying(true);
    try {
      await onApply();
      onOpenChange(false);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!applying) onOpenChange(next);
      }}
      title={t('timeline.adjustTimesTitle')}
      size="sm"
      sheetOnMobile
      footer={
        <div className="flex items-center justify-end gap-1.5 w-full">
          <Button
            size="sm"
            variant="ghost"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            {t('app.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={applying}
            disabled={applying || (!anchorEdit && (proposal?.changes.length ?? 0) === 0)}
            onClick={() => void handleApply()}
          >
            {t('timeline.applyChanges')}
          </Button>
        </div>
      }
    >
      <div className="overscroll-contain">
        {proposal && (
          <AdjustTimesPreviewBody
            proposal={proposal}
            anchorEdit={anchorEdit}
            anchorStop={anchorStop}
          />
        )}
      </div>
    </Dialog>
  );
}
