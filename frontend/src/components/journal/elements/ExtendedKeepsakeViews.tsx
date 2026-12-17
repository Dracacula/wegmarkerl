import { Check, Compass, MapPin, Plus, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  createClientId,
  MAX_CHECKLIST_ITEMS,
  type ChecklistElement,
  type DividerElement,
  type LocationPinElement,
  type PhotoStripElement,
} from '../journalDocument';
import {
  resolveArchivalInk,
  resolveNotePaperTint,
} from '@/components/book/config/palettes';

export function formatCoordinatesLabel(
  lat: number | null | undefined,
  lng: number | null | undefined
): string {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return '';
  }
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

export function buildHydratedLocationPinDefaults(
  trip: JournalTripDto | null
): Partial<LocationPinElement> {
  const firstStop = trip?.stops.find(
    (s) => s.latitude != null && s.longitude != null
  ) ?? trip?.stops[0];
  if (!firstStop) {
    return {
      label: trip?.title ?? 'Waypoint',
      coordinates: '47.2692° N, 11.4041° E',
      elevationLabel: '',
      style: 'badge',
    };
  }
  return {
    stopId: firstStop.stopId,
    label: firstStop.title,
    coordinates: formatCoordinatesLabel(firstStop.latitude, firstStop.longitude),
    elevationLabel: firstStop.countryCode ? firstStop.countryCode.toUpperCase() : '',
    style: 'badge',
  };
}

