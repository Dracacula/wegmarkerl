import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { Badge, Button, Checkbox } from '@/components/ui';
import { formatDateRange, getAppLocale } from '@/i18n';
import type { CopyTrip } from '@/lib/androidApp';

const SELECT_ALL_FROM = 4;
const rowClass = 'flex items-center gap-2.5 min-h-11 py-1.5 cursor-pointer select-none';

export function CopySelection({
  trips,
  host,
  onCopy,
  onBack,
}: {
  trips: CopyTrip[];
  host: string;
  onCopy: (selected: CopyTrip[]) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(() => new Set(trips.filter((trip) => !trip.copied).map((trip) => trip.id)));
  const [noneError, setNoneError] = useState(false);
  const all = useRef<HTMLInputElement>(null);
  const long = trips.length >= SELECT_ALL_FROM;
  const allSelected = selected.size === trips.length;
  const partly = selected.size > 0 && !allSelected;

  useEffect(() => {
    if (all.current) all.current.indeterminate = partly;
  }, [partly]);

  const select = (next: Set<string>) => {
    setSelected(next);
    setNoneError(false);
  };
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    select(next);
  };

  const submit = () => {
    const chosen = trips.filter((trip) => selected.has(trip.id));
    if (chosen.length === 0) setNoneError(true);
    else onCopy(chosen);
  };

  const empty = trips.length === 0;

  return (
    <>
      <PageHeading title={t('androidApp.copy.title')}>
        {empty ? t('androidApp.copy.empty') : t('androidApp.copy.offerText', { count: trips.length, host })}
      </PageHeading>
      {!empty && (
        <div className="mt-3">
          {long && (
            <label className={`${rowClass} border-b border-[var(--border-subtle)]`}>
              <Checkbox
                ref={all}
                checked={allSelected}
                onChange={(checked) => select(new Set(checked ? trips.map((trip) => trip.id) : []))}
              />
              <span className="text-sm font-medium">{t('androidApp.copy.selectAll')}</span>
            </label>
          )}
          <div className={long ? 'max-h-[40dvh] overflow-y-auto atlas-scroll' : undefined}>
            {trips.map((trip) => (
              <label key={trip.id} className={rowClass}>
                <Checkbox checked={selected.has(trip.id)} onChange={(checked) => toggle(trip.id, checked)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{trip.title}</span>
                  <span className="block text-xs text-[var(--ink-muted)] tabular-nums">
                    {formatDateRange(trip.startDate, trip.endDate, getAppLocale()) || t('androidApp.copy.noDates')}
                  </span>
                </span>
                {trip.copied && <Badge tone="neutral">{t('androidApp.copy.alreadyCopied')}</Badge>}
              </label>
            ))}
          </div>
        </div>
      )}
      {noneError && (
        <p role="alert" className="text-xs text-[var(--danger-ink)] mt-2">
          {t('androidApp.copy.errorNone')}
        </p>
      )}
      {!empty && (
        <Button variant="primary" size="lg" className="w-full mt-5" onClick={submit}>
          {t('androidApp.copy.submit', { count: selected.size })}
        </Button>
      )}
      <Button variant="ghost" size="lg" className="w-full mt-2" onClick={onBack}>
        {t('androidApp.back')}
      </Button>
    </>
  );
}
