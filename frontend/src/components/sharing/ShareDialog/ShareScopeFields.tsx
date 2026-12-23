import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, Lock, Ticket } from 'lucide-react';
import type { ShareScopeType, TripDayDto } from '@/lib/types';
import {
  Checkbox,
  FieldLabel,
  InsetPanel,
  SectionLabel,
  SegmentedControl,
} from '@/components/ui';
import { SHARE_SCOPES, scopeLabelKey } from './shareRules';
import type { useShareForm } from './useShareForm';

type ShareForm = ReturnType<typeof useShareForm>;

export function ShareScopePicker({ form, days }: { form: ShareForm; days: TripDayDto[] }) {
  const { t } = useTranslation();
  const { scopeType, selectedDayIds, selectedStopIds } = form.values;
  const daysWithStops = useMemo(() => days.filter((d) => d.stops.length > 0), [days]);

  return (
    <>
      <div>
        <FieldLabel>{t('sharing.scopeLabel')}</FieldLabel>
        <SegmentedControl<ShareScopeType>
          value={scopeType}
          onValueChange={form.setScopeType}
          ariaLabel={t('sharing.scopeLabel')}
          options={SHARE_SCOPES.map((value) => ({ value, label: t(scopeLabelKey(value)) }))}
        />
      </div>

      {scopeType === 'Days' && (
        <InsetPanel className="space-y-1 max-h-48 overflow-y-auto atlas-scroll">
          <SectionLabel className="mb-1">{t('sharing.selectDays')}</SectionLabel>
          {days.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              {t('sharing.noDaysAvailable')}
            </p>
          ) : (
            days.map((day) => (
              <Checkbox
                key={day.id}
                checked={selectedDayIds.includes(day.id)}
                onChange={() => form.toggleDay(day.id)}
                className="min-h-9 py-1"
                label={
                  <>
                    <span className="font-medium truncate">{day.title}</span>
                    <span className="text-[var(--ink-muted)] font-numeric shrink-0">
                      ({day.stops.length})
                    </span>
                  </>
                }
              />
            ))
          )}
        </InsetPanel>
      )}

      {scopeType === 'Stops' && (
        <InsetPanel className="space-y-2 max-h-52 overflow-y-auto atlas-scroll">
          <SectionLabel>{t('sharing.selectStops')}</SectionLabel>
          {daysWithStops.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              {t('sharing.noStopsAvailable')}
            </p>
          ) : (
            daysWithStops.map((day) => (
              <div key={day.id} className="space-y-0.5">
                <div className="text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wide pt-1">
                  {day.title}
                </div>
                {day.stops.map((stop) => (
                  <Checkbox
                    key={stop.id}
                    checked={selectedStopIds.includes(stop.id)}
                    onChange={() => form.toggleStop(stop.id)}
                    className="min-h-9 py-1 ps-1.5"
                    label={<span className="truncate">{stop.title}</span>}
                  />
                ))}
              </div>
            ))
          )}
        </InsetPanel>
      )}
    </>
  );
}

export function ShareIncludeOptions({ form }: { form: ShareForm }) {
  const { t } = useTranslation();
  const { scopeType, includePrivateNotes, includeTickets, includeJournal } = form.values;

  if (scopeType === 'Journal') {
    return (
      <InsetPanel>
        <p className="text-xs text-[var(--ink-muted)]">
          {t('sharing.journalScopeHint')}
        </p>
      </InsetPanel>
    );
  }

  return (
    <InsetPanel className="space-y-1">
      <Checkbox
        checked={includePrivateNotes}
        onChange={form.setIncludePrivateNotes}
        label={
          <>
            <Lock className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
            <span>{t('sharing.includePrivateNotes')}</span>
          </>
        }
      />
      <Checkbox
        checked={includeTickets}
        onChange={form.setIncludeTickets}
        label={
          <>
            <Ticket className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
            <span>{t('sharing.includeTickets')}</span>
          </>
        }
      />
      {scopeType === 'FullTrip' && (
        <Checkbox
          checked={includeJournal}
          onChange={form.setIncludeJournal}
          label={
            <>
              <BookOpen className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
              <span>{t('sharing.includeJournal')}</span>
            </>
          }
        />
      )}
      <p className="text-xs text-[var(--ink-muted)] pt-1">
        {t('sharing.privacyHint')}
      </p>
    </InsetPanel>
  );
}
