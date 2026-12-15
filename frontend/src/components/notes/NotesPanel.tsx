import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { SharedTripDto, TripDetailDto } from '@/lib/types';
import { api } from '@/lib/api';
import { makeToastError } from '@/lib/formatters';
import {
  Button,
  FieldLabel,
  InsetPanel,
  SectionLabel,
  Textarea,
  useToast,
} from '@/components/ui';

export interface NotesPanelProps {
  trip: TripDetailDto | SharedTripDto;
  selectedDayId: string | null;
  readOnly?: boolean;
  onSaveGeneralNotes?: (notes: string) => Promise<void>;
  onSaveDayNotes?: (dayId: string, notes: string) => Promise<void>;
}

function formatDayDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang || 'en', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(new Date(`${iso}T00:00:00`));
  } catch {
    return iso;
  }
}

export function NotesPanel({
  trip,
  selectedDayId,
  readOnly = false,
  onSaveGeneralNotes,
  onSaveDayNotes,
}: NotesPanelProps) {
  const { t, i18n } = useTranslation();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const toastError = makeToastError(pushToast);

  const tripId = 'id' in trip ? trip.id : trip.tripId;
  const selectedDay = useMemo(
    () => (selectedDayId ? trip.days.find((d) => d.id === selectedDayId) : undefined),
    [trip.days, selectedDayId]
  );

  const [general, setGeneral] = useState(trip.generalNotes ?? '');
  const [dayText, setDayText] = useState(selectedDay?.notes ?? '');

  useEffect(() => {
    setGeneral(trip.generalNotes ?? '');
  }, [trip.generalNotes]);

  useEffect(() => {
    setDayText(selectedDay?.notes ?? '');
  }, [selectedDay?.id, selectedDay?.notes]);

  const generalDirty = general !== (trip.generalNotes ?? '');
  const dayDirty = Boolean(selectedDay) && dayText !== (selectedDay?.notes ?? '');
  const isDirty = generalDirty || dayDirty;

  const dayDateLabel = formatDayDate(selectedDay?.date, i18n.language);

  const saveMutation = useMutation({
    mutationFn: async () => {
      let usedDefaultApi = false;
      if (generalDirty) {
        if (onSaveGeneralNotes) {
          await onSaveGeneralNotes(general);
        } else {
          await api.trips.update(tripId, { generalNotes: general });
          usedDefaultApi = true;
        }
      }
      if (selectedDay && dayDirty) {
        if (onSaveDayNotes) {
          await onSaveDayNotes(selectedDay.id, dayText);
        } else {
          await api.days.update(tripId, selectedDay.id, { notes: dayText });
          usedDefaultApi = true;
        }
      }
      return usedDefaultApi;
    },
    onSuccess: (usedDefaultApi) => {
      if (usedDefaultApi) {
        queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
        pushToast({ title: t('notes.saved') });
      }
    },
    onError: toastError,
  });

  const handleSave = () => {
    if (!isDirty || readOnly) return;
    saveMutation.mutate();
  };

  return (
    <div className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-[calc(1.5rem+var(--chrome-bottom))] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--ink-primary)] truncate">
              {t('notes.title')}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">{trip.title}</p>
          </div>
          {!readOnly && (
            <Button
              size="sm"
              variant="primary"
              disabled={!isDirty}
              loading={saveMutation.isPending}
              onClick={handleSave}
            >
              {saveMutation.isPending ? t('app.saving') : t('app.save')}
            </Button>
          )}
        </div>

        {readOnly ? (
          <div className="space-y-6">
            {selectedDay && (
              <section className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <SectionLabel>
                    {t('notes.dayNotes', { day: selectedDay.title })}
                  </SectionLabel>
                  {dayDateLabel && (
                    <span className="font-numeric text-xs font-medium text-[var(--ink-muted)] uppercase shrink-0">
                      {dayDateLabel}
                    </span>
                  )}
                </div>
                <InsetPanel className="p-4">
                  {selectedDay.notes?.trim() ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                      {selectedDay.notes}
                    </p>
                  ) : (
                    <p className="text-sm text-[var(--ink-muted)]">-</p>
                  )}
                </InsetPanel>
              </section>
            )}

            <section className="space-y-2">
              <SectionLabel>{t('notes.generalNotes')}</SectionLabel>
              <InsetPanel className="p-4">
                {trip.generalNotes?.trim() ? (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                    {trip.generalNotes}
                  </p>
                ) : (
                  <p className="text-sm text-[var(--ink-muted)]">-</p>
                )}
              </InsetPanel>
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            {selectedDay && (
              <section>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="day-notes-area"
                    className="text-xs font-semibold text-[var(--ink-secondary)] leading-snug"
                  >
                    {t('notes.dayNotes', { day: selectedDay.title })}
                  </label>
                  {dayDateLabel && (
                    <span className="font-numeric text-xs font-medium text-[var(--ink-muted)] uppercase shrink-0">
                      {dayDateLabel}
                    </span>
                  )}
                </div>
                <Textarea
                  id="day-notes-area"
                  rows={6}
                  value={dayText}
                  onChange={(e) => setDayText(e.target.value)}
                  placeholder={t('notes.dayPlaceholder')}
                />
              </section>
            )}

            <section>
              <FieldLabel htmlFor="general-notes-area">{t('notes.generalNotes')}</FieldLabel>
              <Textarea
                id="general-notes-area"
                rows={10}
                value={general}
                onChange={(e) => setGeneral(e.target.value)}
                placeholder={t('notes.generalPlaceholder')}
              />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