export function ChecklistElementView({
  element,
  designMode,
  isSelected,
  canEdit,
  onChange,
}: {
  element: ChecklistElement;
  designMode: boolean;
  isSelected: boolean;
  canEdit: boolean;
  onChange: (patch: Partial<ChecklistElement>) => void;
}) {
  const { t } = useTranslation();
  const tintSpec = resolveNotePaperTint(element.tint ?? 'cream');
  const editable = designMode && isSelected && !element.locked;

  const toggleItem = (itemId: string) => {
    if (!canEdit || element.locked) return;
    onChange({
      items: element.items.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      ),
    });
  };

  const updateItemText = (itemId: string, text: string) => {
    onChange({
      items: element.items.map((item) =>
        item.id === itemId ? { ...item, text } : item
      ),
    });
  };

  const addItem = () => {
    if (element.items.length >= MAX_CHECKLIST_ITEMS) return;
    onChange({
      items: [...element.items, { id: createClientId(), text: '', checked: false }],
    });
  };

  const removeItem = (itemId: string) => {
    onChange({
      items: element.items.filter((item) => item.id !== itemId),
    });
  };

  return (
    <div
      data-testid={`journal-checklist-${element.id}`}
      className="w-full h-full rounded-[calc(0.9*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)] flex flex-col overflow-hidden"
      style={{
        backgroundColor: tintSpec.bgHex,
        border: `1px solid ${tintSpec.borderHex}`,
        color: tintSpec.textHex,
        padding: 'calc(1.6 * var(--ju, 1cqw)) calc(1.9 * var(--ju, 1cqw))',
      }}
    >
      <div
        className="flex items-center justify-between gap-1 pb-[calc(0.6*var(--ju,1cqw))] mb-[calc(0.8*var(--ju,1cqw))] border-b shrink-0"
        style={{ borderColor: tintSpec.borderHex }}
      >
        {editable ? (
          <input
            type="text"
            value={element.title ?? ''}
            onChange={(e) => onChange({ title: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('journal.checklist.titlePlaceholder')}
            maxLength={80}
            className="w-full bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.14em]"
            style={{
              fontSize: 'calc(1.7 * var(--ju, 1cqw))',
              color: tintSpec.mutedTextHex,
            }}
          />
        ) : (
          <span
            className="uppercase font-semibold tracking-[0.14em] truncate"
            style={{
              fontSize: 'calc(1.7 * var(--ju, 1cqw))',
              color: tintSpec.mutedTextHex,
            }}
          >
            {element.title?.trim() || t('journal.checklist.titlePlaceholder')}
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col gap-[calc(0.7*var(--ju,1cqw))] overflow-hidden">
        {element.items.map((item) => (
          <div key={item.id} className="flex items-center gap-[calc(1.0*var(--ju,1cqw))] min-w-0">
            <button
              type="button"
              data-no-book-swipe="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => toggleItem(item.id)}
              aria-label={item.checked ? t('journal.checklist.uncheck') : t('journal.checklist.check')}
              className={cn(
                'shrink-0 rounded-[2px] border flex items-center justify-center transition-colors',
                canEdit && !element.locked && 'cursor-pointer'
              )}
              style={{
                width: 'calc(2.4 * var(--ju, 1cqw))',
                height: 'calc(2.4 * var(--ju, 1cqw))',
                borderColor: tintSpec.mutedTextHex,
                backgroundColor: item.checked ? tintSpec.mutedTextHex : 'transparent',
                color: '#FFFFFF',
              }}
            >
              {item.checked && <Check className="w-[75%] h-[75%]" strokeWidth={3} />}
            </button>

            {editable ? (
              <>
                <input
                  type="text"
                  value={item.text}
                  onChange={(e) => updateItemText(item.id, e.target.value)}
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('journal.checklist.itemPlaceholder')}
                  maxLength={120}
                  className={cn(
                    'flex-1 min-w-0 bg-transparent border-0 outline-none font-serif',
                    item.checked && 'line-through opacity-60'
                  )}
                  style={{ fontSize: 'calc(2.2 * var(--ju, 1cqw))', color: tintSpec.textHex }}
                />
                {element.items.length > 1 && (
                  <button
                    type="button"
                    data-no-book-swipe="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => removeItem(item.id)}
                    aria-label={t('journal.toolbar.delete')}
                    className="opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </>
            ) : (
              <span
                className={cn(
                  'flex-1 min-w-0 truncate font-serif',
                  item.checked && 'line-through opacity-60',
                  !item.text.trim() && 'opacity-45 italic'
                )}
                style={{ fontSize: 'calc(2.2 * var(--ju, 1cqw))' }}
              >
                {item.text.trim() || t('journal.checklist.itemPlaceholder')}
              </span>
            )}
          </div>
        ))}

        {editable && element.items.length < MAX_CHECKLIST_ITEMS && (
          <button
            type="button"
            data-no-book-swipe="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addItem}
            className="mt-auto inline-flex items-center gap-1 self-start opacity-70 hover:opacity-100 cursor-pointer"
            style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))', color: tintSpec.mutedTextHex }}
          >
            <Plus className="w-3 h-3" />
            <span>{t('journal.checklist.addItem')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function LocationPinElementView({
  element,
  designMode,
  isSelected,
  onChange,
}: {
  element: LocationPinElement;
  designMode: boolean;
  isSelected: boolean;
  onChange: (patch: Partial<LocationPinElement>) => void;
}) {
  const { t } = useTranslation();
  const style = element.style ?? 'badge';
  const editable = designMode && isSelected && !element.locked;

  return (
    <div
      data-testid={`journal-location-pin-${element.id}`}
      className={cn(
        'w-full h-full flex items-center gap-[calc(1.6*var(--ju,1cqw))] px-[calc(2.0*var(--ju,1cqw))] overflow-hidden',
        style === 'badge' &&
          'rounded-full border border-[var(--route-primary)]/45 bg-[var(--journal-paper)]/92 shadow-xs',
        style === 'ledger' &&
          'rounded-[3px] border-y-2 border-[var(--journal-rule-strong,var(--journal-rule))] bg-[var(--journal-paper-warm,var(--journal-paper))]/75',
        style === 'stamp' &&
          'rounded-[5px] border-2 border-dashed border-[var(--route-primary)]/60 bg-transparent'
      )}
    >
      <div
        className="shrink-0 rounded-full bg-[var(--route-primary)] text-white flex items-center justify-center"
        style={{
          width: 'calc(4.4 * var(--ju, 1cqw))',
          height: 'calc(4.4 * var(--ju, 1cqw))',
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
              onChange={(e) => onChange({ label: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('journal.locationPin.labelPlaceholder')}
              maxLength={60}
              className="w-full bg-transparent border-0 outline-none font-serif font-semibold text-[var(--ink-primary)] leading-tight"
              style={{ fontSize: 'calc(2.3 * var(--ju, 1cqw))' }}
            />
            <input
              type="text"
              value={element.coordinates}
              onChange={(e) => onChange({ coordinates: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="47.2692° N, 11.4041° E"
              maxLength={60}
              className="w-full bg-transparent border-0 outline-none font-mono text-[var(--ink-muted)] leading-tight"
              style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
            />
          </>
        ) : (
          <>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span
                className="font-serif font-semibold text-[var(--ink-primary)] truncate leading-tight"
                style={{ fontSize: 'calc(2.3 * var(--ju, 1cqw))' }}
              >
                {element.label.trim() || t('journal.locationPin.labelPlaceholder')}
              </span>
              {element.elevationLabel?.trim() && (
                <span
                  className="font-mono uppercase text-[var(--route-ink)] shrink-0"
                  style={{ fontSize: 'calc(1.45 * var(--ju, 1cqw))' }}
                >
                  · {element.elevationLabel}
                </span>
              )}
            </div>
            {element.coordinates.trim() && (
              <span
                className="font-mono text-[var(--ink-muted)] truncate leading-tight tabular-nums"
                style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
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

export function DividerElementView({
  element,
  designMode,
  isSelected,
  isDarkPaper,
  onChange,
}: {
  element: DividerElement;
  designMode: boolean;
  isSelected: boolean;
  isDarkPaper: boolean;
  onChange: (patch: Partial<DividerElement>) => void;
}) {
  const { t } = useTranslation();
  const style = element.style ?? 'ribbon';
  const ink = resolveArchivalInk(element.inkColor ?? 'terracotta', isDarkPaper).resolvedColor;
  const editable = designMode && isSelected && !element.locked;
  const label = element.label ?? '';

  if (style === 'ribbon') {
    return (
      <div
        data-testid={`journal-divider-${element.id}`}
        className="w-full h-full flex items-center justify-center gap-2 px-2"
      >
        <div className="flex-1 h-px" style={{ backgroundColor: ink, opacity: 0.45 }} />
        <div
          className="px-[calc(2.8*var(--ju,1cqw))] py-[calc(0.7*var(--ju,1cqw))] rounded-[3px] text-white font-serif font-medium tracking-[0.06em] shadow-xs flex items-center gap-1.5 max-w-[78%]"
          style={{
            backgroundColor: ink,
            fontSize: 'calc(2.0 * var(--ju, 1cqw))',
          }}
        >
          {editable ? (
            <input
              type="text"
              value={label}
              onChange={(e) => onChange({ label: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('journal.divider.labelPlaceholder')}
              maxLength={80}
              className="bg-transparent border-0 outline-none text-center text-white placeholder:text-white/65 min-w-[80px]"
              style={{ fontSize: 'inherit' }}
            />
          ) : (
            <span className="truncate">
              {label.trim() || t('journal.divider.labelPlaceholder')}
            </span>
          )}
        </div>
        <div className="flex-1 h-px" style={{ backgroundColor: ink, opacity: 0.45 }} />
      </div>
    );
  }

  return (
    <div
      data-testid={`journal-divider-${element.id}`}
      className="w-full h-full flex items-center justify-center gap-2 px-2"
      style={{ color: ink }}
    >
      <div
        className="flex-1"
        style={{
          height: style === 'minimal' ? 1 : 2,
          borderTop: `1px solid ${ink}`,
          borderBottom: style === 'compass' ? `1px solid ${ink}` : undefined,
          opacity: 0.55,
        }}
      />
      <div className="flex items-center gap-1.5 shrink-0 max-w-[70%]">
        {style === 'compass' && <Compass className="w-[calc(2.6*var(--ju,1cqw))] h-[calc(2.6*var(--ju,1cqw))] shrink-0" />}
        {style === 'botanical' && <Sparkles className="w-[calc(2.4*var(--ju,1cqw))] h-[calc(2.4*var(--ju,1cqw))] shrink-0" />}
        {editable ? (
          <input
            type="text"
            value={label}
            onChange={(e) => onChange({ label: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('journal.divider.labelPlaceholder')}
            maxLength={80}
            className="bg-transparent border-0 outline-none text-center uppercase tracking-[0.18em] font-semibold min-w-[70px]"
            style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))', color: ink }}
          />
        ) : (
          label.trim() && (
            <span
              className="uppercase tracking-[0.18em] font-semibold truncate"
              style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
            >
              {label}
            </span>
          )
        )}
      </div>
      <div
        className="flex-1"
        style={{
          height: style === 'minimal' ? 1 : 2,
          borderTop: `1px solid ${ink}`,
          borderBottom: style === 'compass' ? `1px solid ${ink}` : undefined,
          opacity: 0.55,
        }}
      />
    </div>
  );
}

export function PhotoStripElementView({
  element,
  trip,
  shareToken,
  designMode,
  isSelected,
  onChange,
  onOpenLightbox,
}: {
  element: PhotoStripElement;
  trip: JournalTripDto | null;
  shareToken?: string;
  designMode: boolean;
  isSelected: boolean;
  onChange: (patch: Partial<PhotoStripElement>) => void;
  onOpenLightbox?: (item: { attachmentId: string; label: string }) => void;
}) {
  const { t } = useTranslation();
  const stripStyle = element.stripStyle ?? 'classic';
  const editable = designMode && isSelected && !element.locked;
  const fallbackIds = (trip?.images ?? []).slice(0, 3).map((img) => img.id);
  const resolvedIds =
    element.attachmentIds.length > 0 ? element.attachmentIds.slice(0, 3) : fallbackIds;

  const surfaceClass =
    stripStyle === 'dark'
      ? 'bg-[#1D1B18] text-[#EFE9DC] border-[#3B352D]'
      : stripStyle === 'warm'
        ? 'bg-[#F5EBD4] text-[#2F281C] border-[#D8C7A3]'
        : 'bg-[#FAF8F2] text-[#26231D] border-[#DED7C6]';

  return (
    <div
      data-testid={`journal-photo-strip-${element.id}`}
      className={cn(
        'w-full h-full rounded-[3px] border shadow-[var(--journal-photo-shadow)] flex flex-col overflow-hidden',
        surfaceClass
      )}
      style={{
        padding: 'calc(1.2 * var(--ju, 1cqw))',
        gap: 'calc(1.0 * var(--ju, 1cqw))',
      }}
    >
      <div className="flex-1 min-h-0 grid grid-rows-3 gap-[calc(0.9*var(--ju,1cqw))]">
        {[0, 1, 2].map((slotIdx) => {
          const attId = resolvedIds[slotIdx];
          if (!attId) {
            return (
              <div
                key={slotIdx}
                className="w-full h-full rounded-[2px] border border-dashed border-current/25 flex items-center justify-center opacity-45"
                style={{ fontSize: 'calc(1.4 * var(--ju, 1cqw))' }}
              >
                {slotIdx + 1}
              </div>
            );
          }
          const url = api.attachments.url(attId, shareToken);
          return (
            <button
              key={`${attId}-${slotIdx}`}
              type="button"
              disabled={designMode}
              onClick={(e) => {
                if (designMode) return;
                e.stopPropagation();
                onOpenLightbox?.({
                  attachmentId: attId,
                  label: element.caption?.trim() || '',
                });
              }}
              className={cn(
                'w-full h-full rounded-[2px] overflow-hidden bg-black/10 block p-0 border-0',
                !designMode && 'cursor-zoom-in'
              )}
            >
              <img
                src={url}
                alt={element.caption || `Frame ${slotIdx + 1}`}
                className="w-full h-full object-cover"
                draggable={false}
              />
            </button>
          );
        })}
      </div>

      {editable ? (
        <input
          type="text"
          value={element.caption ?? ''}
          onChange={(e) => onChange({ caption: e.target.value })}
          onPointerDown={(e) => e.stopPropagation()}
          placeholder={t('journal.captionPlaceholder')}
          maxLength={80}
          className="w-full bg-transparent border-0 outline-none text-center font-serif italic shrink-0"
          style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
        />
      ) : (
        element.caption?.trim() && (
          <div
            className="text-center font-serif italic truncate shrink-0 opacity-85"
            style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
          >
            {element.caption}
          </div>
        )
      )}
    </div>
  );
}
