import { MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { LocationPinElement } from '../../domain/chapterDocument';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';

export function LocationPinView(props: ElementViewProps<LocationPinElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const patch = patcherFor<LocationPinElement>('location-pin', onPatch);
  const { t } = useTranslation();
  const style = element.style ?? 'badge';

  return (
    <div
      data-testid={`book-location-pin-${element.id}`}
      className={cn(
        'w-full h-full flex items-center gap-[calc(1.6*var(--ju))] px-[calc(2.0*var(--ju))] overflow-hidden',
        style === 'badge' &&
          'rounded-full border border-[var(--book-green)]/45 bg-[var(--book-paper)]/92 shadow-xs',
        style === 'ledger' &&
          'rounded-[3px] border-y-2 border-[var(--book-rule-strong)] bg-[var(--book-paper-warm)]/75',
        style === 'stamp' &&
          'rounded-[5px] border-2 border-dashed border-[var(--book-green)]/60 bg-transparent'
      )}
    >
      <div
        className="shrink-0 rounded-full bg-[var(--book-green)] text-white flex items-center justify-center"
        style={{
          width: 'calc(4.4 * var(--ju))',
          height: 'calc(4.4 * var(--ju))',
        }}
      >
        <MapPin className="w-[58%] h-[58%]" />
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-center">
        {editable ? (
          <>
            <input
              type="text"
              value={element.label}
              onChange={(e) => patch({ label: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('book.elements.locationPin.labelPlaceholder')}
              maxLength={60}
              className="w-full bg-transparent border-0 outline-none font-serif font-semibold text-[var(--book-ink)] leading-tight"
              style={{ fontSize: 'calc(2.3 * var(--ju))' }}
            />
            <input
              type="text"
              value={element.coordinates}
              onChange={(e) => patch({ coordinates: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="47.2692° N, 11.4041° E"
              maxLength={60}
              className="w-full bg-transparent border-0 outline-none font-mono text-[var(--book-ink-3)] leading-tight"
              style={{ fontSize: 'calc(1.55 * var(--ju))' }}
            />
          </>
        ) : (
          <>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span
                className="font-serif font-semibold text-[var(--book-ink)] truncate leading-tight"
                style={{ fontSize: 'calc(2.3 * var(--ju))' }}
              >
                {element.label.trim() || t('book.elements.locationPin.labelPlaceholder')}
              </span>
              {element.elevationLabel?.trim() && (
                <span
                  className="font-mono uppercase text-[var(--book-green-ink)] shrink-0"
                  style={{ fontSize: 'calc(1.45 * var(--ju))' }}
                >
                  · {element.elevationLabel}
                </span>
              )}
            </div>
            {element.coordinates.trim() && (
              <span
                className="font-mono text-[var(--book-ink-3)] truncate leading-tight tabular-nums"
                style={{ fontSize: 'calc(1.55 * var(--ju))' }}
              >
                {element.coordinates}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
