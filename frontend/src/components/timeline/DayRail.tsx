import React, { useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Calendar,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Trash2,
} from 'lucide-react';
import type { DayKind, TripDayDto } from '@/lib/types';
import { formatLocalDate, getAppLocale } from '@/i18n';
import {
  Button,
  Dialog,
  FieldLabel,
  IconButton,
  Input,
  Select,
} from '@/components/ui';

/** Lifts what lies on the map without a bar behind it. */
const ON_MAP_SHADOW = 'shadow-[var(--elevation-popover)]';

export interface DayRailProps {
  days: TripDayDto[];
  activeDayId: string | null;
  onSelectDay: (dayId: string) => void;
  readOnly?: boolean;
  variant: 'rail' | 'strip';
  bare?: boolean;
  /** The strip lies on the map: no bar behind the days. */
  floating?: boolean;
  onAddDay?: (payload: { kind: DayKind; title: string; date?: string | null }) => Promise<void>;
  onRequestDeleteDay?: (day: TripDayDto) => void;
  addDialogOpen?: boolean;
  onAddDialogOpenChange?: (open: boolean) => void;
}

function DayKindIcon({ kind }: { kind: DayKind }) {
  if (kind === 'Outbound') return <PlaneTakeoff className="h-3.5 w-3.5 shrink-0" />;
  if (kind === 'Return') return <PlaneLanding className="h-3.5 w-3.5 shrink-0" />;
  if (kind === 'Transit') return <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />;
  return <Calendar className="h-3.5 w-3.5 shrink-0" />;
}

function DroppableDayItem({
  day,
  active,
  variant,
  floating = false,
  readOnly,
  canDelete,
  onSelect,
  onDelete,
  registerRef,
}: {
  day: TripDayDto;
  active: boolean;
  variant: 'rail' | 'strip';
  floating?: boolean;
  readOnly: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onDelete?: () => void;
  registerRef?: (el: HTMLElement | null) => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: `day-drop:${day.id}`,
    data: { type: 'day', dayId: day.id },
    disabled: readOnly,
  });

  const locale = getAppLocale();
  const railDateLabel = formatLocalDate(day.date, locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const stripDateLabel = formatLocalDate(day.date, locale, {
    weekday: 'short',
    day: 'numeric',
  });

  const combinedRef = (el: HTMLElement | null) => {
    setNodeRef(el);
    registerRef?.(el);
  };

  if (variant === 'strip') {
    const showCondensedDate = Boolean(stripDateLabel && day.kind === 'Day');
    return (
      <button
        ref={combinedRef}
        type="button"
        aria-current={active ? 'page' : undefined}
        title={day.title}
        onClick={onSelect}
        className={`relative shrink-0 inline-flex items-center gap-1 h-8 sm:h-7 coarse:h-8 px-2.5 rounded-[var(--radius-pill)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap select-none coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-1.5 coarse:after:inset-x-0 ${
          active
            ? `bg-[var(--route-primary)] text-[var(--ink-inverse)] ${floating ? ON_MAP_SHADOW : 'shadow-xs'}`
            : isOver
            ? 'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] ring-2 ring-[var(--walk-accent)]'
            : `bg-[var(--surface)] text-[var(--ink-secondary)] atlas-interactive ${floating ? ON_MAP_SHADOW : 'shadow-[var(--elevation-card)]'}`
        }`}
      >
        <DayKindIcon kind={day.kind} />
        <span className={`truncate max-w-[116px] ${showCondensedDate ? 'font-numeric text-[13px] tracking-tight' : ''}`}>
          {showCondensedDate ? stripDateLabel : day.title}
        </span>
        <span
          className="inline-flex items-center gap-1 font-numeric text-xs opacity-80"
          aria-label={t('trips.stopsCount', { count: day.stops.length })}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              active ? 'bg-[var(--ink-inverse)]' : 'bg-[var(--route-primary)]'
            }`}
          />
          {day.stops.length}
        </span>
      </button>
    );
  }

  return (
    <div
      ref={combinedRef}
      className={`group/day relative flex items-center gap-0.5 rounded-[var(--radius-control)] transition-colors ${
        active
          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
          : isOver
          ? 'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] ring-2 ring-[var(--walk-accent)]'
          : 'text-[var(--ink-secondary)] atlas-interactive'
      }`}
    >
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={onSelect}
        className="flex-1 min-w-0 text-start px-2.5 py-2 min-h-11 flex items-start gap-2 cursor-pointer"
      >
        <span className="mt-0.5 shrink-0">
          <DayKindIcon kind={day.kind} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold leading-snug truncate">
            {day.title}
          </span>
          <span className="flex items-center gap-1.5 text-xs opacity-80 font-numeric mt-0.5">
            {railDateLabel && <span className="truncate">{railDateLabel}</span>}
            <span className="inline-flex items-center gap-1 shrink-0 ms-auto">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  active ? 'bg-[var(--route-primary)]' : 'bg-[var(--ink-faint)]'
                }`}
              />
              <span>{day.stops.length}</span>
            </span>
          </span>
        </span>
      </button>

      {!readOnly && canDelete && onDelete && (
        <IconButton
          variant="ghost"
          aria-label={t('days.deleteDay')}
          title={t('days.deleteDay')}
          onClick={onDelete}
          className="me-1 shrink-0 text-[var(--ink-muted)] hover:text-[var(--danger)] fine:opacity-0 fine:group-hover/day:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </IconButton>
      )}
    </div>
  );
}

