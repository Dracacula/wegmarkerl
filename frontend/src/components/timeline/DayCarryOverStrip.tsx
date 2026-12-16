import { useTranslation } from 'react-i18next';
import { AlertTriangle, CornerDownRight } from 'lucide-react';
import type { CarryOverStatus, DayCarryOver } from '@/lib/schedule';
import { formatDuration } from '@/lib/categories';

export interface DayCarryOverStripProps {
  carryOver: DayCarryOver;
  status?: CarryOverStatus | null;
  showScheduleStatus?: boolean;
  hasStops?: boolean;
  onJumpToSource: (dayId: string, stopId: string) => void;
}

export function DayCarryOverStrip({
  carryOver,
  status,
  showScheduleStatus = false,
  hasStops = true,
  onJumpToSource,
}: DayCarryOverStripProps) {
  const { t } = useTranslation();

  const label =
    carryOver.kind === 'leg' && carryOver.legMode
      ? t('timeline.carryOverLeg', {
          dayTitle: carryOver.sourceDayTitle,
          mode: t(`legs.${carryOver.legMode.toLowerCase()}`),
          time: carryOver.untilTime,
        })
      : t('timeline.carryOverStop', {
          dayTitle: carryOver.sourceDayTitle,
          stopTitle: carryOver.sourceStopTitle,
          time: carryOver.untilTime,
        });

  const showStatusRow =
    hasStops &&
    showScheduleStatus &&
    status != null &&
    (status.kind === 'short' ||
      (status.kind === 'free-gap' && status.freeMinutes >= 1));

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => onJumpToSource(carryOver.sourceDayId, carryOver.sourceStopId)}
        aria-label={t('timeline.carryOverJumpAria', {
          dayTitle: carryOver.sourceDayTitle,
          stopTitle: carryOver.sourceStopTitle,
        })}
        className="w-full text-start flex items-center gap-2 bg-[var(--surface-inset)] border border-[var(--border-subtle)] rounded-[var(--radius-control)] px-3 py-2 text-xs text-[var(--ink-secondary)] atlas-interactive cursor-pointer transition-colors"
      >
        <CornerDownRight
          className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
          aria-hidden="true"
        />
        <span className="min-w-0 truncate font-numeric">{label}</span>
      </button>

      {hasStops && (
        <div
          className={`relative flex items-center ps-[84px] ${
            showStatusRow ? 'min-h-[32px] py-1' : 'h-3'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 start-[63px] w-0.5 bg-[var(--route-primary)] opacity-40"
          />

          {showStatusRow && status?.kind === 'short' && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] font-numeric whitespace-nowrap">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {t('timeline.timeShort', {
                  duration: formatDuration(status.shortfallMinutes),
                })}
              </span>
            </span>
          )}

          {showStatusRow && status?.kind === 'free-gap' && status.freeMinutes >= 1 && (
            <span className="text-xs text-[var(--ink-muted)] font-numeric whitespace-nowrap">
              {t('timeline.freeGap', {
                duration: formatDuration(status.freeMinutes),
              })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
