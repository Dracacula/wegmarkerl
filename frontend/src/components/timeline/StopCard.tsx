import { memo, useMemo, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Camera,
  Clock,
  GripVertical,
  Lock,
  MapPin,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Ticket,
  Trash2,
} from 'lucide-react';
import type {
  CategoryDto,
  StopWeatherDto,
  TemperatureUnit,
  TripDayDto,
  TripStopDto,
} from '@/lib/types';
import { StopWeatherBadge } from '@/components/weather/WeatherWidgets';
import {
  formatShortTime,
  getCategoryIcon,
  getCategoryLabel,
  getContrastInk,
  getReadableCategoryColor,
} from '@/lib/categories';
import {
  isOvernightRange,
  proposeDayReflow,
  type AnchorStopEdit,
  type DayCarryOver,
  type DayReflowProposal,
  type StopOpeningWarning,
} from '@/lib/schedule';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  Button,
  FieldLabel,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  Switch,
} from '@/components/ui';

export interface StopCardProps {
  stop: TripStopDto;
  index: number;
  isFirst?: boolean;
  isLast?: boolean;
  category?: CategoryDto;
  day?: TripDayDto;
  prevDayCarryOver?: DayCarryOver | null;
  openingWarning?: StopOpeningWarning | null;
  showScheduleStatus?: boolean;
  days: TripDayDto[];
  selected?: boolean;
  readOnly?: boolean;
  weather?: StopWeatherDto;
  tempUnit?: TemperatureUnit;
  onSelect: (stopId: string) => void;
  onUpdateTime?: (
    stopId: string,
    startTime: string | null,
    endTime: string | null,
    isTimeFixed: boolean
  ) => Promise<void>;
  onSaveAndAdjustFollowing?: (
    anchorEdit: AnchorStopEdit,
    proposal: DayReflowProposal
  ) => Promise<void>;
  onMoveToDay?: (stopId: string, targetDayId: string) => void;
  onDelete?: (stop: TripStopDto) => void;
}

function formatOpeningWarningBadge(
  warning: StopOpeningWarning,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  switch (warning.kind) {
    case 'before-open':
      return t('timeline.openingBeforeOpen', { time: warning.nextOpenTime });
    case 'midday-break':
      return t('timeline.openingMiddayBreak', { time: warning.nextOpenTime });
    case 'after-close':
      return t('timeline.openingAfterClose', { time: warning.lastCloseTime });
    case 'runs-past-close':
      return t('timeline.openingRunsPastClose', { time: warning.closeTime });
  }
}