export function DayRail({
  days,
  activeDayId,
  onSelectDay,
  readOnly = false,
  variant,
  bare = false,
  floating = false,
  onAddDay,
  onRequestDeleteDay,
  addDialogOpen,
  onAddDialogOpenChange,
}: DayRailProps) {
  const { t } = useTranslation();
  const [internalAddOpen, setInternalAddOpen] = useState(false);
  const addOpen = addDialogOpen ?? internalAddOpen;
  const setAddOpen = onAddDialogOpenChange ?? setInternalAddOpen;

  const [kind, setKind] = useState<DayKind>('Day');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  const chipRefs = useRef<Map<string, HTMLElement>>(new Map());

  useEffect(() => {
    if (variant !== 'strip' || !activeDayId) return;
    const el = chipRefs.current.get(activeDayId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeDayId, variant]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddDay || !title.trim() || saving) return;
    setSaving(true);
    try {
      await onAddDay({ kind, title: title.trim(), date: date || null });
      setTitle('');
      setDate('');
      setKind('Day');
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const canDeleteDay = !readOnly && days.length > 1 && Boolean(onRequestDeleteDay);

  const addDialog = (
    <Dialog
      open={addOpen}
      onOpenChange={setAddOpen}
      title={t('days.addDay')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => setAddOpen(false)}>
            {t('app.cancel')}
          </Button>
          <Button
            type="submit"
            form="add-day-form"
            variant="primary"
            loading={saving}
            disabled={!title.trim()}
          >
            {t('app.add')}
          </Button>
        </>
      }
    >
      <form id="add-day-form" onSubmit={handleAdd} className="space-y-4">
        <div>
          <FieldLabel>{t('days.kind')}</FieldLabel>
          <Select
            value={kind}
            onValueChange={(v) => setKind(v as DayKind)}
            options={[
              { value: 'Outbound', label: t('days.outbound') },
              { value: 'Day', label: t('days.day') },
              { value: 'Transit', label: t('days.transit') },
              { value: 'Return', label: t('days.return') },
            ]}
          />
        </div>
        <div>
          <FieldLabel htmlFor="new-day-title">{t('days.dayTitle')}</FieldLabel>
          <Input
            id="new-day-title"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('days.dayTitlePlaceholder')}
          />
        </div>
        <div>
          <FieldLabel htmlFor="new-day-date" hint={t('app.optional')}>
            {t('days.date')}
          </FieldLabel>
          <Input
            id="new-day-date"
            type="date"
            className="font-numeric"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );

  if (variant === 'strip') {
    return (
      <>
        <div
          className={`relative shrink-0 ${
            bare ? '' : `border-b transition-colors duration-200 motion-reduce:transition-none ${floating ? 'border-transparent' : 'bg-[var(--canvas)] border-[var(--border-subtle)]'}`
          }`}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-1.5 atlas-scroll-hidden">
            {days.map((day) => (
              <DroppableDayItem
                key={day.id}
                day={day}
                active={day.id === activeDayId}
                variant="strip"
                floating={floating}
                readOnly={readOnly}
                canDelete={false}
                onSelect={() => onSelectDay(day.id)}
                registerRef={(el) => {
                  if (el) chipRefs.current.set(day.id, el);
                  else chipRefs.current.delete(day.id);
                }}
              />
            ))}
            {!readOnly && onAddDay && (
              <Button
                size="sm"
                variant="ghost"
                className={`shrink-0 ${floating ? `rounded-[var(--radius-pill)] bg-[var(--surface)] ${ON_MAP_SHADOW}` : ''}`}
                onClick={() => setAddOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('days.addDay')}
              </Button>
            )}
          </div>
          {!floating && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 start-0 w-4 bg-gradient-to-r rtl:bg-gradient-to-l from-[var(--canvas)] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 end-0 w-6 bg-gradient-to-l rtl:bg-gradient-to-r from-[var(--canvas)] to-transparent"
              />
            </>
          )}
        </div>
        {addDialog}
      </>
    );
  }

  return (
    <>
      <aside className="w-full h-full flex flex-col bg-[var(--canvas)] border-e border-[var(--border-subtle)] min-h-0 min-w-0">
        <div className="flex-1 overflow-y-auto atlas-scroll p-2.5 space-y-1">
          {days.map((day) => (
            <DroppableDayItem
              key={day.id}
              day={day}
              active={day.id === activeDayId}
              variant="rail"
              readOnly={readOnly}
              canDelete={canDeleteDay}
              onSelect={() => onSelectDay(day.id)}
              onDelete={onRequestDeleteDay ? () => onRequestDeleteDay(day) : undefined}
            />
          ))}
        </div>
        {!readOnly && onAddDay && (
          <div className="p-2.5 border-t border-[var(--border-subtle)]">
            <Button
              size="sm"
              variant="secondary"
              className="w-full justify-center"
              onClick={() => setAddOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              {t('days.addDay')}
            </Button>
          </div>
        )}
      </aside>
      {addDialog}
    </>
  );
}
