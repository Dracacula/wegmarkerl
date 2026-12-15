import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from 'react-i18next';
import {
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
  parseTimeToMinutes,
} from '@/lib/categories';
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
} from '@/components/ui';

export interface StopCardProps {
  stop: TripStopDto;
  index: number;
  isFirst?: boolean;
  isLast?: boolean;
  category?: CategoryDto;
  days: TripDayDto[];
  selected?: boolean;
  readOnly?: boolean;
  weather?: StopWeatherDto;
  tempUnit?: TemperatureUnit;
  onSelect: () => void;
  onUpdateTime?: (
    stopId: string,
    startTime: string | null,
    endTime: string | null,
    rippleDeltaMinutes?: number
  ) => Promise<void>;
  onMoveToDay?: (stopId: string, targetDayId: string) => void;
  onDelete?: (stop: TripStopDto) => void;
}

export function StopCard({
  stop,
  index,
  isFirst = false,
  isLast = false,
  category,
  days,
  selected = false,
  readOnly = false,
  weather,
  tempUnit = 'c',
  onSelect,
  onUpdateTime,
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

  const prevStartMin = parseTimeToMinutes(stop.startTime);
  const nextStartMin = parseTimeToMinutes(startVal);
  const deltaMinutes =
    prevStartMin != null && nextStartMin != null ? nextStartMin - prevStartMin : 0;

  const handleSaveTime = async (applyRipple: boolean) => {
    if (!onUpdateTime) return;
    setSavingTime(true);
    try {
      await onUpdateTime(
        stop.id,
        startVal || null,
        endVal || null,
        applyRipple && deltaMinutes !== 0 ? deltaMinutes : undefined
      );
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

  const timeColumnDisplay = (
    <span className="flex flex-col items-end leading-tight font-numeric">
      {startStr ? (
        <>
          <span className="text-[15px] font-semibold text-[var(--ink-primary)]">
            {startStr}
          </span>
          {endStr && (
            <span className="text-[13px] font-medium text-[var(--ink-muted)] mt-0.5">
              {endStr}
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
                setStartVal(formatShortTime(stop.startTime));
                setEndVal(formatShortTime(stop.endTime));
              }
              setTimeOpen(next);
            }}
            align="start"
            className="w-72"
            trigger={
              <button
                type="button"
                aria-label={t('timeline.editTime')}
                title={t('timeline.editTime')}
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
                    onChange={(e) => setStartVal(e.target.value)}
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
              {deltaMinutes !== 0 && (
                <Button
                  size="sm"
                  variant="accent"
                  className="w-full justify-center"
                  loading={savingTime}
                  onClick={() => handleSaveTime(true)}
                >
                  {t('timeline.shiftFollowing', {
                    delta: deltaMinutes > 0 ? `+${deltaMinutes}` : String(deltaMinutes),
                  })}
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
                  onClick={() => handleSaveTime(false)}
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
          onClick={onSelect}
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

          {(hasTickets || photoCount > 0 || stop.isPrivateNotes) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
              <MenuItem onSelect={onSelect}>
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
}
