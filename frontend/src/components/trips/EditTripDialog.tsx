import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import type { TripDetailDto } from '@/lib/types';
import { errorMessage } from '@/lib/formatters';
import { useOptionalAuth } from '@/app/AuthContext';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  FieldLabel,
  IconButton,
  Input,
  Textarea,
  useToast,
} from '@/components/ui';

export interface EditableTrip {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface EditTripDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: EditableTrip;
  onSaved?: (updated: TripDetailDto) => void;
}

interface UpdateTripPayload {
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  shiftDays: boolean;
}

function normalizeDate(value: string | null): string {
  return value ? value.slice(0, 10) : '';
}

export function EditTripDialog({
  open,
  onOpenChange,
  trip,
  onSaved,
}: EditTripDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const { pushToast } = useToast();

  const initialStartDate = normalizeDate(trip.startDate);
  const initialEndDate = normalizeDate(trip.endDate);

  const [title, setTitle] = useState(trip.title);
  const [description, setDescription] = useState(trip.description ?? '');
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [shiftDays, setShiftDays] = useState(true);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [endDateError, setEndDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const prevOpenRef = useRef(open);
  const prevTripIdRef = useRef(trip.id);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    const prevTripId = prevTripIdRef.current;
    prevOpenRef.current = open;
    prevTripIdRef.current = trip.id;

    if (!open) return;
    if (!wasOpen || trip.id !== prevTripId) {
      setTitle(trip.title);
      setDescription(trip.description ?? '');
      setStartDate(initialStartDate);
      setEndDate(initialEndDate);
      setShiftDays(true);
      setTitleError(null);
      setEndDateError(null);
      setSubmitError(null);
    }
  }, [open, trip.id, trip.title, trip.description, initialStartDate, initialEndDate]);

  const canShiftDays = Boolean(
    initialStartDate && startDate && startDate !== initialStartDate
  );

  const saveMutation = useMutation({
    mutationFn: (payload: UpdateTripPayload) => api.trips.update(trip.id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['trip', trip.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('trips.editSaved') });
      onSaved?.(updated);
      onOpenChange(false);
    },
    onError: (err) => {
      const msg = errorMessage(err);
      setSubmitError(msg);
      pushToast({ title: msg, tone: 'danger' });
    },
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && saveMutation.isPending) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    let hasError = false;

    if (!trimmedTitle) {
      setTitleError(t('trips.editTitleRequired'));
      hasError = true;
    } else {
      setTitleError(null);
    }

    if (startDate && endDate && endDate < startDate) {
      setEndDateError(t('trips.editEndBeforeStart'));
      hasError = true;
    } else {
      setEndDateError(null);
    }

    if (hasError) return;

    setSubmitError(null);
    saveMutation.mutate({
      title: trimmedTitle,
      description: description.trim() || null,
      startDate: startDate || null,
      endDate: endDate || null,
      shiftDays: canShiftDays ? shiftDays : false,
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={t('trips.editDetails')}
      sheetOnMobile
      footer={
        <>
          <Button
            variant="ghost"
            disabled={saveMutation.isPending}
            onClick={() => handleOpenChange(false)}
          >
            {t('app.cancel')}
          </Button>
          <Button
            type="submit"
            form="edit-trip-form"
            variant="primary"
            loading={saveMutation.isPending}
          >
            {t('app.save')}
          </Button>
        </>
      }
    >
      <form
        id="edit-trip-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {submitError && <Alert tone="danger" title={submitError} />}

        <div>
          <FieldLabel htmlFor="edit-trip-title">{t('trips.tripTitle')}</FieldLabel>
          <div className="space-y-1">
            <Input
              id="edit-trip-title"
              aria-required="true"
              autoFocus
              maxLength={200}
              value={title}
              invalid={Boolean(titleError)}
              aria-describedby={titleError ? 'edit-trip-title-error' : undefined}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(null);
                if (submitError) setSubmitError(null);
              }}
              placeholder={t('trips.tripTitlePlaceholder')}
            />
            {titleError && (
              <p
                id="edit-trip-title-error"
                role="alert"
                className="text-xs text-[var(--danger-ink)]"
              >
                {titleError}
              </p>
            )}
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="edit-trip-description" hint={t('app.optional')}>
            {t('trips.description')}
          </FieldLabel>
          <Textarea
            id="edit-trip-description"
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (submitError) setSubmitError(null);
            }}
            placeholder={t('trips.descriptionPlaceholder')}
          />
        </div>

        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="edit-trip-start" hint={t('app.optional')}>
              {t('trips.startDate')}
            </FieldLabel>
            <div className="flex items-center gap-1.5">
              <Input
                id="edit-trip-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDateError) setEndDateError(null);
                  if (submitError) setSubmitError(null);
                }}
              />
              {startDate && (
                <IconButton
                  variant="ghost"
                  disabled={saveMutation.isPending}
                  onClick={() => {
                    setStartDate('');
                    if (endDateError) setEndDateError(null);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-label={t('trips.editClearStartDate')}
                  title={t('trips.editClearStartDate')}
                  className="shrink-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </IconButton>
              )}
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="edit-trip-end" hint={t('app.optional')}>
              {t('trips.endDate')}
            </FieldLabel>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <Input
                  id="edit-trip-end"
                  type="date"
                  value={endDate}
                  invalid={Boolean(endDateError)}
                  aria-describedby={endDateError ? 'edit-trip-end-error' : undefined}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    if (endDateError) setEndDateError(null);
                    if (submitError) setSubmitError(null);
                  }}
                />
                {endDate && (
                  <IconButton
                    variant="ghost"
                    disabled={saveMutation.isPending}
                    onClick={() => {
                      setEndDate('');
                      if (endDateError) setEndDateError(null);
                      if (submitError) setSubmitError(null);
                    }}
                    aria-label={t('trips.editClearEndDate')}
                    title={t('trips.editClearEndDate')}
                    className="shrink-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </IconButton>
                )}
              </div>
              {endDateError && (
                <p
                  id="edit-trip-end-error"
                  role="alert"
                  className="text-xs text-[var(--danger-ink)]"
                >
                  {endDateError}
                </p>
              )}
            </div>
          </div>
        </div>

        {canShiftDays && (
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-inset)]/70 px-3 py-1">
            <Checkbox
              id="edit-trip-shift-days"
              checked={shiftDays}
              onChange={setShiftDays}
              disabled={saveMutation.isPending}
              label={t('trips.editShiftDays')}
              hint={t('trips.editShiftDaysHint')}
            />
          </div>
        )}
      </form>
    </Dialog>
  );
}
