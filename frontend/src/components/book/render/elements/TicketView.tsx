import { useTranslation } from 'react-i18next';
import { Bus, Car, Plane, Ship, TrainFront, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { TicketElement, TicketMode } from '../../domain/chapterDocument';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { ElementInput } from './ElementInput';
import { INPUT_LIMITS } from './inputLimits';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

const MODE_ICONS: Record<TicketMode, LucideIcon> = {
  train: TrainFront,
  flight: Plane,
  ferry: Ship,
  bus: Bus,
  drive: Car,
};

function TicketEnd({
  align,
  code,
  label,
  fallbackCode,
  fallbackLabel,
  editable,
  onCode,
  onLabel,
}: {
  align: 'left' | 'right';
  code: string | null | undefined;
  label: string | null | undefined;
  fallbackCode: string;
  fallbackLabel: string;
  editable: boolean;
  onCode(value: string): void;
  onLabel(value: string): void;
}) {
  const right = align === 'right';
  return (
    <div className={cn('min-w-0', right && 'text-right')}>
      {editable ? (
        <>
          <ElementInput
            value={code}
            onValue={(value) => onCode(value.toUpperCase())}
            maxLength={INPUT_LIMITS.ticketCodeChars}
            className={cn(right && 'text-right', 'font-mono font-bold tracking-tight text-[var(--book-ink)] w-full leading-none')}
            style={{ fontSize: 'calc(3.8 * var(--ju))' }}
          />
          <ElementInput
            value={label}
            onValue={onLabel}
            placeholder={fallbackLabel}
            maxLength={ELEMENT_LIMITS.shortLabelChars}
            className={cn(right && 'text-right', 'text-[var(--book-ink-3)] w-full truncate mt-[calc(0.25*var(--ju))]')}
            style={{ fontSize: pageType(1.6) }}
          />
        </>
      ) : (
        <>
          <div className="font-mono font-bold tracking-tight leading-none truncate" style={{ fontSize: 'calc(3.8 * var(--ju))' }}>
            {code || fallbackCode}
          </div>
          <div className="text-[var(--book-ink-3)] truncate mt-[calc(0.25*var(--ju))]" style={{ fontSize: pageType(1.6) }}>
            {label || fallbackLabel}
          </div>
        </>
      )}
    </div>
  );
}

interface TicketPartProps {
  element: TicketElement;
  editable: boolean;
  patch(patch: Partial<TicketElement>): void;
}

function TicketHeader({ element, editable, patch }: TicketPartProps) {
  const { t } = useTranslation();
  const ModeIcon = MODE_ICONS[element.mode ?? ELEMENT_DEFAULTS.ticket.mode] ?? TrainFront;
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-[calc(0.9*var(--ju))] min-w-0">
        <span className="text-[var(--book-green-ink)] shrink-0">
          <ModeIcon className="h-[calc(2.5*var(--ju))] w-[calc(2.5*var(--ju))]" aria-hidden="true" />
        </span>
        {editable ? (
          <ElementInput
            value={element.carrier}
            onValue={(carrier) => patch({ carrier })}
            placeholder={t('book.elements.widgets.ticketCarrier')}
            maxLength={INPUT_LIMITS.ticketCarrierChars}
            className="uppercase font-semibold tracking-[0.12em] text-[var(--book-ink-2)] w-full min-w-0"
            style={{ fontSize: pageType(1.6) }}
          />
        ) : (
          <span
            className="uppercase font-semibold tracking-[0.12em] text-[var(--book-ink-2)] truncate"
            style={{ fontSize: pageType(1.6) }}
          >
            {element.carrier?.trim() || t('book.elements.widgets.ticketStubTitle')}
          </span>
        )}
      </div>
      {editable ? (
        <ElementInput
          value={element.lineNumber}
          onValue={(lineNumber) => patch({ lineNumber })}
          placeholder="RJX 162"
          maxLength={INPUT_LIMITS.ticketLineChars}
          className="text-right font-mono font-semibold text-[var(--book-green-ink)] w-[30%]"
          style={{ fontSize: pageType(1.7) }}
        />
      ) : (
        <span
          className="font-mono font-semibold text-[var(--book-green-ink)] shrink-0"
          style={{ fontSize: pageType(1.7) }}
        >
          {element.lineNumber || ''}
        </span>
      )}
    </div>
  );
}

