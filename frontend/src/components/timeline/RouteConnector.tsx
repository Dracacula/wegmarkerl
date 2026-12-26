import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Plus, RefreshCw } from 'lucide-react';
import type {
  DistanceUnit,
  TravelLegDto,
  TravelMode,
  UpdateLegRequest,
} from '@/lib/types';
import {
  formatDistance,
  formatDuration,
  formatShortTime,
  TRAVEL_MODE_ICON,
} from '@/lib/categories';
import { isOvernightRange, type LegScheduleStatus } from '@/lib/schedule';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { usePhoneOffline } from '@/lib/connection';
import { OfflineLine } from '@/components/androidApp/OfflineHint';
import {
  Button,
  Dialog,
  FieldLabel,
  Input,
  Popover,
  Switch,
} from '@/components/ui';

export interface RouteConnectorProps {
  leg?: TravelLegDto;
  unit?: DistanceUnit;
  readOnly?: boolean;
  highlighted?: boolean;
  /** Whether the configured routing provider can auto-route Transit and Train legs. */
  supportsTransit?: boolean;
  scheduleStatus?: LegScheduleStatus | null;
  showScheduleStatus?: boolean;
  onHighlight?: (legId: string | null) => void;
  onFocusLeg?: (legId: string) => void;
  onUpdateLeg?: (legId: string, body: UpdateLegRequest) => Promise<void>;
  /** Place in the day a stop inserted here gets. */
  insertIndex?: number;
  onInsertStopBetween?: (index: number) => void;
}

const ROAD_MODES: ReadonlySet<TravelMode> = new Set(['Walk', 'Bike', 'Car']);
const TRANSIT_MODES: ReadonlySet<TravelMode> = new Set(['Transit', 'Train']);

const MODES: TravelMode[] = [
  'Walk',
  'Bike',
  'Car',
  'Transit',
  'Train',
  'Flight',
  'Custom',
];

function metersToUnitInput(meters: number | null | undefined, unit: DistanceUnit): string {
  if (meters == null || Number.isNaN(meters)) return '';
  const val = unit === 'mi' ? meters / 1609.344 : meters / 1000;
  return Number(val.toFixed(2)).toString();
}

function unitInputToMeters(raw: string, unit: DistanceUnit): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (Number.isNaN(num) || num < 0) return null;
  return Math.round(unit === 'mi' ? num * 1609.344 : num * 1000);
}