/** A day has many of these: give it handlers that keep their identity, or every card redraws with the page. */
export const StopCard = memo(function StopCard({
  stop,
  index,
  isFirst = false,
  isLast = false,
  category,
  day,
  prevDayCarryOver = null,
  openingWarning = null,
  showScheduleStatus = false,
  days,
  selected = false,
  readOnly = false,
  weather,
  tempUnit = 'c',
  onSelect,
  onUpdateTime,
  onSaveAndAdjustFollowing,
  onMoveToDay,
  onDelete,
}: StopCardProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: stop.id,
    data: { type: 'stop', stop },
    disabled: readOnly,
  });

  const [timeOpen, setTimeOpen] = useState(false);
  const [startVal, setStartVal] = useState(formatShortTime(stop.startTime));
  const [endVal, setEndVal] = useState(formatShortTime(stop.endTime));
  const [fixedVal, setFixedVal] = useState(Boolean(stop.startTime && stop.isTimeFixed));
  const [savingTime, setSavingTime] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const Icon = getCategoryIcon(category?.icon);
  const pinColor = category?.colorHex || (isDark ? '#3DAE8B' : '#1B5E4B');
  const pinInk = getContrastInk(pinColor, isDark ? '#0E1419' : '#FFFFFF');
  const iconTint = getReadableCategoryColor(category?.colorHex, isDark);

  const anchorEdit = useMemo<AnchorStopEdit>(
    () => ({
      stopId: stop.id,
      startTime: startVal || null,
      endTime: endVal || null,
      isTimeFixed: Boolean(startVal) && fixedVal,
    }),
    [stop.id, startVal, endVal, fixedVal]
  );

  const reflowProposal = useMemo(() => {
    if (!timeOpen || !day) return null;
    return proposeDayReflow(day, { prevDayCarryOver, anchorEdit });
  }, [timeOpen, day, prevDayCarryOver, anchorEdit]);

  const handleSaveTime = async () => {
    if (!onUpdateTime) return;
    setSavingTime(true);
    try {
      await onUpdateTime(
        stop.id,
        startVal || null,
        endVal || null,
        Boolean(startVal) && fixedVal
      );
      setTimeOpen(false);
    } finally {
      setSavingTime(false);
    }
  };

  const handleSaveAndAdjust = async () => {
    if (!onSaveAndAdjustFollowing || !reflowProposal) return;
    setSavingTime(true);
    try {
      await onSaveAndAdjustFollowing(anchorEdit, reflowProposal);
      setTimeOpen(false);
    } finally {
      setSavingTime(false);
    }
  };

  const ticketCount = stop.attachments.filter(
    (a) => a.kind === 'TicketPdf' || a.kind === 'TicketImage'
  ).length;
  const hasTickets = Boolean(stop.bookingRef) || ticketCount > 0;
  const photoCount = stop.attachments.filter((a) => a.kind === 'Image').length;

  const startStr = formatShortTime(stop.startTime);
  const endStr = formatShortTime(stop.endTime);
  const isFixedPlate = Boolean(stop.isTimeFixed && startStr);
  const isOvernight = isOvernightRange(stop.startTime, stop.endTime);

  const timeColumnDisplay = (
    <span
      title={isFixedPlate ? t('timeline.fixedTime') : undefined}
      className={
        isFixedPlate
          ? 'flex flex-col items-end leading-tight font-numeric bg-[var(--surface-inset)] border border-[var(--border-strong)] rounded-[var(--radius-inner)] px-1.5 py-0.5'
          : 'flex flex-col items-end leading-tight font-numeric'
      }
    >
      {isFixedPlate && <span className="sr-only">{t('timeline.fixedTime')}</span>}
      {startStr ? (
        <>
          <span className="text-[15px] font-semibold text-[var(--ink-primary)]">
            {startStr}
          </span>
          {endStr && (
            <span className="text-[13px] font-medium text-[var(--ink-muted)] mt-0.5 inline-flex items-baseline">
              <span>{endStr}</span>
              {isOvernight && (
                <sup
                  aria-label={t('timeline.nextDayAria')}
                  className="ms-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                >
                  +1
                </sup>
              )}
            </span>
          )}
        </>
      ) : (
        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--ink-faint)]">
          {!readOnly ? (
            <>
              <Clock className="h-3 w-3 shrink-0" />
              <span>--:--</span>
            </>
          ) : (
            <span>-</span>
          )}
        </span>
      )}
    </span>
  );

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group/stop relative flex items-stretch min-w-0"
    >
      {!isFirst && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 h-[24px] start-[63px] w-0.5 bg-[var(--route-primary)] opacity-40"
        />
      )}
      {!isLast && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[24px] bottom-0 start-[63px] w-0.5 bg-[var(--route-primary)] opacity-40"
        />
      )}

      <div className="w-14 shrink-0 pe-2.5 pt-1 flex justify-end items-start">
        {readOnly || !onUpdateTime ? (
          <div className="py-1.5">{timeColumnDisplay}</div>
        ) : (
          <Popover
            open={timeOpen}
            onOpenChange={(next) => {
              if (next) {
                const nextStart = formatShortTime(stop.startTime);
                setStartVal(nextStart);
                setEndVal(formatShortTime(stop.endTime));
                setFixedVal(Boolean(nextStart && stop.isTimeFixed));
              }
              setTimeOpen(next);
            }}
            align="start"
            className="w-72 overscroll-contain"
            trigger={
              <button
                type="button"
                aria-label={t('timeline.editTime')}
                title={isFixedPlate ? t('timeline.fixedTime') : t('timeline.editTime')}
                className="min-h-11 sm:min-h-9 coarse:min-h-11 px-1.5 -mx-1.5 rounded-[var(--radius-control)] inline-flex items-start justify-end pt-1.5 atlas-interactive cursor-pointer text-end"
              >
                {timeColumnDisplay}
              </button>
            }
          >
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                {t('timeline.editTime')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel htmlFor={`st-${stop.id}`}>
                    {t('timeline.startTime')}
                  </FieldLabel>
                  <Input
                    id={`st-${stop.id}`}
                    type="time"
                    inputSize="sm"
                    className="font-numeric"
                    value={startVal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStartVal(val);
                      if (!val) setFixedVal(false);
                    }}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor={`et-${stop.id}`}>
                    {t('timeline.endTime')}
                  </FieldLabel>
                  <Input
                    id={`et-${stop.id}`}
                    type="time"
                    inputSize="sm"
                    className="font-numeric"
                    value={endVal}
                    onChange={(e) => setEndVal(e.target.value)}
                  />
                </div>
              </div>
              <Switch
                id={`fixed-${stop.id}`}
                checked={Boolean(startVal) && fixedVal}
                disabled={!startVal}
                onCheckedChange={(checked) => setFixedVal(checked)}
                label={t('timeline.fixedTime')}
                hint={
                  !startVal
                    ? t('timeline.fixedTimeNeedsStart')
                    : t('timeline.fixedTimeHint')
                }
              />
              {onSaveAndAdjustFollowing &&
                reflowProposal &&
                reflowProposal.changes.length > 0 && (
                  <Button
                    size="sm"
                    variant="accent"
                    className="w-full justify-center"
                    loading={savingTime}
                    onClick={() => void handleSaveAndAdjust()}
                  >
                    {t('timeline.saveAndAdjustFollowing')}
                  </Button>
                )}
              <div className="flex justify-end gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={savingTime}
                  onClick={() => setTimeOpen(false)}
                >
                  {t('app.cancel')}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingTime}
                  onClick={() => void handleSaveTime()}
                >
                  {t('app.save')}
                </Button>
              </div>
            </div>
          </Popover>
        )}
      </div>

      <div className="-ms-1 w-6 shrink-0 pt-3 flex justify-center relative z-10">
        <span
          className={`h-6 w-6 rounded-full text-xs font-semibold font-numeric inline-flex items-center justify-center shrink-0 ring-2 ring-[var(--surface)] shadow-xs transition-transform ${
            selected ? 'scale-110 ring-[var(--route-primary)]' : ''
          }`}
          style={{ backgroundColor: pinColor, color: pinInk }}
        >
          {index + 1}
        </span>
      </div>

      <div
        className={`ms-2 flex-1 min-w-0 atlas-card atlas-card-hover flex items-start transition-shadow ${
          selected ? 'ring-2 ring-[var(--route-primary)]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(stop.id)}
          className="flex-1 min-w-0 text-start p-3 cursor-pointer rounded-[var(--radius-card)]"
        >
          <div className="flex items-baseline justify-between gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] leading-snug truncate min-w-0 flex-1">
              {stop.title}
            </h3>
            {weather && <StopWeatherBadge weather={weather} tempUnit={tempUnit} />}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)]">
              <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: iconTint }} />
              <span>{getCategoryLabel(category, t)}</span>
            </span>

            {stop.address && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 min-w-0 max-w-full">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{stop.address}</span>
                </span>
              </>
            )}

            {!stop.address && stop.bookingRef && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-numeric truncate">{stop.bookingRef}</span>
              </>
            )}
          </div>

          {((showScheduleStatus && openingWarning) ||
            hasTickets ||
            photoCount > 0 ||
            stop.isPrivateNotes) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {showScheduleStatus && openingWarning && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] font-numeric">
                  <AlertTriangle
                    className="h-3 w-3 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{formatOpeningWarningBadge(openingWarning, t)}</span>
                </span>
              )}

              {hasTickets && (
                <Badge tone="primary">
                  <Ticket className="h-3 w-3" />
                  <span>
                    {ticketCount > 1
                      ? `${t('timeline.hasTicket')} · ${ticketCount}`
                      : t('timeline.hasTicket')}
                  </span>
                </Badge>
              )}

              {photoCount > 0 && (
                <Badge tone="neutral" className="font-numeric">
                  <Camera className="h-3 w-3" />
                  <span>{photoCount}</span>
                </Badge>
              )}

              {stop.isPrivateNotes && (
                <Badge tone="walk">
                  <Lock className="h-3 w-3" />
                  <span>{t('timeline.privateNote')}</span>
                </Badge>
              )}
            </div>
          )}
        </button>

        {!readOnly && (
          <div className="flex items-center gap-0.5 pe-1.5 pt-1.5 shrink-0">
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={t('timeline.dragHandle')}
              title={t('timeline.dragHandle')}
              className="h-10 w-8 sm:h-8 sm:w-7 coarse:h-10 coarse:w-8 rounded-[var(--radius-control)] inline-flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] atlas-interactive cursor-grab active:cursor-grabbing touch-none opacity-45 fine:opacity-0 fine:group-hover/stop:opacity-100 focus-visible:opacity-100 transition-opacity"
            >
              <GripVertical className="h-4 w-4" />
            </button>

            <Menu
              align="end"
              trigger={
                <IconButton
                  variant="ghost"
                  aria-label={t('timeline.moreActions')}
                  title={t('timeline.moreActions')}
                  className="text-[var(--ink-muted)]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </IconButton>
              }
            >
              <MenuItem onSelect={() => onSelect(stop.id)}>
                <Pencil className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                <span>{t('app.edit')}</span>
              </MenuItem>

              {onMoveToDay && days.length > 1 && (
                <>
                  <MenuSeparator />
                  <MenuLabel>
                    <span className="inline-flex items-center gap-1.5">
                      <MoveRight className="h-3 w-3" />
                      {t('timeline.moveToDay')}
                    </span>
                  </MenuLabel>
                  {days
                    .filter((d) => d.id !== stop.tripDayId)
                    .map((day) => (
                      <MenuItem
                        key={day.id}
                        onSelect={() => onMoveToDay(stop.id, day.id)}
                      >
                        <span className="truncate">{day.title}</span>
                      </MenuItem>
                    ))}
                </>
              )}

              {onDelete && (
                <>
                  <MenuSeparator />
                  <MenuItem tone="danger" onSelect={() => onDelete(stop)}>
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('app.delete')}</span>
                  </MenuItem>
                </>
              )}
            </Menu>
          </div>
        )}
      </div>
    </div>
  );
});