function TicketRoute({ element, editable, patch }: TicketPartProps) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[calc(1.2*var(--ju))] my-[calc(0.5*var(--ju))]">
      <TicketEnd
        align="left"
        code={element.originCode}
        label={element.originLabel}
        fallbackCode="DEP"
        fallbackLabel={t('book.elements.widgets.ticketFrom')}
        editable={editable}
        onCode={(originCode) => patch({ originCode })}
        onLabel={(originLabel) => patch({ originLabel })}
      />

      <div className="flex items-center gap-[calc(0.5*var(--ju))] text-[var(--book-brass)]">
        <span className="h-px w-[calc(2.0*var(--ju))] border-t border-dashed border-current" />
        <span style={{ fontSize: pageType(1.9) }}>→</span>
        <span className="h-px w-[calc(2.0*var(--ju))] border-t border-dashed border-current" />
      </div>

      <TicketEnd
        align="right"
        code={element.destinationCode}
        label={element.destinationLabel}
        fallbackCode="ARR"
        fallbackLabel={t('book.elements.widgets.ticketTo')}
        editable={editable}
        onCode={(destinationCode) => patch({ destinationCode })}
        onLabel={(destinationLabel) => patch({ destinationLabel })}
      />
    </div>
  );
}

function TicketFooter({ element, editable, patch }: TicketPartProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2 border-t border-[var(--book-rule)] pt-[calc(0.6*var(--ju))] text-[var(--book-ink-3)] font-numeric tabular-nums">
      {editable ? (
        <ElementInput
          value={element.dateLabel}
          onValue={(dateLabel) => patch({ dateLabel })}
          placeholder={t('book.elements.widgets.ticketDate')}
          maxLength={INPUT_LIMITS.ticketDateChars}
          className="text-[var(--book-ink-2)] w-[58%]"
          style={{ fontSize: pageType(1.55) }}
        />
      ) : (
        <span
          className="text-[var(--book-ink-2)] truncate"
          style={{ fontSize: pageType(1.55) }}
        >
          {element.dateLabel || ''}
        </span>
      )}
      {editable ? (
        <ElementInput
          value={element.timeLabel}
          onValue={(timeLabel) => patch({ timeLabel })}
          placeholder="09:30"
          maxLength={INPUT_LIMITS.ticketTimeChars}
          className="text-right font-mono font-medium text-[var(--book-ink)] w-[36%]"
          style={{ fontSize: pageType(1.65) }}
        />
      ) : (
        <span
          className="font-mono font-medium text-[var(--book-ink)] shrink-0"
          style={{ fontSize: pageType(1.65) }}
        >
          {element.timeLabel || ''}
        </span>
      )}
    </div>
  );
}

function TicketStub({ element, editable, patch }: TicketPartProps) {
  const { t } = useTranslation();
  return (
    <div
      className="w-[27%] shrink-0 border-l border-dashed border-[var(--book-rule-strong)] bg-[var(--book-paper)]/65 flex flex-col items-center justify-between relative"
      style={{
        padding: 'calc(1.5 * var(--ju)) calc(1.1 * var(--ju))',
      }}
    >
      <span
        className="uppercase tracking-[0.16em] text-[var(--book-ink-3)] font-semibold"
        style={{ fontSize: pageType(1.3) }}
      >
        {t('book.elements.widgets.ticketRefLabel')}
      </span>

      {editable ? (
        <ElementInput
          value={element.bookingRef}
          onValue={(bookingRef) => patch({ bookingRef: bookingRef.toUpperCase() })}
          placeholder="TR-204"
          maxLength={INPUT_LIMITS.ticketRefChars}
          className="text-center font-mono font-bold text-[var(--book-ink)] w-full"
          style={{ fontSize: pageType(1.85) }}
        />
      ) : (
        <span
          className="font-mono font-bold text-[var(--book-ink)] text-center truncate w-full"
          style={{ fontSize: pageType(1.85) }}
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
  );
}

export function TicketView(props: ElementViewProps<TicketElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const patch = patcherFor<TicketElement>('ticket', onPatch);

  return (
    <div
      data-widget-kind="ticket"
      className="relative w-full h-full flex overflow-hidden rounded-[calc(1.3*var(--ju))] border border-[var(--book-rule-strong)] bg-[var(--book-paper-warm)] text-[var(--book-ink)] shadow-xs"
    >
      <div
        className="flex-1 min-w-0 flex flex-col justify-between"
        style={{
          padding: 'calc(1.7 * var(--ju)) calc(2.1 * var(--ju))',
        }}
      >
        <TicketHeader element={element} editable={editable} patch={patch} />
        <TicketRoute element={element} editable={editable} patch={patch} />
        <TicketFooter element={element} editable={editable} patch={patch} />
      </div>

      <TicketStub element={element} editable={editable} patch={patch} />
    </div>
  );
}