export const RouteConnector = memo(function RouteConnector({
  leg,
  unit = 'km',
  readOnly = false,
  highlighted = false,
  supportsTransit = false,
  scheduleStatus = null,
  showScheduleStatus = false,
  onHighlight,
  onFocusLeg,
  onUpdateLeg,
  insertIndex = 0,
  onInsertStopBetween,
}: RouteConnectorProps) {
  const { t } = useTranslation();
  const breakpoint = useBreakpoint();
  const isPhone = breakpoint === 'phone';
  const [open, setOpen] = useState(false);

  const [mode, setMode] = useState<TravelMode>(leg?.mode ?? 'Walk');
  const [isManual, setIsManual] = useState(leg?.isManualOverride ?? false);
  const [autoEnabledManual, setAutoEnabledManual] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(
    leg?.durationMinutes != null ? String(leg.durationMinutes) : ''
  );
  const [distanceInput, setDistanceInput] = useState(
    metersToUnitInput(leg?.distanceMeters, unit)
  );
  const [carrier, setCarrier] = useState(leg?.carrier ?? '');
  const [lineOrFlightNumber, setLineOrFlightNumber] = useState(
    leg?.lineOrFlightNumber ?? ''
  );
  const [departureTime, setDepartureTime] = useState(formatShortTime(leg?.departureTime));
  const [arrivalTime, setArrivalTime] = useState(formatShortTime(leg?.arrivalTime));
  const [bookingRef, setBookingRef] = useState(leg?.bookingRef ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!leg) return;
    setMode(leg.mode);
    setIsManual(leg.isManualOverride);
    setAutoEnabledManual(false);
    setDurationMinutes(leg.durationMinutes != null ? String(leg.durationMinutes) : '');
    setDistanceInput(metersToUnitInput(leg.distanceMeters, unit));
    setCarrier(leg.carrier ?? '');
    setLineOrFlightNumber(leg.lineOrFlightNumber ?? '');
    setDepartureTime(formatShortTime(leg.departureTime));
    setArrivalTime(formatShortTime(leg.arrivalTime));
    setBookingRef(leg.bookingRef ?? '');
  }, [leg, unit]);

  const Icon = TRAVEL_MODE_ICON[leg?.mode ?? 'Walk'];
  const isWalk = (leg?.mode ?? 'Walk') === 'Walk';
  const isPending = leg?.routingStatus === 'Pending';
  const phoneOffline = usePhoneOffline();
  const canBeRouted = (m: TravelMode) => ROAD_MODES.has(m) || (supportsTransit && TRANSIT_MODES.has(m));
  const routeWaits =
    phoneOffline &&
    leg !== undefined &&
    !leg.isManualOverride &&
    canBeRouted(leg.mode) &&
    (isPending || leg.routingStatus === 'Fallback');

  const durationStr = formatDuration(leg?.durationMinutes);
  const distStr = formatDistance(leg?.distanceMeters, unit);
  const lineSummary = [leg?.carrier, leg?.lineOrFlightNumber].filter(Boolean).join(' ');
  const pillDep = formatShortTime(leg?.departureTime);
  const pillArr = formatShortTime(leg?.arrivalTime);
  const pillOvernight =
    Boolean(leg && leg.mode !== 'Flight') &&
    isOvernightRange(leg?.departureTime, leg?.arrivalTime);
  const editorOvernight =
    mode !== 'Flight' && isOvernightRange(departureTime, arrivalTime);
  const showTransitTimes =
    mode === 'Transit' ||
    mode === 'Train' ||
    mode === 'Flight' ||
    mode === 'Custom' ||
    isManual ||
    Boolean(departureTime || arrivalTime);

  const modeLabel = (m: TravelMode) => t(`legs.${m.toLowerCase()}`);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (leg) {
      onHighlight?.(next ? leg.id : null);
    }
  };

  const handleSave = async (forceAuto = false) => {
    if (!leg || !onUpdateLeg) return;
    setSaving(true);
    try {
      const manual = forceAuto ? false : isManual;
      await onUpdateLeg(leg.id, {
        mode,
        isManualOverride: manual,
        durationMinutes:
          manual && durationMinutes.trim() ? Number(durationMinutes) : undefined,
        distanceMeters: manual ? unitInputToMeters(distanceInput, unit) : undefined,
        carrier: carrier.trim() || null,
        lineOrFlightNumber: lineOrFlightNumber.trim() || null,
        departureTime: departureTime || null,
        arrivalTime: arrivalTime || null,
        bookingRef: bookingRef.trim() || null,
        forceRecalculate: forceAuto || undefined,
      });
      handleOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const pillButton = leg ? (
    <button
      type="button"
      onClick={() => {
        onHighlight?.(leg.id);
        onFocusLeg?.(leg.id);
        if (isPhone) handleOpenChange(true);
      }}
      className="min-h-[44px] py-2 inline-flex items-center cursor-pointer group/pill focus-visible:outline-none"
    >
      {routeWaits ? (
        <span className="rounded-[var(--radius-pill)] group-focus-visible/pill:outline group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-[var(--route-primary)] group-focus-visible/pill:outline-offset-2">
          <span className="sr-only">{modeLabel(leg.mode)}: </span>
          <OfflineLine>{t('androidApp.offline.route')}</OfflineLine>
        </span>
      ) : (
        <span
          data-routing-status={leg.routingStatus ?? 'None'}
          title={isPending ? t('legs.calculating') : undefined}
          className={`h-7 px-2.5 rounded-[var(--radius-pill)] inline-flex items-center gap-1.5 text-xs font-semibold font-numeric transition-colors group-focus-visible/pill:outline group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-[var(--route-primary)] group-focus-visible/pill:outline-offset-2 ${
            isWalk
              ? 'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)]'
              : 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
          } ${highlighted ? 'ring-2 ring-[var(--route-primary)]/40' : ''} ${
            isPending ? 'opacity-85' : ''
          }`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          {durationStr ? <span>{durationStr}</span> : <span>{modeLabel(leg.mode)}</span>}
          {lineSummary ? (
            <>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span className="font-sans truncate max-w-[140px]">{lineSummary}</span>
            </>
          ) : distStr ? (
            <>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span>{distStr}</span>
            </>
          ) : null}
          {(pillDep || pillArr) && (
            <>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span className="inline-flex items-baseline whitespace-nowrap">
                {pillDep && pillArr ? (
                  <>
                    <span>{pillDep}</span>
                    <span aria-hidden="true" className="mx-0.5">
                      →
                    </span>
                    <span>{pillArr}</span>
                    {pillOvernight && (
                      <sup
                        aria-label={t('timeline.nextDayAria')}
                        className="ms-0.5 text-[9px] font-semibold"
                      >
                        +1
                      </sup>
                    )}
                  </>
                ) : pillDep ? (
                  <span>{pillDep}</span>
                ) : (
                  <span>→ {pillArr}</span>
                )}
              </span>
            </>
          )}
          {isPending && (
            <Loader2
              className="h-3 w-3 shrink-0 animate-spin opacity-75"
              aria-label={t('legs.calculating')}
            />
          )}
        </span>
      )}
    </button>
  ) : null;

  const editorBody = leg ? (
    <div className="space-y-3.5">
      {!isPhone && (
        <div className="text-xs font-semibold text-[var(--ink-primary)]">
          {t('legs.routeOptions')}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t('legs.mode')}>
        {MODES.map((m) => {
          const MIcon = TRAVEL_MODE_ICON[m];
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              disabled={readOnly}
              aria-pressed={active}
              onClick={() => {
                setMode(m);
                if (!canBeRouted(m)) {
                  if (!isManual) {
                    setIsManual(true);
                    setAutoEnabledManual(true);
                    // Avoid copying old road-routing estimates onto a newly selected Flight/Train leg.
                    if (m !== leg.mode) {
                      setDurationMinutes('');
                      setDistanceInput('');
                    }
                  }
                } else if (autoEnabledManual) {
                  setIsManual(false);
                  setAutoEnabledManual(false);
                  if (m === leg.mode) {
                    setDurationMinutes(leg.durationMinutes != null ? String(leg.durationMinutes) : '');
                    setDistanceInput(metersToUnitInput(leg.distanceMeters, unit));
                  }
                }
              }}
              className={`min-h-10 px-1.5 py-1.5 rounded-[var(--radius-control)] flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
                active
                  ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1px_var(--route-primary)] font-semibold'
                  : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)] atlas-interactive'
              }`}
            >
              <MIcon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full leading-tight">{modeLabel(m)}</span>
            </button>
          );
        })}
      </div>

      {readOnly && (pillDep || pillArr) && (
        <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)] font-numeric">
          {pillDep && (
            <span>
              {t('legs.departureTime')}: <strong className="text-[var(--ink-primary)]">{pillDep}</strong>
            </span>
          )}
          {pillArr && (
            <span className="inline-flex items-baseline">
              {t('legs.arrivalTime')}:{' '}
              <strong className="ms-1 text-[var(--ink-primary)]">{pillArr}</strong>
              {pillOvernight && (
                <sup
                  aria-label={t('timeline.nextDayAria')}
                  className="ms-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                >
                  +1
                </sup>
              )}
            </span>
          )}
        </div>
      )}

      {!readOnly && (
        <>
          {showTransitTimes && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel htmlFor={`leg-dep-${leg.id}`}>
                  {t('legs.departureTime')}
                </FieldLabel>
                <Input
                  id={`leg-dep-${leg.id}`}
                  type="time"
                  inputSize="sm"
                  className="font-numeric"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor={`leg-arr-${leg.id}`}>
                  <span>{t('legs.arrivalTime')}</span>
                  {editorOvernight && (
                    <sup
                      aria-label={t('timeline.nextDayAria')}
                      className="ms-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                    >
                      +1
                    </sup>
                  )}
                </FieldLabel>
                <Input
                  id={`leg-arr-${leg.id}`}
                  type="time"
                  inputSize="sm"
                  className="font-numeric"
                  value={arrivalTime}
                  onChange={(e) => setArrivalTime(e.target.value)}
                />
              </div>
            </div>
          )}

          <Switch
            id={`leg-manual-${leg.id}`}
            checked={isManual}
            onCheckedChange={(checked) => {
              setIsManual(checked);
              setAutoEnabledManual(false);
            }}
            label={t('legs.manualOverride')}
          />

          {isManual && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel htmlFor={`leg-dur-${leg.id}`}>
                    {t('legs.durationMinutes')}
                  </FieldLabel>
                  <Input
                    id={`leg-dur-${leg.id}`}
                    type="number"
                    min={0}
                    inputSize="sm"
                    className="font-numeric"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor={`leg-dist-${leg.id}`}>
                    {unit === 'mi' ? t('admin.unitsMi') : t('admin.unitsKm')}
                  </FieldLabel>
                  <Input
                    id={`leg-dist-${leg.id}`}
                    type="number"
                    min={0}
                    step="0.1"
                    inputSize="sm"
                    className="font-numeric"
                    value={distanceInput}
                    onChange={(e) => setDistanceInput(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <FieldLabel htmlFor={`leg-car-${leg.id}`}>
                    {t('legs.carrier')}
                  </FieldLabel>
                  <Input
                    id={`leg-car-${leg.id}`}
                    inputSize="sm"
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    placeholder={t('legs.carrierPlaceholder')}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor={`leg-line-${leg.id}`}>
                    {t('legs.lineOrFlight')}
                  </FieldLabel>
                  <Input
                    id={`leg-line-${leg.id}`}
                    inputSize="sm"
                    value={lineOrFlightNumber}
                    onChange={(e) => setLineOrFlightNumber(e.target.value)}
                    placeholder={t('legs.linePlaceholder')}
                  />
                </div>
              </div>
              <div>
                <FieldLabel htmlFor={`leg-ref-${leg.id}`}>
                  {t('legs.bookingRef')}
                </FieldLabel>
                <Input
                  id={`leg-ref-${leg.id}`}
                  inputSize="sm"
                  className="font-numeric"
                  value={bookingRef}
                  onChange={(e) => setBookingRef(e.target.value)}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  ) : null;

  const editorActions =
    leg && !readOnly ? (
      <div className="flex items-center justify-between gap-2 w-full">
        <Button
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={() => handleSave(true)}
          title={t('legs.recalculate')}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t('legs.recalculate')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={saving}
          onClick={() => handleSave(false)}
        >
          {t('app.save')}
        </Button>
      </div>
    ) : null;

  return (
    <div className="relative flex items-center ps-[84px] group/conn">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 start-[63px] w-0.5"
        style={{
          backgroundImage: isWalk
            ? 'repeating-linear-gradient(to bottom, var(--walk-accent) 0 4px, transparent 4px 8px)'
            : undefined,
          backgroundColor: isWalk ? 'transparent' : 'var(--route-primary)',
          opacity: isWalk ? 0.7 : 0.45,
        }}
      />

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
        {leg ? (
          isPhone ? (
            <>
              {pillButton}
              <Dialog
                open={open}
                onOpenChange={handleOpenChange}
                title={t('legs.routeOptions')}
                size="sm"
                sheetOnMobile
                footer={editorActions}
              >
                <div className="overscroll-contain">{editorBody}</div>
              </Dialog>
            </>
          ) : (
            <Popover
              open={open}
              onOpenChange={handleOpenChange}
              align="start"
              className="w-80 overscroll-contain"
              trigger={pillButton}
            >
              <div className="space-y-3">
                {editorBody}
                {editorActions && <div className="pt-1">{editorActions}</div>}
              </div>
            </Popover>
          )
        ) : (
          <span className="min-h-[44px] inline-flex items-center text-xs text-[var(--ink-muted)] px-1">
            {t('legs.noRouteYet')}
          </span>
        )}

        {showScheduleStatus && scheduleStatus && scheduleStatus.kind === 'free-gap' && scheduleStatus.freeMinutes >= 1 && (
          <span className="text-xs text-[var(--ink-muted)] font-numeric whitespace-nowrap">
            {t('timeline.freeGap', {
              duration: formatDuration(scheduleStatus.freeMinutes),
            })}
          </span>
        )}

        {showScheduleStatus && scheduleStatus && scheduleStatus.kind === 'short' && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] font-numeric whitespace-nowrap">
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              {t('timeline.timeShort', {
                duration: formatDuration(scheduleStatus.shortfallMinutes),
              })}
            </span>
          </span>
        )}

        {showScheduleStatus && scheduleStatus && scheduleStatus.kind === 'missed-departure' && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] font-numeric whitespace-nowrap">
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              {t('timeline.missedDeparture', {
                duration: formatDuration(scheduleStatus.shortfallMinutes),
              })}
            </span>
          </span>
        )}

        {showScheduleStatus && scheduleStatus && scheduleStatus.kind === 'out-of-order' && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] font-numeric whitespace-nowrap">
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t('timeline.outOfOrder')}</span>
          </span>
        )}

        {!readOnly && onInsertStopBetween && (
          <button
            type="button"
            onClick={() => onInsertStopBetween(insertIndex)}
            title={t('timeline.insertStopHere')}
            aria-label={t('timeline.insertStopHere')}
            className="min-h-[44px] inline-flex items-center px-1 cursor-pointer coarse:opacity-100 fine:opacity-0 fine:group-hover/conn:opacity-100 group-focus-within/conn:opacity-100 focus-visible:opacity-100 transition-opacity"
          >
            <span className="h-7 px-2 rounded-[var(--radius-pill)] bg-[var(--surface)] shadow-[var(--elevation-card)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--route-ink)] inline-flex items-center gap-1">
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('timeline.insertHere')}</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
});
