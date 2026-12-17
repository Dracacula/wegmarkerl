import { useTranslation } from 'react-i18next';
import { Bus, Car, Plane, Ship, TrainFront } from 'lucide-react';
import type { TicketElement, TicketMode } from '../../domain/chapterDocument';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';

function TicketModeIcon({
  mode,
  className,
}: {
  mode: TicketMode;
  className?: string;
}) {
  switch (mode) {
    case 'flight':
      return <Plane className={className} aria-hidden="true" />;
    case 'ferry':
      return <Ship className={className} aria-hidden="true" />;
    case 'bus':
      return <Bus className={className} aria-hidden="true" />;
    case 'drive':
      return <Car className={className} aria-hidden="true" />;
    case 'train':
    default:
      return <TrainFront className={className} aria-hidden="true" />;
  }
}

export function TicketView(props: ElementViewProps<TicketElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const patch = patcherFor<TicketElement>('ticket', onPatch);
  const { t } = useTranslation();
  const mode: TicketMode = element.mode ?? 'train';

  return (
    <div
      data-widget-kind="ticket"
      className="journal-ticket-stub w-full h-full flex overflow-hidden rounded-[calc(1.3*var(--ju))] border border-[var(--book-rule-strong)] bg-[var(--book-paper-warm)] text-[var(--book-ink)] shadow-xs"
    >
      <div
        className="flex-1 min-w-0 flex flex-col justify-between"
        style={{
          padding: 'calc(1.7 * var(--ju)) calc(2.1 * var(--ju))',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-[calc(0.9*var(--ju))] min-w-0">
            <span className="text-[var(--book-green-ink)] shrink-0">
              <TicketModeIcon
                mode={mode}
                className="h-[calc(2.5*var(--ju))] w-[calc(2.5*var(--ju))]"
              />
            </span>
            {editable ? (
              <input
                type="text"
                value={element.carrier ?? ''}
                onChange={(e) => patch({ carrier: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('atlas.journal.widgets.ticketCarrier')}
                maxLength={50}
                className="bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.12em] text-[var(--book-ink-2)] w-full min-w-0"
                style={{ fontSize: 'calc(1.6 * var(--ju))' }}
              />
            ) : (
              <span
                className="uppercase font-semibold tracking-[0.12em] text-[var(--book-ink-2)] truncate"
                style={{ fontSize: 'calc(1.6 * var(--ju))' }}
              >
                {element.carrier?.trim() || t('atlas.journal.widgets.ticketStubTitle')}
              </span>
            )}
          </div>
          {editable ? (
            <input
              type="text"
              value={element.lineNumber ?? ''}
              onChange={(e) => patch({ lineNumber: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="RJX 162"
              maxLength={28}
              className="bg-transparent border-0 outline-none text-right font-mono font-semibold text-[var(--book-green-ink)] w-[30%]"
              style={{ fontSize: 'calc(1.7 * var(--ju))' }}
            />
          ) : (
            <span
              className="font-mono font-semibold text-[var(--book-green-ink)] shrink-0"
              style={{ fontSize: 'calc(1.7 * var(--ju))' }}
            >
              {element.lineNumber || ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[calc(1.2*var(--ju))] my-[calc(0.5*var(--ju))]">
          <div className="min-w-0">
            {editable ? (
              <>
                <input
                  type="text"
                  value={element.originCode ?? ''}
                  onChange={(e) =>
                    patch({ originCode: e.target.value.toUpperCase() })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  maxLength={8}
                  className="bg-transparent border-0 outline-none font-mono font-bold tracking-tight text-[var(--book-ink)] w-full leading-none"
                  style={{ fontSize: 'calc(3.8 * var(--ju))' }}
                />
                <input
                  type="text"
                  value={element.originLabel ?? ''}
                  onChange={(e) => patch({ originLabel: e.target.value })}
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('atlas.journal.widgets.ticketFrom')}
                  maxLength={60}
                  className="bg-transparent border-0 outline-none text-[var(--book-ink-3)] w-full truncate mt-[calc(0.25*var(--ju))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju))' }}
                />
              </>
            ) : (
              <>
                <div
                  className="font-mono font-bold tracking-tight leading-none truncate"
                  style={{ fontSize: 'calc(3.8 * var(--ju))' }}
                >
                  {element.originCode || 'DEP'}
                </div>
                <div
                  className="text-[var(--book-ink-3)] truncate mt-[calc(0.25*var(--ju))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju))' }}
                >
                  {element.originLabel || t('atlas.journal.widgets.ticketFrom')}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-[calc(0.5*var(--ju))] text-[var(--book-brass)]">
            <span className="h-px w-[calc(2.0*var(--ju))] border-t border-dashed border-current" />
            <span style={{ fontSize: 'calc(1.9 * var(--ju))' }}>→</span>
            <span className="h-px w-[calc(2.0*var(--ju))] border-t border-dashed border-current" />
          </div>

          <div className="min-w-0 text-right">
            {editable ? (
              <>
                <input
                  type="text"
                  value={element.destinationCode ?? ''}
                  onChange={(e) =>
                    patch({
                      destinationCode: e.target.value.toUpperCase(),
                    })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  maxLength={8}
                  className="bg-transparent border-0 outline-none text-right font-mono font-bold tracking-tight text-[var(--book-ink)] w-full leading-none"
                  style={{ fontSize: 'calc(3.8 * var(--ju))' }}
                />
                <input
                  type="text"
                  value={element.destinationLabel ?? ''}
                  onChange={(e) =>
                    patch({ destinationLabel: e.target.value })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('atlas.journal.widgets.ticketTo')}
                  maxLength={60}
                  className="bg-transparent border-0 outline-none text-right text-[var(--book-ink-3)] w-full truncate mt-[calc(0.25*var(--ju))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju))' }}
                />
              </>
            ) : (
              <>
                <div
                  className="font-mono font-bold tracking-tight leading-none truncate"
                  style={{ fontSize: 'calc(3.8 * var(--ju))' }}
                >
                  {element.destinationCode || 'ARR'}
                </div>
                <div
                  className="text-[var(--book-ink-3)] truncate mt-[calc(0.25*var(--ju))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju))' }}
                >
                  {element.destinationLabel || t('atlas.journal.widgets.ticketTo')}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--book-rule)] pt-[calc(0.6*var(--ju))] text-[var(--book-ink-3)] font-numeric tabular-nums">
          {editable ? (
            <input
              type="text"
              value={element.dateLabel ?? ''}
              onChange={(e) => patch({ dateLabel: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('atlas.journal.widgets.ticketDate')}
              maxLength={40}
              className="bg-transparent border-0 outline-none text-[var(--book-ink-2)] w-[58%]"
              style={{ fontSize: 'calc(1.55 * var(--ju))' }}
            />
          ) : (
            <span
              className="text-[var(--book-ink-2)] truncate"
              style={{ fontSize: 'calc(1.55 * var(--ju))' }}
            >
              {element.dateLabel || ''}
            </span>
          )}
          {editable ? (
            <input
              type="text"
              value={element.timeLabel ?? ''}
              onChange={(e) => patch({ timeLabel: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="09:30"
              maxLength={24}
              className="bg-transparent border-0 outline-none text-right font-mono font-medium text-[var(--book-ink)] w-[36%]"
              style={{ fontSize: 'calc(1.65 * var(--ju))' }}
            />
          ) : (
            <span
              className="font-mono font-medium text-[var(--book-ink)] shrink-0"
              style={{ fontSize: 'calc(1.65 * var(--ju))' }}
            >
              {element.timeLabel || ''}
            </span>
          )}
        </div>
      </div>

      <div
        className="w-[27%] shrink-0 border-l border-dashed border-[var(--book-rule-strong)] bg-[var(--book-paper)]/65 flex flex-col items-center justify-between relative"
        style={{
          padding: 'calc(1.5 * var(--ju)) calc(1.1 * var(--ju))',
        }}
      >
        <span
          className="uppercase tracking-[0.16em] text-[var(--book-ink-3)] font-semibold"
          style={{ fontSize: 'calc(1.3 * var(--ju))' }}
        >
          {t('atlas.journal.widgets.ticketRefLabel')}
        </span>

        {editable ? (
          <input
            type="text"
            value={element.bookingRef ?? ''}
            onChange={(e) =>
              patch({ bookingRef: e.target.value.toUpperCase() })
            }
            onPointerDown={(e) => e.stopPropagation()}
            placeholder="TR-204"
            maxLength={24}
            className="bg-transparent border-0 outline-none text-center font-mono font-bold text-[var(--book-ink)] w-full"
            style={{ fontSize: 'calc(1.85 * var(--ju))' }}
          />
        ) : (
          <span
            className="font-mono font-bold text-[var(--book-ink)] text-center truncate w-full"
            style={{ fontSize: 'calc(1.85 * var(--ju))' }}
          >
            {element.bookingRef || 'ADMIT'}
          </span>
        )}

        <div
          aria-hidden="true"
          className="w-full h-[calc(2.6*var(--ju))] opacity-55"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, var(--book-ink) 0 1.5px, transparent 1.5px 3.5px, var(--book-ink) 3.5px 4.5px, transparent 4.5px 7px)',
          }}
        />
      </div>
    </div>
  );
}
